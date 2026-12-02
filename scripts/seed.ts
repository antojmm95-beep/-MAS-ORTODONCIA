import 'dotenv/config';
import { closeDatabase, initDatabase } from '../src/server/db.ts';
import { syncWorkspace, getWorkspace } from '../src/server/repository.ts';
import { serverConfig } from '../src/server/config.ts';
import { initStorage } from '../src/server/storage.ts';
import {
  DETAILED_TREATMENT_CATALOG,
  DENTAL_VADEMECUM,
  INITIAL_DESCARTABLES,
  INITIAL_EQUIPMENT,
  DEFAULT_PROCEDURE_TEMPLATES,
  INITIAL_INTAKE_TEMPLATES,
  DEFAULT_CLINIC_CONFIG,
  DEFAULT_ROLE_PERMISSIONS
} from '../src/data/mockData';

/**
 * Siembra los catálogos base (tratamientos, vademécum, insumos, equipos,
 * plantillas) en PostgreSQL.
 *
 * Antes vivían como semillas en `localStorage`; ahora el navegador arranca
 * vacío y la base central entrega los catálogos. Es idempotente: no sobrescribe
 * los registros que la clínica ya haya editado.
 */
async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[seed] DATABASE_URL no está configurada.');
    process.exitCode = 1;
    return;
  }

  await initDatabase();
  try {
    await initStorage();
  } catch (error) {
    console.warn('[seed] MinIO/S3 no disponible:', error instanceof Error ? error.message : error);
  }

  const clinicId = serverConfig.defaultClinicId;
  const existing = await getWorkspace(clinicId);
  // La siembra es una escritura de sistema: no hay sesión y no debe quedar
  // atribuida a ninguna persona en el historial.
  const seedActor = { id: 'seed', fullName: 'Siembra inicial', role: 'system' } as const;

  const vademecum = DENTAL_VADEMECUM.map((item, idx) => ({
    id: `vad-${idx + 1}`,
    ...item,
    isCustom: false
  }));

  const catalogs: Array<{ collection: string; records: Array<Record<string, unknown>> }> = [
    { collection: 'catalogItems', records: DETAILED_TREATMENT_CATALOG as unknown as Array<Record<string, unknown>> },
    { collection: 'vademecumItems', records: vademecum as unknown as Array<Record<string, unknown>> },
    { collection: 'descartables', records: INITIAL_DESCARTABLES as unknown as Array<Record<string, unknown>> },
    { collection: 'equipment', records: INITIAL_EQUIPMENT as unknown as Array<Record<string, unknown>> },
    { collection: 'procedureTemplates', records: DEFAULT_PROCEDURE_TEMPLATES as unknown as Array<Record<string, unknown>> },
    { collection: 'intakeTemplates', records: INITIAL_INTAKE_TEMPLATES as unknown as Array<Record<string, unknown>> }
  ];

  for (const { collection, records } of catalogs) {
    const already = existing.collections[collection] || [];
    const known = new Set(
      already
        .map((entry) => (typeof entry.id === 'string' ? entry.id : ''))
        .filter(Boolean)
    );
    const pending = records.filter((record) => {
      const id = typeof record.id === 'string' ? record.id : '';
      return id && !known.has(id);
    });
    if (pending.length === 0) {
      console.log(`[seed] ${collection}: ${already.length} registros, nada que agregar.`);
      continue;
    }
    await syncWorkspace(clinicId, { changes: [{ collection, upserts: pending }] }, seedActor);
    console.log(`[seed] ${collection}: +${pending.length} registros sembrados.`);
  }

  // Singletons por defecto solo si aún no existen.
  const singletons: Record<string, unknown> = {};
  if (!existing.singletons.clinicConfig) singletons.clinicConfig = DEFAULT_CLINIC_CONFIG;
  if (!existing.singletons.rolePermissions) singletons.rolePermissions = DEFAULT_ROLE_PERMISSIONS;
  if (Object.keys(singletons).length > 0) {
    await syncWorkspace(clinicId, { singletons }, seedActor);
    console.log(`[seed] Configuración inicial sembrada: ${Object.keys(singletons).join(', ')}.`);
  }

  console.log('[seed] Catálogos base listos en PostgreSQL.');
  await closeDatabase();
}

main().catch((error) => {
  console.error('[seed] Error:', error);
  process.exit(1);
});
