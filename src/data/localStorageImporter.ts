import { syncWorkspace } from './api/workspace';
import { persistRecordAssets } from '../utils/assetStorage';

/**
 * Importador del almacén heredado del navegador hacia PostgreSQL/MinIO.
 *
 * Vive fuera del flujo normal de la app: solo la administradora lo ejecuta, una
 * vez, para rescatar los datos que quedaron en `localStorage` antes de que la
 * base central existiera. Es idempotente (upsert por `id` + claves naturales
 * del servidor) y borra las claves al terminar, para que el navegador deje de
 * ser fuente de verdad.
 */

/** Colecciones de dominio con su clave histórica de `localStorage`. */
const ARRAY_COLLECTIONS: Array<{ collection: string; storageKey: string }> = [
  { collection: 'patients', storageKey: 'dentalcloud_patients' },
  { collection: 'appointments', storageKey: 'dentalcloud_appointments' },
  { collection: 'budgets', storageKey: 'dentalcloud_budgets' },
  { collection: 'payments', storageKey: 'dentalcloud_payments' },
  { collection: 'evolutions', storageKey: 'dentalcloud_evolutions' },
  { collection: 'prescriptions', storageKey: 'dentalcloud_prescriptions' },
  { collection: 'consents', storageKey: 'dentalcloud_consents' },
  { collection: 'customConsentTemplates', storageKey: 'dentalcloud_custom_consent_templates' },
  { collection: 'waReminders', storageKey: 'dentalcloud_wa_reminders' },
  { collection: 'odontogramControls', storageKey: 'dentalcloud_odontogram_controls' },
  { collection: 'secuenciaTratamientos', storageKey: 'dentalcloud_secuencias' },
  { collection: 'clinicalImages', storageKey: 'dentalcloud_images' },
  { collection: 'doctors', storageKey: 'dentalcloud_doctors' },
  { collection: 'seniatInvoices', storageKey: 'dentalcloud_seniat_invoices' },
  { collection: 'expenses', storageKey: 'dentalcloud_expenses' },
  { collection: 'equipment', storageKey: 'dentalcloud_equipment' },
  { collection: 'descartables', storageKey: 'dentalcloud_descartables' },
  { collection: 'procedureTemplates', storageKey: 'dentalcloud_procedure_templates' },
  { collection: 'installmentPlans', storageKey: 'dentalcloud_installment_plans' },
  { collection: 'catalogItems', storageKey: 'dentalcloud_catalog_items' },
  { collection: 'vademecumItems', storageKey: 'dentalcloud_vademecum' },
  { collection: 'rateHistory', storageKey: 'dentalcloud_rate_history' },
  { collection: 'intakeTemplates', storageKey: 'dentalcloud_intake_templates' },
  { collection: 'intakeSubmissions', storageKey: 'dentalcloud_intake_submissions' },
  { collection: 'blockedSlots', storageKey: 'dentalcloud_blocked_slots' },
  { collection: 'liquidations', storageKey: 'dentalcloud_liquidations' },
  { collection: 'cashClosings', storageKey: 'dentalcloud_cash_closings' },
  { collection: 'charges', storageKey: 'dentalcloud_charges' }
];

/** Singletons de dominio (objeto único por clave). */
const SINGLETON_COLLECTIONS: Array<{ key: string; storageKey: string }> = [
  { key: 'clinicConfig', storageKey: 'dentalcloud_clinic_config' },
  { key: 'rolePermissions', storageKey: 'dentalcloud_role_permissions' },
  { key: 'odontograms', storageKey: 'dentalcloud_odontograms' },
  { key: 'rates', storageKey: 'dentalcloud_rates_multi' }
];

export interface ImportCollectionReport {
  collection: string;
  found: number;
  imported: number;
  skipped: number;
  removed: boolean;
}

export interface ImportReport {
  dryRun: boolean;
  collections: ImportCollectionReport[];
  singletons: Array<{ key: string; found: boolean; imported: boolean }>;
  folioCounters: Record<string, number>;
  totalImported: number;
}

function readJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function removeKey(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignorar almacenamiento restringido (WebView de escáner QR).
  }
}

/**
 * Ejecuta la importación. Con `dryRun` solo cuenta lo que hay, sin enviar nada:
 * permite revisar antes de escribir en la base central.
 */
export async function importLegacyLocalStorage(params: {
  token: string;
  clinicId: string;
  dryRun?: boolean;
}): Promise<ImportReport> {
  const { token, clinicId, dryRun = false } = params;

  const collections: ImportCollectionReport[] = [];
  const singletons: ImportReport['singletons'] = [];
  let totalImported = 0;

  for (const { collection, storageKey } of ARRAY_COLLECTIONS) {
    const parsed = readJson<unknown>(storageKey);
    const records = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];

    if (records.length === 0) {
      collections.push({ collection, found: 0, imported: 0, skipped: 0, removed: false });
      continue;
    }

    if (dryRun) {
      collections.push({ collection, found: records.length, imported: 0, skipped: 0, removed: false });
      continue;
    }

    const sanitized = await Promise.all(
      records.map((record) => persistRecordAssets(collection, record, token, clinicId))
    );
    const result = await syncWorkspace(token, clinicId, {
      changes: [{ collection, upserts: sanitized }]
    });

    const imported = result.accepted;
    totalImported += imported;
    collections.push({
      collection,
      found: records.length,
      imported,
      skipped: result.skipped.length,
      removed: true
    });
    removeKey(storageKey);
  }

  for (const { key, storageKey } of SINGLETON_COLLECTIONS) {
    const value = readJson<unknown>(storageKey);
    if (value === null || typeof value !== 'object') {
      singletons.push({ key, found: false, imported: false });
      continue;
    }
    if (dryRun) {
      singletons.push({ key, found: true, imported: false });
      continue;
    }
    const sanitized = await persistRecordAssets(
      key,
      value as Record<string, unknown>,
      token,
      clinicId
    );
    await syncWorkspace(token, clinicId, { singletons: { [key]: sanitized } });
    singletons.push({ key, found: true, imported: true });
    removeKey(storageKey);
  }

  // Los contadores de folios deben quedar al día tras importar documentos.
  const counters = readJson<Record<string, number>>('dentalcloud_folio_counters') || {};
  if (!dryRun && Object.keys(counters).length > 0) {
    await syncWorkspace(token, clinicId, { folioCounters: counters });
    removeKey('dentalcloud_folio_counters');
  }

  return { dryRun, collections, singletons, folioCounters: counters, totalImported };
}

/** Cuenta rápida de registros heredados, para el aviso previo al importar. */
export function peekLegacyLocalStorage(): {
  collections: Array<{ collection: string; found: number }>;
  total: number;
} {
  const collections = ARRAY_COLLECTIONS.map(({ collection, storageKey }) => {
    const parsed = readJson<unknown>(storageKey);
    return { collection, found: Array.isArray(parsed) ? parsed.length : 0 };
  });
  return {
    collections,
    total: collections.reduce((sum, entry) => sum + entry.found, 0)
  };
}
