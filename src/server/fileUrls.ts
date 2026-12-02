import crypto from 'node:crypto';
import { serverConfig } from './config.ts';

const FILE_URL_PREFIX = '/api/files/';

function signFileAccess(fileId: string, clinicId: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', serverConfig.sessionSecret)
    .update(`file:${fileId}:${clinicId}:${expiresAt}`)
    .digest('base64url');
}

/** URL estable (sin firma) que se guarda en la base de datos. */
export function stableFileUrl(fileId: string, clinicId: string): string {
  return `${FILE_URL_PREFIX}${encodeURIComponent(fileId)}?clinic=${encodeURIComponent(clinicId)}`;
}

/** URL firmada de corta/mediana duración para renderizar en <img> o descargar. */
export function buildSignedFileUrl(fileId: string, clinicId: string): string {
  const expiresAt = Date.now() + serverConfig.fileUrlTtlSeconds * 1000;
  const sig = signFileAccess(fileId, clinicId, expiresAt);
  return `${FILE_URL_PREFIX}${encodeURIComponent(fileId)}?clinic=${encodeURIComponent(
    clinicId
  )}&expires=${expiresAt}&sig=${sig}`;
}

export function verifyFileSignature(
  fileId: string,
  clinicId: string,
  expiresAt: number,
  sig: string
): boolean {
  if (!fileId || !clinicId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  const expected = signFileAccess(fileId, clinicId, expiresAt);
  const a = Buffer.from(sig || '', 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseFileUrl(value: string): { fileId: string; clinicId: string } | null {
  const index = value.indexOf(FILE_URL_PREFIX);
  if (index < 0) return null;
  try {
    const url = new URL(value.slice(index), 'http://localhost');
    const fileId = decodeURIComponent(url.pathname.slice(FILE_URL_PREFIX.length));
    const clinicId = url.searchParams.get('clinic') || serverConfig.defaultClinicId;
    if (!fileId) return null;
    return { fileId, clinicId };
  } catch {
    return null;
  }
}

function mapStrings(value: unknown, mapper: (text: string) => string): unknown {
  if (typeof value === 'string') return mapper(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, mapper));
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = mapStrings(item, mapper);
    }
    return result;
  }
  return value;
}

/**
 * Antes de guardar se quitan las firmas volátiles de las URLs. Así la base
 * conserva una referencia estable y el servidor puede re-firmar en cada carga.
 */
export function normalizeAssetUrls<T>(value: T): T {
  return mapStrings(value, (text) => {
    const parsed = parseFileUrl(text);
    if (!parsed) return text;
    return stableFileUrl(parsed.fileId, parsed.clinicId);
  }) as T;
}

/** Al entregar datos al navegador se generan URLs firmadas vigentes. */
export function refreshAssetUrls<T>(value: T): T {
  return mapStrings(value, (text) => {
    const parsed = parseFileUrl(text);
    if (!parsed) return text;
    const current = new URL(text, 'http://localhost');
    if (current.searchParams.get('sig')) return text;
    return buildSignedFileUrl(parsed.fileId, parsed.clinicId);
  }) as T;
}
