import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PoolClient } from 'pg';
import type { UserAccountRole } from '../types/dental.ts';
import { serverConfig } from './config.ts';
import { isDatabaseEnabled, query, withTransaction } from './db.ts';
import { publishWorkspaceEvent } from './events.ts';
import { normalizeAssetUrls } from './fileUrls.ts';

export type JsonRecord = Record<string, unknown>;

export interface WorkspaceSnapshot {
  collections: Record<string, JsonRecord[]>;
  singletons: Record<string, unknown>;
  folioCounters: Record<string, number>;
  revision: string;
  storage: 'postgres' | 'local-dev';
}

export interface SyncChange {
  collection: string;
  upserts?: JsonRecord[];
  deletedIds?: string[];
}

export interface SyncRequest {
  changes?: SyncChange[];
  singletons?: Record<string, unknown>;
  folioCounters?: Record<string, number>;
}

export interface SyncResult {
  ok: boolean;
  revision: string;
  accepted: number;
  deleted: number;
  skipped: Array<{ collection: string; id: string; reason: string }>;
  conflicts: JsonRecord[];
}

/**
 * Quién escribe en el workspace. Sale siempre de la sesión autenticada, nunca
 * del cuerpo de la petición, para que la autoría no sea falsificable.
 * `system` cubre las escrituras internas (siembra, kiosco público).
 */
export interface SyncActor {
  id: string;
  username?: string;
  fullName?: string;
  role: UserAccountRole | 'system';
}

/** Colecciones cuyo importe conviene registrar en el detalle de auditoría. */
const AUDITED_AMOUNT_FIELDS: Record<string, string[]> = {
  payments: ['amount', 'currency', 'receiptNumber'],
  charges: ['amountCents'],
  seniatInvoices: ['totalUsd', 'invoiceNumber', 'controlNumber'],
  cashClosings: ['totalBs', 'totalUsd', 'folio'],
  expenses: ['amountUsd', 'amountBs']
};

const MAX_AUDIT_ROWS_PER_SYNC = 500;

export interface FileObjectRecord {
  id: string;
  clinic_id: string;
  patient_id?: string | null;
  category?: string | null;
  file_name?: string | null;
  content_type: string;
  byte_size: number;
  checksum: string;
  storage_key: string;
  storage_kind: string;
  created_by?: string | null;
  created_at?: string;
}

const COLLECTION_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{1,63}$/;
const MAX_RECORDS_PER_SYNC = 5000;
const MAX_RECORD_BYTES = 8 * 1024 * 1024;
const FILE_ID_PATTERN = /file-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Extrae los ids de archivo (`file-<uuid>`) referenciados en un registro, para
 * poder marcar sus objetos como eliminados cuando el registro se borra.
 */
function extractFileIds(record: JsonRecord | undefined): string[] {
  if (!record) return [];
  const found = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      for (const match of value.match(FILE_ID_PATTERN) || []) found.add(match);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value && typeof value === 'object') {
      for (const item of Object.values(value as Record<string, unknown>)) visit(item);
    }
  };
  visit(record);
  return Array.from(found);
}

export function assertCollectionName(collection: string): string {
  const clean = String(collection || '').trim();
  if (!COLLECTION_PATTERN.test(clean)) {
    throw new Error(`Nombre de colección inválido: "${collection}".`);
  }
  return clean;
}

function recordIdOf(record: JsonRecord, fallback?: string): string {
  const raw = typeof record.id === 'string' ? record.id.trim() : '';
  if (raw) return raw;
  return fallback || `rec-${crypto.randomUUID()}`;
}

function naturalKeysFor(collection: string, record: JsonRecord): string[] {
  const keys: string[] = [];
  if (collection === 'charges' && typeof record.key === 'string') keys.push(`charge:${record.key}`);
  if (collection === 'payments') {
    if (typeof record.idempotencyKey === 'string' && record.idempotencyKey) {
      keys.push(`payment-idem:${record.idempotencyKey}`);
    }
    if (typeof record.treatmentRefId === 'string' && record.treatmentRefId) {
      keys.push(`payment-treatment:${record.treatmentRefId}`);
    }
    if (typeof record.receiptNumber === 'string' && record.receiptNumber) {
      keys.push(`payment-folio:${record.receiptNumber}`);
    }
  }
  if (collection === 'seniatInvoices') {
    if (typeof record.invoiceNumber === 'string' && record.invoiceNumber) {
      keys.push(`invoice-number:${record.invoiceNumber}`);
    }
    if (typeof record.controlNumber === 'string' && record.controlNumber) {
      keys.push(`invoice-control:${record.controlNumber}`);
    }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Almacén local de desarrollo (sin PostgreSQL). Mantiene la misma semántica
// de upsert/borrado para que la app funcione al ejecutar `npm run dev` sin DB.
// ---------------------------------------------------------------------------

interface LocalAuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  userId: string;
  detail: JsonRecord;
  createdAt: string;
}

/** Tope del historial local: sin PostgreSQL el archivo no debe crecer sin fin. */
const MAX_LOCAL_AUDIT_ENTRIES = 1000;

interface LocalWorkspaceState {
  [clinicId: string]: {
    collections: Record<string, JsonRecord[]>;
    singletons: Record<string, unknown>;
    counters: Record<string, number>;
    audit?: LocalAuditEntry[];
    revision: string;
  };
}

const localStorePath = path.join(serverConfig.dataDir, 'workspace.json');
let localCache: LocalWorkspaceState | null = null;
let localMutex: Promise<unknown> = Promise.resolve();

function withLocalLock<T>(task: () => Promise<T>): Promise<T> {
  const next = localMutex.then(task, task);
  localMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function readLocalState(): Promise<LocalWorkspaceState> {
  if (localCache) return localCache;
  try {
    const raw = await fs.readFile(localStorePath, 'utf8');
    const parsed = JSON.parse(raw) as LocalWorkspaceState;
    localCache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    localCache = {};
  }
  return localCache;
}

async function writeLocalState(state: LocalWorkspaceState): Promise<void> {
  localCache = state;
  await fs.mkdir(path.dirname(localStorePath), { recursive: true });
  await fs.writeFile(localStorePath, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
}

function localClinic(state: LocalWorkspaceState, clinicId: string) {
  if (!state[clinicId]) {
    state[clinicId] = {
      collections: {},
      singletons: {},
      counters: {},
      revision: new Date(0).toISOString()
    };
  }
  return state[clinicId];
}

function localCollection(clinic: LocalWorkspaceState[string], collection: string): JsonRecord[] {
  if (!Array.isArray(clinic.collections[collection])) clinic.collections[collection] = [];
  return clinic.collections[collection];
}

/** Añade una entrada al historial del almacén local (modo sin PostgreSQL). */
function pushLocalAudit(
  clinic: LocalWorkspaceState[string],
  actor: SyncActor,
  entry: { action: string; entity: string; entityId: string; detail: JsonRecord }
): void {
  if (!Array.isArray(clinic.audit)) clinic.audit = [];
  clinic.audit.push({
    id: `audit-${crypto.randomUUID()}`,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    userId: actor.id,
    detail: entry.detail,
    createdAt: new Date().toISOString()
  });
  if (clinic.audit.length > MAX_LOCAL_AUDIT_ENTRIES) {
    clinic.audit = clinic.audit.slice(-MAX_LOCAL_AUDIT_ENTRIES);
  }
}

// ---------------------------------------------------------------------------
// PostgreSQL
// ---------------------------------------------------------------------------

async function getPostgresWorkspace(clinicId: string): Promise<WorkspaceSnapshot> {
  const [records, singletons, counters, revisionRow] = await Promise.all([
    query<{ collection: string; data: JsonRecord }>(
      `SELECT collection, data
         FROM app_records
        WHERE clinic_id = $1 AND deleted_at IS NULL
        ORDER BY updated_at ASC`,
      [clinicId]
    ),
    query<{ key: string; data: unknown }>(
      `SELECT key, data FROM app_singletons WHERE clinic_id = $1`,
      [clinicId]
    ),
    query<{ prefix: string; sequence: string }>(
      `SELECT prefix, sequence FROM folio_counters WHERE clinic_id = $1`,
      [clinicId]
    ),
    query<{ revision: string }>(
      `SELECT GREATEST(
          coalesce((SELECT max(updated_at) FROM app_records WHERE clinic_id = $1), to_timestamp(0)),
          coalesce((SELECT max(updated_at) FROM app_singletons WHERE clinic_id = $1), to_timestamp(0))
        )::text AS revision`,
      [clinicId]
    )
  ]);

  const collections: Record<string, JsonRecord[]> = {};
  for (const row of records) {
    if (!collections[row.collection]) collections[row.collection] = [];
    collections[row.collection].push(row.data);
  }

  const singletonMap: Record<string, unknown> = {};
  for (const row of singletons) singletonMap[row.key] = row.data;

  const counterMap: Record<string, number> = {};
  for (const row of counters) counterMap[row.prefix] = Number(row.sequence) || 0;

  return {
    collections,
    singletons: singletonMap,
    folioCounters: counterMap,
    revision: revisionRow[0]?.revision || new Date(0).toISOString(),
    storage: 'postgres'
  };
}

async function upsertRecord(
  client: PoolClient,
  clinicId: string,
  collection: string,
  record: JsonRecord,
  actor: SyncActor
): Promise<{ accepted: boolean; reason?: string; created?: boolean }> {
  const id = recordIdOf(record);
  const base = normalizeAssetUrls({ ...record, id });
  const withCollector = isCollectionWithCollector(collection);
  // El actor de cobro se sella en el servidor: `cashierName` sigue siendo el
  // responsable declarado por el operador y puede ser cualquiera.
  const data = withCollector
    ? {
        ...base,
        collectedByUserId: actor.id,
        collectedByName: actor.fullName || actor.username || actor.id,
        collectedAt: new Date().toISOString()
      }
    : base;
  const serialized = JSON.stringify(data);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_RECORD_BYTES) {
    return { accepted: false, reason: 'El registro excede el tamaño máximo permitido.' };
  }

  // `ON CONFLICT DO NOTHING` cubre tanto la PK como los índices naturales
  // (cargo, idempotencia de pago, folio, factura). Si no insertó, intentamos
  // actualizar la misma PK; si tampoco existe, era un duplicado natural.
  const inserted = await client.query(
    `INSERT INTO app_records (clinic_id, collection, record_id, data, created_by, updated_by)
     VALUES ($1, $2, $3, $4::jsonb, $5, $5)
     ON CONFLICT DO NOTHING
     RETURNING record_id`,
    [clinicId, collection, id, serialized, actor.id]
  );
  if (inserted.rowCount && inserted.rowCount > 0) return { accepted: true, created: true };

  // `created_by` no se toca: la autoría del alta se conserva aunque otro
  // usuario edite después. En los cobros, el actor y la fecha originales
  // también se preservan (COALESCE prefiere lo ya guardado).
  const updated = withCollector
    ? await client.query(
        `UPDATE app_records
            SET data = $4::jsonb || jsonb_build_object(
                  'collectedByUserId', coalesce(data->>'collectedByUserId', $5::text),
                  'collectedByName', coalesce(data->>'collectedByName', $6::text),
                  'collectedAt', coalesce(data->>'collectedAt', $7::text)
                ),
                updated_by = $5, updated_at = now(), deleted_at = NULL
          WHERE clinic_id = $1 AND collection = $2 AND record_id = $3
          RETURNING record_id`,
        [
          clinicId,
          collection,
          id,
          serialized,
          actor.id,
          actor.fullName || actor.username || actor.id,
          new Date().toISOString()
        ]
      )
    : await client.query(
        `UPDATE app_records
            SET data = $4::jsonb, updated_by = $5, updated_at = now(), deleted_at = NULL
          WHERE clinic_id = $1 AND collection = $2 AND record_id = $3
          RETURNING record_id`,
        [clinicId, collection, id, serialized, actor.id]
      );
  if (updated.rowCount && updated.rowCount > 0) return { accepted: true, created: false };

  return {
    accepted: false,
    reason: 'Duplicado por clave natural (cargo, pago o folio ya registrado).'
  };
}

/** Colecciones donde se deja constancia de quién registró el cobro. */
function isCollectionWithCollector(collection: string): boolean {
  return collection === 'payments' || collection === 'cashClosings';
}

function auditAmounts(collection: string, record: JsonRecord): JsonRecord {
  const fields = AUDITED_AMOUNT_FIELDS[collection];
  if (!fields) return {};
  const out: JsonRecord = {};
  for (const field of fields) {
    const value = record[field];
    if (value !== undefined && value !== null) out[field] = value;
  }
  return out;
}

async function syncPostgres(
  clinicId: string,
  payload: SyncRequest,
  actor: SyncActor
): Promise<SyncResult> {
  const changes = (payload.changes || []).slice(0, MAX_RECORDS_PER_SYNC);
  let accepted = 0;
  let deleted = 0;
  const skipped: SyncResult['skipped'] = [];
  const conflicts: JsonRecord[] = [];
  /** Filas de auditoría acumuladas; se insertan al final de la transacción. */
  const auditRows: Array<{
    action: string;
    entity: string;
    entityId: string;
    detail: JsonRecord;
  }> = [];
  let auditTruncated = false;

  const pushAudit = (
    action: string,
    entity: string,
    entityId: string,
    detail: JsonRecord
  ): void => {
    if (auditRows.length >= MAX_AUDIT_ROWS_PER_SYNC) {
      auditTruncated = true;
      return;
    }
    auditRows.push({ action, entity, entityId, detail });
  };

  await withTransaction(async (client) => {
    for (const change of changes) {
      const collection = assertCollectionName(change.collection);
      for (const record of change.upserts || []) {
        if (!record || typeof record !== 'object') continue;
        const result = await upsertRecord(client, clinicId, collection, record, actor);
        if (result.accepted) {
          accepted += 1;
          const id = recordIdOf(record);
          pushAudit(result.created ? 'record.create' : 'record.update', collection, id, {
            role: actor.role,
            username: actor.username,
            fullName: actor.fullName,
            ...auditAmounts(collection, record)
          });
        } else {
          skipped.push({ collection, id: recordIdOf(record), reason: result.reason || 'Duplicado' });
          // Se devuelve el registro canónico ya guardado para que el cliente
          // pueda reconciliar su estado local.
          const candidates = naturalKeysFor(collection, record)
            .map((entry) => entry.slice(entry.indexOf(':') + 1))
            .filter(Boolean);
          if (candidates.length > 0) {
            const existing = await client.query<{ data: JsonRecord }>(
              `SELECT data FROM app_records
                WHERE clinic_id = $1 AND collection = $2 AND deleted_at IS NULL
                  AND (
                    data->>'key' = ANY($3::text[])
                    OR data->>'idempotencyKey' = ANY($3::text[])
                    OR data->>'treatmentRefId' = ANY($3::text[])
                    OR data->>'receiptNumber' = ANY($3::text[])
                    OR data->>'invoiceNumber' = ANY($3::text[])
                    OR data->>'controlNumber' = ANY($3::text[])
                  )
                LIMIT 1`,
              [clinicId, collection, candidates]
            );
            if (existing.rows[0]) conflicts.push(existing.rows[0].data);
          }
        }
      }
      for (const rawId of change.deletedIds || []) {
        const id = String(rawId || '').trim();
        if (!id) continue;
        const result = await client.query<{ data: JsonRecord }>(
          `UPDATE app_records SET deleted_at = now(), updated_at = now(), deleted_by = $4
            WHERE clinic_id = $1 AND collection = $2 AND record_id = $3 AND deleted_at IS NULL
            RETURNING data`,
          [clinicId, collection, id, actor.id]
        );
        deleted += result.rowCount || 0;
        if (result.rowCount) {
          pushAudit('record.delete', collection, id, {
            role: actor.role,
            username: actor.username,
            fullName: actor.fullName,
            ...auditAmounts(collection, result.rows[0]?.data || {})
          });
        }
        // Al borrar el registro, sus archivos (radiografía, firma, comprobante)
        // quedan huérfanos en MinIO: se marcan para que no se sirvan más.
        // Solo se tocan los ids de archivo referenciados por ESE registro.
        if (result.rowCount) {
          const fileIds = extractFileIds(result.rows[0]?.data);
          if (fileIds.length > 0) {
            await client.query(
              `UPDATE file_objects SET deleted_at = now()
                WHERE clinic_id = $1 AND id = ANY($2::text[]) AND deleted_at IS NULL`,
              [clinicId, fileIds]
            );
          }
        }
      }
    }

    const singletons = payload.singletons || {};
    for (const [rawKey, value] of Object.entries(singletons)) {
      if (!COLLECTION_PATTERN.test(rawKey)) continue;
      await client.query(
        `INSERT INTO app_singletons (clinic_id, key, data)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (clinic_id, key)
         DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [clinicId, rawKey, JSON.stringify(value)]
      );
      pushAudit('singleton.update', rawKey, rawKey, {
        role: actor.role,
        username: actor.username,
        fullName: actor.fullName
      });
    }

    const counters = payload.folioCounters || {};
    for (const [rawPrefix, rawSequence] of Object.entries(counters)) {
      const prefix = String(rawPrefix || '').trim().toUpperCase();
      const sequence = Number(rawSequence);
      if (!/^[A-Z]{1,8}$/.test(prefix) || !Number.isFinite(sequence) || sequence < 0) continue;
      await client.query(
        `INSERT INTO folio_counters (clinic_id, prefix, sequence)
         VALUES ($1, $2, $3::bigint)
         ON CONFLICT (clinic_id, prefix)
         DO UPDATE SET sequence = GREATEST(folio_counters.sequence, EXCLUDED.sequence), updated_at = now()`,
        [clinicId, prefix, Math.floor(sequence)]
      );
    }

    // Una fila por registro escrito/borrado: así se puede responder "quién
    // cambió esto" sin reconstruir nada. El tope evita que una importación
    // masiva sature la tabla; en ese caso queda un resumen.
    if (auditTruncated) {
      auditRows.push({
        action: 'workspace.sync.bulk',
        entity: '',
        entityId: '',
        detail: {
          role: actor.role,
          username: actor.username,
          fullName: actor.fullName,
          accepted,
          deleted,
          note: `Se omitieron detalles por superar ${MAX_AUDIT_ROWS_PER_SYNC} registros.`
        }
      });
    }
    for (const row of auditRows) {
      await client.query(
        `INSERT INTO audit_log (clinic_id, user_id, action, entity, entity_id, detail)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          clinicId,
          actor.id,
          row.action,
          row.entity || null,
          row.entityId || null,
          JSON.stringify(row.detail)
        ]
      );
    }
  });

  const touched = new Set<string>();
  for (const change of changes) {
    if ((change.upserts?.length || 0) > 0 || (change.deletedIds?.length || 0) > 0) {
      touched.add(change.collection);
    }
  }
  if (Object.keys(payload.singletons || {}).length > 0) {
    for (const key of Object.keys(payload.singletons || {})) touched.add(key);
  }
  publishWorkspaceEvent({
    clinicId,
    collections: Array.from(touched),
    revision: new Date().toISOString()
  });

  return {
    ok: true,
    revision: new Date().toISOString(),
    accepted,
    deleted,
    skipped,
    conflicts
  };
}

async function syncLocal(
  clinicId: string,
  payload: SyncRequest,
  actor: SyncActor
): Promise<SyncResult> {
  return withLocalLock(async () => {
    const state = await readLocalState();
    const clinic = localClinic(state, clinicId);
    const changes = (payload.changes || []).slice(0, MAX_RECORDS_PER_SYNC);
    let accepted = 0;
    let deleted = 0;
    const skipped: SyncResult['skipped'] = [];
    const conflicts: JsonRecord[] = [];

    for (const change of changes) {
      const collection = assertCollectionName(change.collection);
      const list = localCollection(clinic, collection);

      for (const record of change.upserts || []) {
        if (!record || typeof record !== 'object') continue;
        const id = recordIdOf(record);
        const keys = naturalKeysFor(collection, record);
        const duplicate = keys.length
          ? list.find((existing) => {
              const existingId = recordIdOf(existing);
              if (existingId === id) return false;
              const existingKeys = naturalKeysFor(collection, existing);
              return keys.some((key) => existingKeys.includes(key));
            })
          : undefined;

        if (duplicate) {
          skipped.push({
            collection,
            id,
            reason: 'Duplicado por clave natural (cargo, pago o folio ya registrado).'
          });
          conflicts.push(duplicate);
          continue;
        }

        const index = list.findIndex((existing) => recordIdOf(existing) === id);
        const nextRecord: JsonRecord = { ...record, id };
        if (isCollectionWithCollector(collection) && index < 0) {
          nextRecord.collectedByUserId = actor.id;
          nextRecord.collectedByName = actor.fullName || actor.username || actor.id;
          nextRecord.collectedAt = new Date().toISOString();
        }
        if (index >= 0) list[index] = nextRecord;
        else list.push(nextRecord);
        accepted += 1;
        pushLocalAudit(clinic, actor, {
          action: index >= 0 ? 'record.update' : 'record.create',
          entity: collection,
          entityId: id,
          detail: {
            role: actor.role,
            username: actor.username,
            fullName: actor.fullName,
            ...auditAmounts(collection, record)
          }
        });
      }

      for (const rawId of change.deletedIds || []) {
        const id = String(rawId || '').trim();
        if (!id) continue;
        const index = list.findIndex((existing) => recordIdOf(existing) === id);
        if (index >= 0) {
          const [removed] = list.splice(index, 1);
          deleted += 1;
          pushLocalAudit(clinic, actor, {
            action: 'record.delete',
            entity: collection,
            entityId: id,
            detail: {
              role: actor.role,
              username: actor.username,
              fullName: actor.fullName,
              ...auditAmounts(collection, removed || {})
            }
          });
        }
      }
    }

    for (const [key, value] of Object.entries(payload.singletons || {})) {
      if (!COLLECTION_PATTERN.test(key)) continue;
      clinic.singletons[key] = value;
      pushLocalAudit(clinic, actor, {
        action: 'singleton.update',
        entity: key,
        entityId: key,
        detail: { role: actor.role, username: actor.username, fullName: actor.fullName }
      });
    }

    for (const [rawPrefix, rawSequence] of Object.entries(payload.folioCounters || {})) {
      const prefix = String(rawPrefix || '').trim().toUpperCase();
      const sequence = Number(rawSequence);
      if (!/^[A-Z]{1,8}$/.test(prefix) || !Number.isFinite(sequence) || sequence < 0) continue;
      clinic.counters[prefix] = Math.max(clinic.counters[prefix] || 0, Math.floor(sequence));
    }

    clinic.revision = new Date().toISOString();
    await writeLocalState(state);

    const touched = new Set<string>();
    for (const change of changes) {
      if ((change.upserts?.length || 0) > 0 || (change.deletedIds?.length || 0) > 0) {
        touched.add(change.collection);
      }
    }
    for (const key of Object.keys(payload.singletons || {})) touched.add(key);
    publishWorkspaceEvent({
      clinicId,
      collections: Array.from(touched),
      revision: clinic.revision
    });

    return {
      ok: true,
      revision: clinic.revision,
      accepted,
      deleted,
      skipped,
      conflicts
    };
  });
}

async function getLocalWorkspace(clinicId: string): Promise<WorkspaceSnapshot> {
  return withLocalLock(async () => {
    const state = await readLocalState();
    const clinic = localClinic(state, clinicId);
    return {
      collections: clinic.collections,
      singletons: clinic.singletons,
      folioCounters: clinic.counters,
      revision: clinic.revision,
      storage: 'local-dev'
    };
  });
}

// ---------------------------------------------------------------------------
// API pública del repositorio
// ---------------------------------------------------------------------------

export async function getWorkspace(clinicId: string): Promise<WorkspaceSnapshot> {
  if (isDatabaseEnabled()) return getPostgresWorkspace(clinicId);
  return getLocalWorkspace(clinicId);
}

/**
 * Devuelve solo la definición de una plantilla de ficha y la marca de la clínica.
 * Lo consume el kiosco público: nunca expone datos de pacientes.
 */
export async function getIntakeTemplateForKiosk(
  clinicId: string,
  templateId: string
): Promise<{ template: JsonRecord | null; branding: JsonRecord | null }> {
  const snapshot = await getWorkspace(clinicId);
  const templates = snapshot.collections.intakeTemplates || [];
  const template = templates.find((entry) => recordIdOf(entry) === templateId) || null;
  const config = (snapshot.singletons.clinicConfig || {}) as JsonRecord;
  const branding = config
    ? {
        clinicName: config.clinicName || '',
        logoUrl: config.logoUrl || '',
        phone: config.phone || '',
        waCountryCode: config.waCountryCode || '58'
      }
    : null;
  return { template, branding };
}

export async function syncWorkspace(
  clinicId: string,
  payload: SyncRequest,
  actor: SyncActor = { id: 'sistema', role: 'system' }
): Promise<SyncResult> {
  if (isDatabaseEnabled()) return syncPostgres(clinicId, payload, actor);
  return syncLocal(clinicId, payload, actor);
}

/**
 * Estado mínimo que necesita la política de escritura: la matriz de permisos
 * vigente y qué colecciones ya tienen datos (para la siembra inicial).
 *
 * Evita cargar el workspace completo en cada sincronización, que es el camino
 * caliente de la app.
 */
export async function getWritePolicyContext(clinicId: string): Promise<{
  rolePermissions: unknown;
  populatedCollections: Set<string>;
}> {
  if (!isDatabaseEnabled()) {
    const clinic = localClinic(await readLocalState(), clinicId);
    const populated = new Set<string>();
    for (const [collection, records] of Object.entries(clinic.collections)) {
      if (Array.isArray(records) && records.length > 0) populated.add(collection);
    }
    for (const key of Object.keys(clinic.singletons || {})) populated.add(key);
    return { rolePermissions: clinic.singletons?.rolePermissions, populatedCollections: populated };
  }

  const [singletons, collections] = await Promise.all([
    query<{ key: string; data: unknown }>(
      `SELECT key, data FROM app_singletons WHERE clinic_id = $1`,
      [clinicId]
    ),
    query<{ collection: string }>(
      `SELECT DISTINCT collection FROM app_records WHERE clinic_id = $1 AND deleted_at IS NULL`,
      [clinicId]
    )
  ]);

  const populated = new Set<string>();
  for (const row of collections) populated.add(row.collection);
  for (const row of singletons) populated.add(row.key);

  const permissions = singletons.find((row) => row.key === 'rolePermissions');
  return { rolePermissions: permissions?.data, populatedCollections: populated };
}

export interface AuditQuery {
  from?: string;
  to?: string;
  userId?: string;
  entity?: string;
  entityId?: string;
  action?: string;
  limit?: number;
  offset?: number;
}

export interface AuditEntry {
  id: string;
  createdAt: string;
  userId: string | null;
  userName: string | null;
  role: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  detail: JsonRecord | null;
}

/**
 * Historial de cambios de la clínica, del más reciente al más antiguo.
 * `userName`/`role` se resuelven contra `users`; si la cuenta ya no existe se
 * devuelve `null` en esos campos, pero la entrada se conserva.
 */
export async function queryAuditLog(
  clinicId: string,
  filters: AuditQuery = {}
): Promise<{ entries: AuditEntry[]; total: number }> {
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 200);
  const offset = Math.max(Number(filters.offset) || 0, 0);

  if (!isDatabaseEnabled()) {
    const clinic = localClinic(await readLocalState(), clinicId);
    const all = [...(clinic.audit || [])].reverse().filter((entry) => {
      if (filters.action && entry.action !== filters.action) return false;
      if (filters.entity && entry.entity !== filters.entity) return false;
      if (filters.entityId && entry.entityId !== filters.entityId) return false;
      if (filters.userId && entry.userId !== filters.userId) return false;
      if (filters.from && entry.createdAt < filters.from) return false;
      if (filters.to && entry.createdAt > filters.to) return false;
      return true;
    });
    return {
      entries: all.slice(offset, offset + limit).map((entry) => ({
        id: entry.id,
        createdAt: entry.createdAt,
        userId: entry.userId || null,
        userName: null,
        role: null,
        action: entry.action,
        entity: entry.entity || null,
        entityId: entry.entityId || null,
        detail: entry.detail || null
      })),
      total: all.length
    };
  }

  const where: string[] = ['a.clinic_id = $1'];
  const params: unknown[] = [clinicId];
  const add = (clause: (n: number) => string, value: unknown): void => {
    params.push(value);
    where.push(clause(params.length));
  };

  if (filters.from) add((n) => `a.created_at >= $${n}`, filters.from);
  if (filters.to) add((n) => `a.created_at <= $${n}`, filters.to);
  if (filters.userId) add((n) => `a.user_id = $${n}`, filters.userId);
  if (filters.entity) add((n) => `a.entity = $${n}`, filters.entity);
  if (filters.entityId) add((n) => `a.entity_id = $${n}`, filters.entityId);
  if (filters.action) add((n) => `a.action = $${n}`, filters.action);

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [rows, countRows] = await Promise.all([
    query<{
      id: string;
      created_at: string;
      user_id: string | null;
      user_name: string | null;
      role: string | null;
      action: string;
      entity: string | null;
      entity_id: string | null;
      detail: JsonRecord | null;
    }>(
      `SELECT a.id::text AS id,
              a.created_at::text AS created_at,
              a.user_id,
              u.full_name AS user_name,
              u.role,
              a.action,
              a.entity,
              a.entity_id,
              a.detail
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         ${whereSql}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query<{ total: string }>(
      `SELECT count(*)::text AS total FROM audit_log a ${whereSql}`,
      params
    )
  ]);

  return {
    entries: rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      userId: row.user_id,
      userName: row.user_name,
      role: row.role,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id,
      detail: row.detail
    })),
    total: Number(countRows[0]?.total || 0)
  };
}

export async function getFolioCounters(clinicId: string): Promise<Record<string, number>> {
  if (!isDatabaseEnabled()) {
    const snapshot = await getLocalWorkspace(clinicId);
    return snapshot.folioCounters;
  }
  const rows = await query<{ prefix: string; sequence: string }>(
    `SELECT prefix, sequence FROM folio_counters WHERE clinic_id = $1`,
    [clinicId]
  );
  const counters: Record<string, number> = {};
  for (const row of rows) counters[row.prefix] = Number(row.sequence) || 0;
  return counters;
}

export async function saveFileObject(record: FileObjectRecord): Promise<void> {
  if (!isDatabaseEnabled()) return;
  await query(
    `INSERT INTO file_objects
       (id, clinic_id, patient_id, category, file_name, content_type, byte_size, checksum, storage_key, storage_kind, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (id) DO UPDATE SET deleted_at = NULL`,
    [
      record.id,
      record.clinic_id,
      record.patient_id || null,
      record.category || null,
      record.file_name || null,
      record.content_type,
      record.byte_size,
      record.checksum,
      record.storage_key,
      record.storage_kind,
      record.created_by || null
    ]
  );
}

export async function getFileObject(clinicId: string, fileId: string): Promise<FileObjectRecord | null> {
  if (!isDatabaseEnabled()) return null;
  const rows = await query<FileObjectRecord>(
    `SELECT id, clinic_id, patient_id, category, file_name, content_type,
            byte_size, checksum, storage_key, storage_kind, created_by, created_at
       FROM file_objects
      WHERE clinic_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [clinicId, fileId]
  );
  return rows[0] || null;
}

export async function softDeleteFileObject(clinicId: string, fileId: string): Promise<boolean> {
  if (!isDatabaseEnabled()) return false;
  const result = await query(
    `UPDATE file_objects SET deleted_at = now()
      WHERE clinic_id = $1 AND id = $2 AND deleted_at IS NULL
      RETURNING id`,
    [clinicId, fileId]
  );
  return result.length > 0;
}
