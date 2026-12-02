import crypto from 'node:crypto';
import path from 'node:path';

export interface StorageConfig {
  enabled: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return /^(1|true|yes|si|sí)$/i.test(value.trim());
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const s3Endpoint = (process.env.S3_ENDPOINT || '').trim();
const s3Bucket = (process.env.S3_BUCKET || '').trim();
const s3AccessKey = (process.env.S3_ACCESS_KEY_ID || '').trim();
const s3SecretKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim();
const s3Enabled = Boolean(s3Endpoint && s3Bucket && s3AccessKey && s3SecretKey);

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const isProduction = process.env.NODE_ENV === 'production';

// En producción el secreto es obligatorio: un secreto aleatorio en cada arranque
// invalidaría todas las sesiones tras un reinicio.
if (isProduction && !(process.env.SESSION_SECRET || '').trim()) {
  throw new Error('SESSION_SECRET es obligatorio en producción. Configure el archivo .env.');
}

export const serverConfig = {
  port: numberFromEnv(process.env.PORT, 3000),
  isProduction,
  sessionSecret: (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex'),
  sessionSecretWasGenerated: !(process.env.SESSION_SECRET || '').trim(),
  adminPasscode: process.env.ADMIN_PASSCODE || '',
  defaultClinicId: (process.env.DEFAULT_CLINIC_ID || 'clinica-principal').trim(),
  databaseUrl,
  databaseEnabled: Boolean(databaseUrl),
  autoMigrate: boolFromEnv(process.env.AUTO_MIGRATE, true),
  dataDir: path.resolve(process.cwd(), '.data'),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || '.data/uploads'),
  maxUploadBytes: numberFromEnv(process.env.MAX_UPLOAD_MB, 30) * 1024 * 1024,
  fileUrlTtlSeconds: numberFromEnv(process.env.FILE_URL_TTL_SECONDS, 7 * 24 * 60 * 60),
  storage: {
    enabled: s3Enabled,
    endpoint: s3Endpoint || 'http://127.0.0.1:9000',
    region: (process.env.S3_REGION || 'us-east-1').trim(),
    bucket: s3Bucket || 'mas-ortodoncia',
    accessKeyId: s3AccessKey,
    secretAccessKey: s3SecretKey,
    forcePathStyle: boolFromEnv(process.env.S3_FORCE_PATH_STYLE, true)
  } satisfies StorageConfig
};

export function clinicIdFromHeader(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  return raw || serverConfig.defaultClinicId;
}
