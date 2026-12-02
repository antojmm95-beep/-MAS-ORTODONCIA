import { isDatabaseEnabled, query } from './db.ts';

/**
 * Límite de intentos de acceso.
 *
 * Dos ámbitos independientes, porque protegen de ataques distintos:
 * - `user:<usuario>` — fuerza bruta contra UNA cuenta (5 fallos / 15 min).
 * - `ip:<ip>` — *password spraying*: un intento por cuenta, muchas cuentas
 *   (20 fallos / 15 min). Sin esta dimensión el ataque clásico pasa invisible.
 *
 * Solo cuentan los FALLOS. Un acceso correcto limpia el estado, de modo que un
 * usuario legítimo que entra muchas veces nunca se bloquea por eso.
 *
 * El estado vive en `login_attempts` cuando hay PostgreSQL (sobrevive
 * reinicios) y en memoria si no, igual que `revoked_tokens` / `devTokens`.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_USER = 5;
const MAX_FAILURES_PER_IP = 20;
const BASE_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_LOCKOUT_MS = 24 * 60 * 60 * 1000;

interface AttemptRecord {
  failed: number;
  windowStartedAt: number;
  blockedUntil: number | null;
  lockouts: number;
}

/** Estado en memoria para el modo sin PostgreSQL. */
const memoryAttempts = new Map<string, AttemptRecord>();

export interface ThrottleKeys {
  /** Clave por cuenta. `null` si no hay usuario (p. ej. bootstrap). */
  user: string | null;
  /** Clave por IP. */
  ip: string;
}

export interface ThrottleCheck {
  allowed: boolean;
  retryAfterSeconds: number;
  /** Qué ámbito bloqueó: útil para el log, no se expone al cliente. */
  scope?: 'user' | 'ip';
}

function normalizeUserKey(username: string): string {
  return String(username || '').trim().toLowerCase();
}

function keysFor(keys: ThrottleKeys): Array<{ key: string; scope: 'user' | 'ip'; max: number }> {
  const out: Array<{ key: string; scope: 'user' | 'ip'; max: number }> = [];
  const user = normalizeUserKey(keys.user || '');
  if (user) out.push({ key: `user:${user}`, scope: 'user', max: MAX_FAILURES_PER_USER });
  const ip = String(keys.ip || '').trim();
  if (ip) out.push({ key: `ip:${ip}`, scope: 'ip', max: MAX_FAILURES_PER_IP });
  return out;
}

function remainingFrom(record: AttemptRecord, now: number): number {
  if (!record.blockedUntil || record.blockedUntil <= now) return 0;
  return Math.ceil((record.blockedUntil - now) / 1000);
}

/**
 * Duración del siguiente bloqueo: 15 min, 30, 60, 120… con tope de 24 h.
 * Escalar el castigo desalienta el ataque sostenido sin castigar un error
 * puntual de tecleo.
 */
function lockoutDuration(lockouts: number): number {
  const factor = 2 ** Math.min(lockouts, 8);
  return Math.min(BASE_LOCKOUT_MS * factor, MAX_LOCKOUT_MS);
}

async function readRecord(key: string): Promise<AttemptRecord | null> {
  if (!isDatabaseEnabled()) return memoryAttempts.get(key) || null;
  const rows = await query<{
    failed: number;
    window_started_at: string;
    blocked_until: string | null;
    lockouts: number;
  }>(
    `SELECT failed, window_started_at::text AS window_started_at,
            blocked_until::text AS blocked_until, lockouts
       FROM login_attempts WHERE key = $1`,
    [key]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    failed: Number(row.failed) || 0,
    windowStartedAt: new Date(row.window_started_at).getTime(),
    blockedUntil: row.blocked_until ? new Date(row.blocked_until).getTime() : null,
    lockouts: Number(row.lockouts) || 0
  };
}

async function writeRecord(key: string, record: AttemptRecord): Promise<void> {
  if (!isDatabaseEnabled()) {
    memoryAttempts.set(key, record);
    return;
  }
  await query(
    `INSERT INTO login_attempts (key, failed, window_started_at, blocked_until, lockouts, updated_at)
     VALUES ($1, $2, to_timestamp($3 / 1000.0), $4, $5, now())
     ON CONFLICT (key) DO UPDATE SET
       failed = EXCLUDED.failed,
       window_started_at = EXCLUDED.window_started_at,
       blocked_until = EXCLUDED.blocked_until,
       lockouts = EXCLUDED.lockouts,
       updated_at = now()`,
    [
      key,
      record.failed,
      record.windowStartedAt,
      record.blockedUntil ? new Date(record.blockedUntil).toISOString() : null,
      record.lockouts
    ]
  );
}

async function deleteRecord(key: string): Promise<void> {
  if (!isDatabaseEnabled()) {
    memoryAttempts.delete(key);
    return;
  }
  await query('DELETE FROM login_attempts WHERE key = $1', [key]);
}

/** ¿Puede intentarse el acceso ahora mismo? */
export async function checkLoginAllowed(keys: ThrottleKeys): Promise<ThrottleCheck> {
  const now = Date.now();
  let worst = 0;
  let scope: 'user' | 'ip' | undefined;

  for (const entry of keysFor(keys)) {
    const record = await readRecord(entry.key);
    if (!record) continue;
    const remaining = remainingFrom(record, now);
    if (remaining > worst) {
      worst = remaining;
      scope = entry.scope;
    }
  }

  return worst > 0
    ? { allowed: false, retryAfterSeconds: worst, scope }
    : { allowed: true, retryAfterSeconds: 0 };
}

/** Registra un intento fallido y bloquea si se supera el umbral del ámbito. */
export async function recordLoginFailure(keys: ThrottleKeys): Promise<void> {
  const now = Date.now();

  for (const entry of keysFor(keys)) {
    const previous = await readRecord(entry.key);
    let record: AttemptRecord;

    if (!previous) {
      record = { failed: 0, windowStartedAt: now, blockedUntil: null, lockouts: 0 };
    } else if (now - previous.windowStartedAt > WINDOW_MS) {
      // La ventana anterior expiró: se reinicia el conteo pero se conserva el
      // historial de bloqueos para que el siguiente castigo sea mayor.
      record = { failed: 0, windowStartedAt: now, blockedUntil: null, lockouts: previous.lockouts };
    } else {
      record = { ...previous };
    }

    record.failed += 1;

    if (record.failed >= entry.max && !(record.blockedUntil && record.blockedUntil > now)) {
      record.blockedUntil = now + lockoutDuration(record.lockouts);
      record.lockouts += 1;
    }

    await writeRecord(entry.key, record);
  }
}

/** Un acceso correcto limpia los contadores de esa cuenta y de esa IP. */
export async function recordLoginSuccess(keys: ThrottleKeys): Promise<void> {
  for (const entry of keysFor(keys)) {
    await deleteRecord(entry.key);
  }
}

/** Elimina registros vencidos. Se llama periódicamente para no crecer sin fin. */
export async function pruneLoginAttempts(): Promise<void> {
  const cutoff = new Date(Date.now() - WINDOW_MS).toISOString();
  if (!isDatabaseEnabled()) {
    const now = Date.now();
    for (const [key, record] of memoryAttempts) {
      const expired = now - record.windowStartedAt > WINDOW_MS;
      const unblocked = !record.blockedUntil || record.blockedUntil <= now;
      if (expired && unblocked) memoryAttempts.delete(key);
    }
    return;
  }
  await query(
    `DELETE FROM login_attempts
      WHERE window_started_at < $1::timestamptz
        AND (blocked_until IS NULL OR blocked_until <= now())`,
    [cutoff]
  );
}

/**
 * Solo para pruebas: limpia el estado en memoria y, si hay PostgreSQL, las
 * filas de prueba. Nunca se llama desde el servidor.
 */
export async function resetThrottleForTests(): Promise<void> {
  memoryAttempts.clear();
  if (!isDatabaseEnabled()) return;
  try {
    await query(`DELETE FROM login_attempts WHERE key LIKE 'user:prueba_%' OR key LIKE 'ip:10.%'`);
  } catch {
    // Si la tabla aún no existe en el entorno de test, no hay nada que limpiar.
  }
}

export const THROTTLE_LIMITS = {
  MAX_FAILURES_PER_USER,
  MAX_FAILURES_PER_IP,
  WINDOW_MS,
  BASE_LOCKOUT_MS,
  MAX_LOCKOUT_MS
};
