export interface WorkspaceSnapshot {
  collections: Record<string, Array<Record<string, unknown>>>;
  singletons: Record<string, unknown>;
  folioCounters: Record<string, number>;
  revision: string;
  storage: 'postgres' | 'local-dev';
}

export interface SyncChange {
  collection: string;
  upserts?: Array<Record<string, unknown>>;
  deletedIds?: string[];
}

export interface SyncRequest {
  changes?: SyncChange[];
  singletons?: Record<string, unknown>;
  folioCounters?: Record<string, number>;
}

export interface SyncResult {
  ok: boolean;
  revision: string;
  accepted: number;
  deleted: number;
  skipped: Array<{ collection: string; id: string; reason: string }>;
  conflicts: Array<Record<string, unknown>>;
}

export interface UploadedAsset {
  id: string;
  url: string;
  contentType: string;
  byteSize: number;
  checksum: string;
  storage: string;
}

const FILE_URL_PREFIX = '/api/files/';

function authHeaders(token: string, clinicId: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Clinic-Id': clinicId,
    'Content-Type': 'application/json'
  };
}

/**
 * Error de API con el código HTTP adjunto.
 *
 * El llamador necesita distinguir un 401 (sesión cerrada o clave cambiada en
 * otro dispositivo) de un fallo de red: el primero debe sacar al usuario al
 * login, el segundo solo mostrar un aviso.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  token: string,
  clinicId: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...authHeaders(token, clinicId),
      ...(init?.headers || {})
    }
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  if (!response.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Error HTTP ${response.status}`,
      response.status
    );
  }
  return data as T;
}

export async function fetchWorkspace(token: string, clinicId: string): Promise<WorkspaceSnapshot> {
  return requestJson<WorkspaceSnapshot>('/api/workspace', token, clinicId);
}

export async function syncWorkspace(
  token: string,
  clinicId: string,
  payload: SyncRequest
): Promise<SyncResult> {
  return requestJson<SyncResult>('/api/workspace/sync', token, clinicId, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function uploadAsset(
  token: string,
  clinicId: string,
  input: {
    dataUrl?: string;
    base64?: string;
    contentType?: string;
    fileName?: string;
    patientId?: string;
    category?: string;
  }
): Promise<UploadedAsset> {
  // Camino rápido: enviar el binario crudo evita el +33 % de base64 y permite
  // archivos del tamaño máximo configurado.
  if (typeof input.dataUrl === 'string' && input.dataUrl.startsWith('data:')) {
    try {
      const blob = await (await fetch(input.dataUrl)).blob();
      const query = new URLSearchParams();
      if (input.patientId) query.set('patientId', input.patientId);
      if (input.category) query.set('category', input.category);
      const suffix = query.toString() ? `?${query.toString()}` : '';

      const response = await fetch(`/api/files${suffix}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Clinic-Id': clinicId,
          'Content-Type': blob.type || input.contentType || 'application/octet-stream',
          'X-File-Content-Type': input.contentType || blob.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(input.fileName || 'archivo')
        },
        body: blob
      });
      const text = await response.text();
      const data = text
        ? (JSON.parse(text) as UploadedAsset & { error?: string })
        : ({} as UploadedAsset & { error?: string });
      if (!response.ok) throw new Error(data.error || `Error HTTP ${response.status}`);
      return data;
    } catch {
      // Si el navegador no pudo decodificar el data URL, se cae al JSON de siempre.
    }
  }

  return requestJson<UploadedAsset>('/api/files', token, clinicId, {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function deleteAsset(token: string, clinicId: string, fileId: string): Promise<void> {
  await requestJson<{ ok: boolean }>(
    `/api/files/${encodeURIComponent(fileId)}`,
    token,
    clinicId,
    { method: 'DELETE' }
  );
}

export function isStoredAssetUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(FILE_URL_PREFIX);
}

/** Consulta el estado del backend (PostgreSQL/MinIO) sin autenticación. */
export async function fetchServerHealth(): Promise<{
  ok: boolean;
  storage: string;
  database: { enabled: boolean; ok: boolean; error?: string };
  serverTime: string;
} | null> {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) return null;
    return (await response.json()) as {
      ok: boolean;
      storage: string;
      database: { enabled: boolean; ok: boolean; error?: string };
      serverTime: string;
    };
  } catch {
    return null;
  }
}
