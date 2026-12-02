import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AppUserPublic, UserAccountRole } from '../types/dental.ts';
import { PASSWORD_MIN_LENGTH } from './passwordPolicy.ts';

export interface StoredUserRecord {
  id: string;
  username: string;
  normalizedUsername: string;
  fullName: string;
  role: UserAccountRole;
  /** Clínica del usuario. Si falta se asume la clínica por defecto. */
  clinicId?: string;
  doctorId?: string;
  doctorName?: string;
  active: boolean;
  salt: string;
  passwordHash: string;
  /**
   * Momento del último cambio de clave. Los tokens emitidos antes de esta
   * marca se consideran inválidos: así se cierran las demás sesiones.
   */
  passwordChangedAt?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface SessionTokenPayload {
  userId: string;
  username: string;
  role: UserAccountRole;
  fullName: string;
  clinicId?: string;
  doctorId?: string;
  doctorName?: string;
  jti: string;
  iat: number;
  exp: number;
}

const VALID_ROLES = new Set<UserAccountRole>(['administradora', 'doctor', 'secretaria']);
const SCRYPT_KEYLEN = 64;
const DEFAULT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsernameInput(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (trimmed.length < 3) {
    return 'El usuario debe tener al menos 3 caracteres.';
  }
  if (trimmed.length > 48) {
    return 'El usuario no debe superar los 48 caracteres.';
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return 'El usuario solo puede contener letras, números, punto (.), guion (-) o guion bajo (_).';
  }
  return null;
}

const PASSWORD_MAX_LENGTH = 128;

/**
 * Claves que aparecen en cualquier diccionario de fuerza bruta o que son
 * obvias para este sistema. Se comparan contra la clave en minúsculas y contra
 * la clave sin dígitos finales (`Password1234` → `password`).
 */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'passw0rd', 'contrasena', 'contraseña', 'clave',
  'admin', 'administrador', 'administradora', 'root', 'user', 'usuario',
  'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'iloveyou', 'welcome',
  'letmein', 'monkey', 'dragon', 'abc123', '123456', '123456789', '12345678',
  '111111', '000000', '654321', 'qwerty123', '1q2w3e4r', 'zaq12wsx',
  'clinica', 'clinica123', 'dental', 'dentista', 'odontologia', 'odonto',
  'ortodoncia', 'masortodoncia', 'sonrisa', 'muela', 'diente'
]);

/** Secuencias de teclado y numéricas que no aportan entropía. */
const TRIVIAL_SEQUENCES = [
  '0123456789', '1234567890', 'abcdefghij', 'qwertyuiop', 'asdfghjkl',
  '0987654321', '9876543210'
];

function collapseRepeats(value: string): string {
  return value.replace(/(.)\1{2,}/g, '$1');
}

/**
 * Política de contraseñas.
 *
 * Solo se valida al crear o cambiar una clave, nunca al iniciar sesión: una
 * cuenta creada con la política anterior sigue pudiendo entrar.
 *
 * `context` permite rechazar claves que contengan el usuario o el nombre, que
 * es la debilidad más común en un sistema con pocas cuentas internas.
 */
export function validatePasswordInput(
  raw: string,
  context?: { username?: string; fullName?: string }
): string | null {
  const password = String(raw ?? '');

  if (password.length < PASSWORD_MIN_LENGTH) {
    return `La clave debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `La clave no debe superar los ${PASSWORD_MAX_LENGTH} caracteres.`;
  }

  const lower = password.toLowerCase();

  const classes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password)
  ].filter(Boolean).length;
  if (classes < 3) {
    return 'La clave debe combinar al menos tres de estos tipos: minúsculas, mayúsculas, números y símbolos.';
  }

  // Comparar también sin los dígitos finales, que es el "endurecimiento"
  // habitual de una clave obvia (`Password1234`, `clinica2026`).
  const withoutTrailingDigits = lower.replace(/[0-9]+$/, '');
  const strippedForComparison = lower.replace(/[^a-z0-9]+$/, '').replace(/[0-9]+$/, '');

  if (
    COMMON_PASSWORDS.has(lower) ||
    (withoutTrailingDigits && COMMON_PASSWORDS.has(withoutTrailingDigits)) ||
    (strippedForComparison && COMMON_PASSWORDS.has(strippedForComparison))
  ) {
    return 'La clave es demasiado común. Elija una que no aparezca en listas de claves conocidas.';
  }

  // Prefijo de diccionario: `Password1234!Ab` se cuela si solo se comparan
  // cadenas exactas. Se rechaza cualquier clave que empiece por una palabra
  // común, porque el relleno posterior no aporta entropía real.
  const compactLower = lower.replace(/[^a-z0-9]/g, '');
  for (const common of COMMON_PASSWORDS) {
    if (common.length >= 5 && compactLower.startsWith(common)) {
      return 'La clave empieza por una palabra común. Elija una frase que no sea predecible.';
    }
  }

  if (TRIVIAL_SEQUENCES.some((sequence) => lower.includes(sequence))) {
    return 'La clave no puede contener secuencias simples (1234567890, qwerty…).';
  }

  // Repeticiones largas: "aaaaaaaaaaaa", "111111111111".
  if (collapseRepeats(password).length < 6) {
    return 'La clave no puede basarse en caracteres repetidos.';
  }

  // Se comparan también las versiones sin separadores: el usuario `dr.carlos`
  // se cuela en `Drcarlos2026!` si solo se busca la cadena literal.
  const compact = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');

  const username = compact(context?.username || '');
  const passwordCompact = compact(password);
  if (username.length >= 3 && passwordCompact.includes(username)) {
    return 'La clave no debe contener el nombre de usuario.';
  }

  const fullNameTokens = String(context?.fullName || '')
    .toLowerCase()
    .split(/[^a-záéíóúñü0-9]+/i)
    .filter((token) => token.length >= 4);
  const normalizedPassword = password
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  for (const token of fullNameTokens) {
    const normalizedToken = token.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (normalizedPassword.includes(normalizedToken)) {
      return 'La clave no debe contener el nombre de la persona.';
    }
  }

  return null;
}

export function validateUserRole(role: unknown): role is UserAccountRole {
  return typeof role === 'string' && VALID_ROLES.has(role as UserAccountRole);
}

/**
 * ¿Se emitió el token antes del último cambio de clave del usuario?
 *
 * Si el usuario nunca cambió su clave (`passwordChangedAt` nulo) cualquier
 * token es válido, de modo que desplegar esta función no cierra sesiones
 * existentes. Cuando sí cambió, los tokens anteriores quedan revocados.
 *
 * Se usa `<` estricto: un token emitido en el mismo milisegundo que el cambio
 * se considera válido (es el que acaba de entregar el propio cambio).
 */
export function isTokenOlderThanPasswordChange(
  issuedAtMs: number,
  passwordChangedAt?: string | null
): boolean {
  if (!passwordChangedAt) return false;
  const changedMs = Date.parse(passwordChangedAt);
  if (!Number.isFinite(changedMs)) return false;
  return issuedAtMs < changedMs;
}

export async function hashPasswordScrypt(
  password: string,
  providedSalt?: string
): Promise<{ salt: string; passwordHash: string }> {
  const salt = providedSalt || crypto.randomBytes(16).toString('hex');
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return {
    salt,
    passwordHash: derivedKey.toString('hex')
  };
}

export async function verifyPasswordScrypt(
  password: string,
  salt: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!password || !salt || !expectedHashHex) return false;
  const { passwordHash } = await hashPasswordScrypt(password, salt);
  const actualBuf = Buffer.from(passwordHash, 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(String(a || ''), 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(String(b || ''), 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function sanitizePublicUser(record: StoredUserRecord): AppUserPublic {
  return {
    id: record.id,
    username: record.username,
    fullName: record.fullName,
    role: record.role,
    clinicId: record.clinicId || undefined,
    doctorId: record.doctorId || undefined,
    doctorName: record.doctorName || undefined,
    active: record.active,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastLoginAt: record.lastLoginAt
  };
}

export function createSignedSessionToken(
  user: AppUserPublic,
  secret: string,
  ttlMs: number = DEFAULT_TOKEN_TTL_MS,
  nowMs: number = Date.now()
): string {
  const payload: SessionTokenPayload = {
    userId: user.id,
    username: user.username,
    role: user.role,
    fullName: user.fullName,
    clinicId: user.clinicId,
    doctorId: user.doctorId,
    doctorName: user.doctorName,
    jti: crypto.randomUUID(),
    iat: nowMs,
    exp: nowMs + ttlMs
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySignedSessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= nowMs) {
      return null;
    }
    if (!parsed.userId || !validateUserRole(parsed.role)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isAuthInitialized(records: StoredUserRecord[], envPasscode: string): boolean {
  if (envPasscode.trim().length > 0) return true;
  return records.some((u) => u.active && u.role === 'administradora');
}

export async function bootstrapInitialAdminRecord(
  records: StoredUserRecord[],
  input: { fullName: string; username: string; password: string },
  envPasscode: string,
  nowIso: string = new Date().toISOString()
): Promise<{ records: StoredUserRecord[]; user: StoredUserRecord }> {
  if (envPasscode.trim().length > 0 || records.some((u) => u.role === 'administradora' && u.active)) {
    throw new Error('La configuración inicial ya fue completada.');
  }
  const fullName = String(input.fullName || '').trim();
  if (fullName.length < 2) {
    throw new Error('Ingrese el nombre completo de la administradora.');
  }
  const usernameErr = validateUsernameInput(input.username);
  if (usernameErr) throw new Error(usernameErr);
  const passwordErr = validatePasswordInput(input.password, {
    username: input.username,
    fullName
  });
  if (passwordErr) throw new Error(passwordErr);

  const normalized = normalizeUsername(input.username);
  if (records.some((u) => u.normalizedUsername === normalized)) {
    throw new Error('Ese nombre de usuario ya existe.');
  }

  const { salt, passwordHash } = await hashPasswordScrypt(input.password);
  const adminRecord: StoredUserRecord = {
    id: `usr-${crypto.randomUUID()}`,
    username: String(input.username).trim(),
    normalizedUsername: normalized,
    fullName,
    role: 'administradora',
    active: true,
    salt,
    passwordHash,
    passwordChangedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastLoginAt: nowIso
  };

  return {
    records: [adminRecord, ...records],
    user: adminRecord
  };
}

export async function authenticateUserRecord(
  records: StoredUserRecord[],
  usernameInput: string,
  passwordInput: string,
  envPasscode: string,
  nowIso: string = new Date().toISOString()
): Promise<{ user: AppUserPublic; records: StoredUserRecord[] } | null> {
  const normalized = normalizeUsername(usernameInput);
  if (!normalized || !passwordInput) return null;

  // If ADMIN_PASSCODE env var is configured, it allows admin/administradora sign-in and overrides fallback
  const trimmedEnvPasscode = envPasscode.trim();
  if (
    trimmedEnvPasscode.length > 0 &&
    (normalized === 'admin' || normalized === 'administradora') &&
    timingSafeEqualStrings(passwordInput, trimmedEnvPasscode)
  ) {
    const existingAdmin = records.find((u) => u.role === 'administradora' && u.active);
    if (existingAdmin) {
      const updated = { ...existingAdmin, lastLoginAt: nowIso };
      return {
        user: sanitizePublicUser(updated),
        records: records.map((r) => (r.id === existingAdmin.id ? updated : r))
      };
    }
    const virtualAdmin: AppUserPublic = {
      id: 'env-admin',
      username: 'administradora',
      fullName: 'Administradora Principal',
      role: 'administradora',
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso
    };
    return { user: virtualAdmin, records };
  }

  const matched = records.find((u) => u.normalizedUsername === normalized);
  if (!matched || !matched.active) return null;

  const ok = await verifyPasswordScrypt(passwordInput, matched.salt, matched.passwordHash);
  if (!ok) return null;

  const updatedRecord: StoredUserRecord = {
    ...matched,
    lastLoginAt: nowIso
  };
  return {
    user: sanitizePublicUser(updatedRecord),
    records: records.map((r) => (r.id === matched.id ? updatedRecord : r))
  };
}

export async function createManagedUserRecord(
  records: StoredUserRecord[],
  input: {
    username: string;
    fullName: string;
    password: string;
    role: UserAccountRole;
    doctorId?: string;
    doctorName?: string;
    active?: boolean;
  },
  nowIso: string = new Date().toISOString()
): Promise<{ records: StoredUserRecord[]; user: StoredUserRecord }> {
  const fullName = String(input.fullName || '').trim();
  if (fullName.length < 2) {
    throw new Error('Ingrese el nombre completo del usuario.');
  }
  if (!validateUserRole(input.role)) {
    throw new Error('Rol inválido. Seleccione Doctor(a), Secretaria o Administradora.');
  }
  const usernameErr = validateUsernameInput(input.username);
  if (usernameErr) throw new Error(usernameErr);
  const passwordErr = validatePasswordInput(input.password, {
    username: input.username,
    fullName
  });
  if (passwordErr) throw new Error(passwordErr);

  const normalized = normalizeUsername(input.username);
  if (records.some((u) => u.normalizedUsername === normalized)) {
    throw new Error(`El usuario "${input.username.trim()}" ya está registrado.`);
  }

  const { salt, passwordHash } = await hashPasswordScrypt(input.password);
  const newUser: StoredUserRecord = {
    id: `usr-${crypto.randomUUID()}`,
    username: String(input.username).trim(),
    normalizedUsername: normalized,
    fullName,
    role: input.role,
    doctorId: input.role === 'doctor' ? input.doctorId?.trim() || undefined : undefined,
    doctorName: input.role === 'doctor' ? input.doctorName?.trim() || undefined : undefined,
    active: input.active !== undefined ? Boolean(input.active) : true,
    salt,
    passwordHash,
    passwordChangedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  return {
    records: [...records, newUser],
    user: newUser
  };
}

export async function updateManagedUserRecord(
  records: StoredUserRecord[],
  userId: string,
  patch: {
    username?: string;
    fullName?: string;
    password?: string;
    role?: UserAccountRole;
    doctorId?: string;
    doctorName?: string;
    active?: boolean;
  },
  actingUserId: string,
  nowIso: string = new Date().toISOString()
): Promise<{ records: StoredUserRecord[]; user: StoredUserRecord }> {
  const target = records.find((u) => u.id === userId);
  if (!target) {
    throw new Error('Usuario no encontrado.');
  }

  const nextRole = patch.role !== undefined ? patch.role : target.role;
  if (!validateUserRole(nextRole)) {
    throw new Error('Rol inválido.');
  }
  const nextActive = patch.active !== undefined ? Boolean(patch.active) : target.active;

  // Prevent disabling/demoting the last active Administradora
  if (target.role === 'administradora' && target.active && (nextRole !== 'administradora' || !nextActive)) {
    const otherActiveAdmins = records.filter(
      (u) => u.id !== target.id && u.role === 'administradora' && u.active
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error('Debe existir al menos una Administradora activa en el sistema.');
    }
  }
  if (target.id === actingUserId && !nextActive) {
    throw new Error('No puedes suspender tu propia cuenta activa.');
  }

  let nextUsername = target.username;
  let nextNormalized = target.normalizedUsername;
  if (patch.username !== undefined) {
    const usernameErr = validateUsernameInput(patch.username);
    if (usernameErr) throw new Error(usernameErr);
    nextUsername = patch.username.trim();
    nextNormalized = normalizeUsername(nextUsername);
    if (records.some((u) => u.id !== target.id && u.normalizedUsername === nextNormalized)) {
      throw new Error(`El usuario "${nextUsername}" ya está en uso.`);
    }
  }

  let nextFullName = target.fullName;
  if (patch.fullName !== undefined) {
    const cleanName = patch.fullName.trim();
    if (cleanName.length < 2) {
      throw new Error('El nombre completo debe tener al menos 2 caracteres.');
    }
    nextFullName = cleanName;
  }

  let nextSalt = target.salt;
  let nextHash = target.passwordHash;
  let nextPasswordChangedAt = target.passwordChangedAt;
  if (patch.password !== undefined && patch.password !== '') {
    // Se valida contra el usuario y nombre resultantes, no los anteriores: si
    // se cambiaron en la misma edición, la clave no debe contener los nuevos.
    const passwordErr = validatePasswordInput(patch.password, {
      username: nextUsername,
      fullName: nextFullName
    });
    if (passwordErr) throw new Error(passwordErr);
    const hashed = await hashPasswordScrypt(patch.password);
    nextSalt = hashed.salt;
    nextHash = hashed.passwordHash;
    // Un reset desde administración también invalida las sesiones abiertas del
    // afectado: es exactamente lo que se espera al resetear una clave.
    nextPasswordChangedAt = nowIso;
  }

  const updated: StoredUserRecord = {
    ...target,
    username: nextUsername,
    normalizedUsername: nextNormalized,
    fullName: nextFullName,
    role: nextRole,
    doctorId:
      nextRole === 'doctor'
        ? patch.doctorId !== undefined
          ? patch.doctorId.trim() || undefined
          : target.doctorId
        : undefined,
    doctorName:
      nextRole === 'doctor'
        ? patch.doctorName !== undefined
          ? patch.doctorName.trim() || undefined
          : target.doctorName
        : undefined,
    active: nextActive,
    salt: nextSalt,
    passwordHash: nextHash,
    passwordChangedAt: nextPasswordChangedAt,
    updatedAt: nowIso
  };

  return {
    records: records.map((u) => (u.id === target.id ? updated : u)),
    user: updated
  };
}

/**
 * Cambio de clave por el propio usuario.
 *
 * Deliberadamente **no** reutiliza `updateManagedUserRecord`: esa función acepta
 * `role`, `active` y `username`, y exponerla al usuario sería una escalada de
 * privilegios. Aquí solo se toca la clave del usuario indicado.
 *
 * Exige la clave actual para que una sesión robada no pueda apropiarse de la
 * cuenta cambiando la clave.
 */
export async function changeOwnPasswordRecord(
  records: StoredUserRecord[],
  userId: string,
  input: { currentPassword: string; newPassword: string },
  nowIso: string = new Date().toISOString()
): Promise<{ records: StoredUserRecord[]; user: StoredUserRecord }> {
  const target = records.find((u) => u.id === userId && u.active);
  // Mensaje único para "no existe" y "no coincide la clave": no se filtra si la
  // cuenta existe.
  if (!target) throw new Error('La clave actual no es correcta.');

  const currentOk = await verifyPasswordScrypt(
    input.currentPassword,
    target.salt,
    target.passwordHash
  );
  if (!currentOk) throw new Error('La clave actual no es correcta.');

  const newPassword = String(input.newPassword || '');
  if (newPassword === String(input.currentPassword || '')) {
    throw new Error('La clave nueva debe ser distinta de la actual.');
  }

  const passwordErr = validatePasswordInput(newPassword, {
    username: target.username,
    fullName: target.fullName
  });
  if (passwordErr) throw new Error(passwordErr);

  const { salt, passwordHash } = await hashPasswordScrypt(newPassword);
  const updated: StoredUserRecord = {
    ...target,
    salt,
    passwordHash,
    // Marca que invalida los tokens emitidos antes de este instante.
    passwordChangedAt: nowIso,
    updatedAt: nowIso
  };

  return {
    records: records.map((u) => (u.id === target.id ? updated : u)),
    user: updated
  };
}

export function deleteManagedUserRecord(
  records: StoredUserRecord[],
  userId: string,
  actingUserId: string
): StoredUserRecord[] {
  const target = records.find((u) => u.id === userId);
  if (!target) {
    throw new Error('Usuario no encontrado.');
  }
  if (target.id === actingUserId) {
    throw new Error('No puedes eliminar el usuario con el que iniciaste sesión.');
  }
  if (target.role === 'administradora' && target.active) {
    const otherActiveAdmins = records.filter(
      (u) => u.id !== target.id && u.role === 'administradora' && u.active
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error('No se puede eliminar la única Administradora activa.');
    }
  }
  return records.filter((u) => u.id !== userId);
}

export function resolveSafeUserStorePath(baseDir: string = process.cwd()): {
  dataDir: string;
  filePath: string;
} {
  const resolvedBase = path.resolve(baseDir);
  const dataDir = path.resolve(resolvedBase, '.data');
  const filePath = path.resolve(dataDir, 'users.json');
  if (!filePath.startsWith(dataDir + path.sep)) {
    throw new Error('Ruta de almacenamiento inválida.');
  }
  return { dataDir, filePath };
}

export async function readUserStoreFile(filePath: string): Promise<StoredUserRecord[]> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

export async function writeUserStoreFile(
  dataDir: string,
  filePath: string,
  records: StoredUserRecord[]
): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(records, null, 2), { encoding: 'utf8', mode: 0o600 });
}
