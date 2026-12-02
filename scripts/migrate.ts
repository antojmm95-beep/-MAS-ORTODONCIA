import 'dotenv/config';
import { checkDatabase, closeDatabase } from '../src/server/db.ts';
import { runMigrations } from '../src/server/migrations.ts';
import { initStorage } from '../src/server/storage.ts';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[db:migrate] DATABASE_URL no está configurada.');
    process.exitCode = 1;
    return;
  }
  const health = await checkDatabase();
  if (!health.ok) {
    console.error('[db:migrate] PostgreSQL no responde:', health.error);
    process.exitCode = 1;
    return;
  }

  const applied = await runMigrations();
  console.log(`[db:migrate] ${applied.length} migración(es) aplicada(s).`);

  try {
    await initStorage();
  } catch (error) {
    console.warn(
      '[storage] No se pudo verificar MinIO/S3:',
      error instanceof Error ? error.message : error
    );
  }

  await closeDatabase();
}

main().catch((error) => {
  console.error('[db:migrate] Error:', error);
  process.exit(1);
});
