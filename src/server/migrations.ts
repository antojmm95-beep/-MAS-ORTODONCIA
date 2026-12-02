import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { serverConfig } from './config.ts';
import { getPool, isDatabaseEnabled } from './db.ts';

/**
 * Runner de migraciones versionadas.
 *
 * La fuente única del esquema son los archivos `migrations/NNN_*.sql` en orden
 * lexicográfico. Se aplica cada uno una sola vez y se registra en
 * `schema_migrations`, de modo que arrancar el servidor dos veces no re-ejecuta
 * nada. Sustituye al DDL embebido en `schema.ts` como camino de producción.
 */

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

export interface AppliedMigration {
  version: string;
  checksum: string;
}

const CREATE_TRACKING_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version     text PRIMARY KEY,
  checksum    text NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
`;

function checksumOf(sql: string): string {
  return crypto.createHash('sha256').update(sql, 'utf8').digest('hex').slice(0, 32);
}

async function listMigrationFiles(): Promise<Array<{ version: string; filePath: string }>> {
  let entries: string[];
  try {
    entries = await fs.readdir(MIGRATIONS_DIR);
  } catch {
    return [];
  }
  return entries
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ version: name, filePath: path.join(MIGRATIONS_DIR, name) }));
}

export interface MigrateOptions {
  /** Reaplica migraciones cuyo archivo cambió respecto al checksum guardado. */
  allowChecksumChanges?: boolean;
}

export async function runMigrations(options: MigrateOptions = {}): Promise<AppliedMigration[]> {
  if (!isDatabaseEnabled()) {
    console.warn('[migrate] DATABASE_URL no configurada: no hay migraciones que aplicar.');
    return [];
  }
  const pool = getPool();
  if (!pool) return [];

  await pool.query(CREATE_TRACKING_TABLE);
  const files = await listMigrationFiles();
  if (files.length === 0) {
    console.warn('[migrate] No se encontraron archivos .sql en migrations/.');
    return [];
  }

  const appliedRows = await pool.query<{ version: string; checksum: string }>(
    'SELECT version, checksum FROM schema_migrations'
  );
  const applied = new Map(appliedRows.rows.map((row) => [row.version, row.checksum]));
  const result: AppliedMigration[] = [];

  for (const { version, filePath } of files) {
    const sql = await fs.readFile(filePath, 'utf8');
    const checksum = checksumOf(sql);
    const previous = applied.get(version);

    if (previous === checksum) continue;
    if (previous && previous !== checksum && !options.allowChecksumChanges) {
      throw new Error(
        `La migración ${version} cambió después de aplicarse (checksum distinto). ` +
          'Cree una migración nueva en lugar de editar una ya aplicada.'
      );
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        `INSERT INTO schema_migrations (version, checksum)
         VALUES ($1, $2)
         ON CONFLICT (version) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now()`,
        [version, checksum]
      );
      await client.query('COMMIT');
      result.push({ version, checksum });
      console.log(`[migrate] Aplicada ${version}`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(
        `Falló la migración ${version}: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      client.release();
    }
  }

  if (result.length === 0) console.log('[migrate] Esquema al día.');
  return result;
}

/** Ejecuta las migraciones al arrancar si `AUTO_MIGRATE` está activo. */
export async function autoMigrate(): Promise<boolean> {
  if (!isDatabaseEnabled() || !serverConfig.autoMigrate) return false;
  try {
    await runMigrations();
    return true;
  } catch (error) {
    console.error('[migrate] Error al migrar:', error instanceof Error ? error.message : error);
    throw error;
  }
}

/** Indica si hay archivos de migración disponibles en disco. */
export async function hasMigrationFiles(): Promise<boolean> {
  return (await listMigrationFiles()).length > 0;
}
