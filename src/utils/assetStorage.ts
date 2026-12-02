import { isStoredAssetUrl, uploadAsset } from '../data/api/workspace';

/**
 * Caché de subidas recientes. Se acota porque la clave es el base64 completo:
 * sin límite, unas pocas radiografías retendrían decenas de MB en memoria.
 */
const UPLOAD_CACHE_LIMIT = 20;
const uploadCache = new Map<string, string>();

function rememberUpload(dataUrl: string, url: string): void {
  uploadCache.set(dataUrl, url);
  while (uploadCache.size > UPLOAD_CACHE_LIMIT) {
    const oldest = uploadCache.keys().next().value;
    if (oldest === undefined) break;
    uploadCache.delete(oldest);
  }
}

export function isDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:');
}

export function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return fileToDataUrl(blob);
}

export async function fetchAssetAsDataUrl(url: string): Promise<string> {
  if (isDataUrl(url)) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No se pudo descargar el archivo (HTTP ${response.status}).`);
  return blobToDataUrl(await response.blob());
}

function mimeFromDataUrl(dataUrl: string): string {
  const match = /^data:([^;,]+)/.exec(dataUrl);
  return (match?.[1] || 'application/octet-stream').toLowerCase();
}

function nameFor(kind: string, dataUrl: string): string {
  const mime = mimeFromDataUrl(dataUrl);
  const ext =
    mime.includes('png')
      ? 'png'
      : mime.includes('jpeg') || mime.includes('jpg')
        ? 'jpg'
        : mime.includes('webp')
          ? 'webp'
          : mime.includes('pdf')
            ? 'pdf'
            : mime.includes('stl')
              ? 'stl'
              : mime.includes('audio')
                ? 'webm'
                : 'bin';
  return `${kind}-${Date.now()}.${ext}`;
}

async function persistDataUrlField(params: {
  record: Record<string, unknown>;
  field: string;
  token: string;
  clinicId: string;
  patientId?: string;
  category: string;
  kind: string;
}): Promise<void> {
  const value = params.record[params.field];
  if (!isDataUrl(value)) return;

  const cached = uploadCache.get(value);
  if (cached) {
    params.record[params.field] = cached;
    return;
  }

  const uploaded = await uploadAsset(params.token, params.clinicId, {
    dataUrl: value,
    contentType: mimeFromDataUrl(value),
    fileName: nameFor(params.kind, value),
    patientId: params.patientId,
    category: params.category
  });
  rememberUpload(value, uploaded.url);
  params.record[params.field] = uploaded.url;
}

/**
 * Sube a MinIO/S3 cualquier binario embebido antes de persistir el registro.
 * La base de datos solo conserva la referencia; el navegador deja de ser el
 * almacén de radiografías, firmas, audios y archivos STL.
 */
export async function persistRecordAssets(
  collection: string,
  record: Record<string, unknown>,
  token: string,
  clinicId: string
): Promise<Record<string, unknown>> {
  if (!token) return record;
  const next: Record<string, unknown> = { ...record };
  const patientId = typeof next.patientId === 'string' ? next.patientId : undefined;

  const upload = (field: string, category: string, kind: string) =>
    persistDataUrlField({ record: next, field, token, clinicId, patientId, category, kind });

  switch (collection) {
    case 'clinicalImages':
      await upload('url', 'clinical-image', 'radiografia');
      if (isDataUrl(next.stlDataBase64)) {
        const stl = next.stlDataBase64;
        const uploaded = await uploadAsset(token, clinicId, {
          dataUrl: `data:model/stl;base64,${String(stl).replace(/^data:[^,]+,/, '')}`,
          contentType: 'model/stl',
          fileName: nameFor('modelo', 'data:model/stl;base64,'),
          patientId,
          category: 'stl'
        });
        next.stlFileUrl = uploaded.url;
        delete next.stlDataBase64;
      }
      break;
    case 'patients':
      await upload('photoUrl', 'patient-photo', 'paciente');
      break;
    case 'prescriptions':
      await upload('signatureDataUrl', 'prescription-signature', 'firma-recipe');
      break;
    case 'consents':
      await upload('patientSignature', 'consent-signature', 'firma-paciente');
      await upload('doctorSignature', 'consent-signature', 'firma-doctor');
      break;
    case 'intakeSubmissions':
      await upload('signatureDataUrl', 'intake-signature', 'firma-ingreso');
      break;
    case 'expenses':
      await upload('receiverSignatureDataUrl', 'expense-signature', 'firma-gasto');
      await upload('receiptUrl', 'expense-receipt', 'comprobante');
      break;
    case 'clinicConfig':
      await upload('logoUrl', 'clinic-logo', 'logo');
      break;
    default:
      break;
  }

  return next;
}

/**
 * Materializa una referencia de archivo como data URL, justo en el momento en
 * que un documento (PDF, impresión) necesita incrustar la firma.
 *
 * No se hace al cargar el expediente: descargar todas las firmas para dejarlas
 * en memoria reintroduciría el base64 en el navegador y provocaría una subida
 * duplicada al volver a guardar el registro.
 */
export async function resolveAssetDataUrl(
  value: unknown
): Promise<string | undefined> {
  if (isDataUrl(value)) return value;
  if (!isStoredAssetUrl(value)) return undefined;
  try {
    return await fetchAssetAsDataUrl(value);
  } catch {
    return undefined;
  }
}

/** Resuelve varios campos de firma de un registro para imprimirlo. */
export async function resolveRecordSignatureFields<T extends Record<string, unknown>>(
  record: T,
  fields: string[]
): Promise<T> {
  const next: Record<string, unknown> = { ...record };
  await Promise.all(
    fields.map(async (field) => {
      const resolved = await resolveAssetDataUrl(next[field]);
      if (resolved) next[field] = resolved;
    })
  );
  return next as T;
}
