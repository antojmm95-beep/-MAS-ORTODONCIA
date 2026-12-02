import type { StoredUserRecord } from '../utils/authServer.ts';
import {
  readUserStoreFile,
  resolveSafeUserStorePath,
  writeUserStoreFile
} from '../utils/authServer.ts';
import { isDatabaseEnabled, query, withTransaction } from './db.ts';
import { serverConfig } from './config.ts';

const { dataDir, filePath } = resolveSafeUserStorePath(process.cwd());
const memoryRevoked = new Set<string>();
let importAttempted = false;

interface UserRow {
  id: string;
  clinic_id: string | null;
  username: string;
  normalized_username: string;
  full_name: string;
  role: StoredUserRecord['role'];
  doctor_id: string | null;
  doctor_name: string | null;
  active: boolean;
  salt: string;
  password_hash: string;
  password_changed_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  last_login_at: string | Date | null;
}

function toIso(value: string | Date | null | undefined): string | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function rowToUser(row: UserRow): StoredUserRecord {
  return {
    id: row.id,
    username: row.username,
    normalizedUsername: row.normalized_username,
    fullName: row.full_name,
    role: row.role,
    clinicId: row.clinic_id || undefined,
    doctorId: row.doctor_id || undefined,
    doctorName: row.doctor_name || undefined,
    active: row.active,
    salt: row.salt,
    passwordHash: row.password_hash,
    passwordChangedAt: toIso(row.password_changed_at),
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
    lastLoginAt: toIso(row.last_login_at)
  };
}

async function insertMany(records: StoredUserRecord[]): Promise<void> {
  if (records.length === 0) return;
  await withTransaction(async (client) => {
    for (const user of records) {
      await client.query(
        `INSERT INTO users
           (id, clinic_id, username, normalized_username, full_name, role, doctor_id, doctor_name,
            active, salt, password_hash, password_changed_at, created_at, updated_at, last_login_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO NOTHING`,
        [
          user.id,
          user.clinicId || serverConfig.defaultClinicId,
          user.username,
          user.normalizedUsername,
          user.fullName,
          user.role,
          user.doctorId || null,
          user.doctorName || null,
          user.active,
          user.salt,
          user.passwordHash,
          user.passwordChangedAt || null,
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt || null
        ]
      );
    }
  });
}

/**
 * Importa una sola vez los usuarios existentes de `.data/users.json` a
 * PostgreSQL conservando exactamente los hashes scrypt (las claves siguen
 * funcionando sin recrear cuentas).
 */
async function importLegacyUsersIfNeeded(): Promise<void> {
  if (importAttempted) return;
  importAttempted = true;
  try {
    const existing = await query<{ count: string }>('SELECT count(*)::text AS count FROM users');
    if (Number(existing[0]?.count || 0) > 0) return;
    const legacy = await readUserStoreFile(filePath);
    if (legacy.length === 0) return;
    await insertMany(legacy);
    console.log(`[users] Importados ${legacy.length} usuarios desde .data/users.json a PostgreSQL.`);
  } catch (error) {
    console.error('[users] No se pudo importar usuarios heredados:', error);
  }
}

export async function readUsers(): Promise<StoredUserRecord[]> {
  if (!isDatabaseEnabled()) return readUserStoreFile(filePath);
  await importLegacyUsersIfNeeded();
  const rows = await query<UserRow>(
    `SELECT id, clinic_id, username, normalized_username, full_name, role, doctor_id, doctor_name,
            active, salt, password_hash, password_changed_at, created_at, updated_at, last_login_at
       FROM users
      ORDER BY created_at ASC`
  );
  return rows.map(rowToUser);
}

export async function writeUsers(records: StoredUserRecord[]): Promise<void> {
  if (!isDatabaseEnabled()) {
    await writeUserStoreFile(dataDir, filePath, records);
    return;
  }
  await withTransaction(async (client) => {
    for (const user of records) {
      await client.query(
        `INSERT INTO users
           (id, clinic_id, username, normalized_username, full_name, role, doctor_id, doctor_name,
            active, salt, password_hash, password_changed_at, created_at, updated_at, last_login_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO UPDATE SET
           clinic_id = EXCLUDED.clinic_id,
           username = EXCLUDED.username,
           normalized_username = EXCLUDED.normalized_username,
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           doctor_id = EXCLUDED.doctor_id,
           doctor_name = EXCLUDED.doctor_name,
           active = EXCLUDED.active,
           salt = EXCLUDED.salt,
           password_hash = EXCLUDED.password_hash,
           password_changed_at = EXCLUDED.password_changed_at,
           updated_at = EXCLUDED.updated_at,
           last_login_at = EXCLUDED.last_login_at`,
        [
          user.id,
          user.clinicId || serverConfig.defaultClinicId,
          user.username,
          user.normalizedUsername,
          user.fullName,
          user.role,
          user.doctorId || null,
          user.doctorName || null,
          user.active,
          user.salt,
          user.passwordHash,
          user.passwordChangedAt || null,
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt || null
        ]
      );
    }
    const ids = records.map((user) => user.id);
    if (ids.length === 0) {
      await client.query('DELETE FROM users');
    } else {
      await client.query('DELETE FROM users WHERE id <> ALL($1::text[])', [ids]);
    }
  });
}

export async function isTokenRevoked(jti: string): Promise<boolean> {
  if (!isDatabaseEnabled()) return memoryRevoked.has(jti);
  const rows = await query<{ jti: string }>(
    `SELECT jti FROM revoked_tokens WHERE jti = $1 AND expires_at > now()`,
    [jti]
  );
  return rows.length > 0;
}

export async function revokeToken(jti: string, expiresAtMs: number): Promise<void> {
  if (!isDatabaseEnabled()) {
    memoryRevoked.add(jti);
    return;
  }
  await query(
    `INSERT INTO revoked_tokens (jti, expires_at)
     VALUES ($1, to_timestamp($2 / 1000.0))
     ON CONFLICT (jti) DO NOTHING`,
    [jti, expiresAtMs]
  );
}

export async function pruneRevokedTokens(): Promise<void> {
  if (!isDatabaseEnabled()) {
    memoryRevoked.clear();
    return;
  }
  await query(`DELETE FROM revoked_tokens WHERE expires_at <= now()`);
}
