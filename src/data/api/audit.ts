export interface AuditLogEntry {
  id: string;
  createdAt: string;
  userId: string | null;
  userName: string | null;
  role: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  detail: Record<string, unknown> | null;
}

export interface AuditLogFilters {
  from?: string;
  to?: string;
  userId?: string;
  entity?: string;
  entityId?: string;
  action?: string;
  limit?: number;
  offset?: number;
}

export interface AuditLogResponse {
  entries: AuditLogEntry[];
  total: number;
}

/** Historial de cambios de la clínica. Solo la Administradora tiene acceso. */
export async function fetchAuditLog(
  token: string,
  clinicId: string,
  filters: AuditLogFilters = {}
): Promise<AuditLogResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const response = await fetch(`/api/audit${suffix}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Clinic-Id': clinicId
    }
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(data.error || `Error HTTP ${response.status}`);
  }
  return data as AuditLogResponse;
}
