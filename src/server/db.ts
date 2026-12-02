import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { serverConfig } from './config.ts';
import { SCHEMA_SQL } from './schema.ts';

let pool: Pool | null = null;
let initialized = false;
let initializationPromise: Promise<boolean> | null = null;

export function isDatabaseEnabled(): boolean {
  return serverConfig.databaseEnabled;
}

export function getPool(): Pool | null {
  if (!serverConfig.databaseEnabled) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: serverConfig.databaseUrl,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: 'mas-ortodoncia'
    });
    pool.on('error', (error) => {
      console.error('[db] Error inesperado en el pool de PostgreSQL:', error.message);
    });
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const activePool = getPool();
  if (!activePool) throw new Error('PostgreSQL no está configurado (DATABASE_URL ausente).');
  const result = await activePool.query<T>(text, params);
  return result.rows;
}

export async function withTransaction<T>(task: (client: PoolClient) => Promise<T>): Promise<T> {
  const activePool = getPool();
  if (!activePool) throw new Error('PostgreSQL no está configurado (DATABASE_URL ausente).');
  const client = await activePool.connect();
  try {
    await client.query('BEGIN');
    const result = await task(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // El rollback puede fallar si la conexión ya se perdió; se propaga el error original.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Crea el esquema de forma idempotente.
 *
 * La fuente única es `migrations/*.sql` (ver `migrations.ts`). En producción
 * puede desactivarse con AUTO_MIGRATE=false y ejecutarse `npm run db:migrate`
 * durante el despliegue.
 */
export async function initDatabase(): Promise<boolean> {
  if (!serverConfig.databaseEnabled) {
    console.warn(
      '[db] DATABASE_URL no configurada: el servidor usará un almacén local de desarrollo. ' +
        'En producción configure PostgreSQL (ver docker-compose.yml).'
    );
    return false;
  }
  if (initialized) return true;
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    const activePool = getPool();
    if (!activePool) return false;
    if (serverConfig.autoMigrate) {
      const { autoMigrate, hasMigrationFiles } = await import('./migrations.ts');
      const applied = await autoMigrate();
      // Si no hay archivos de migración (instalación mínima), se usa el DDL
      // embebido para no dejar la base sin esquema.
      if (!applied && !(await hasMigrationFiles())) {
        await activePool.query(SCHEMA_SQL);
      }
    }
    initialized = true;
    console.log('[db] PostgreSQL conectado y esquema verificado.');
    return true;
  })();

  try {
    return await initializationPromise;
  } catch (error) {
    initializationPromise = null;
    throw error;
  }
}

export async function checkDatabase(): Promise<{ ok: boolean; error?: string }> {
  if (!serverConfig.databaseEnabled) return { ok: false, error: 'DATABASE_URL no configurada' };
  try {
    await query('SELECT 1');
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Error desconocido' };
  }
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    initialized = false;
  }
}
