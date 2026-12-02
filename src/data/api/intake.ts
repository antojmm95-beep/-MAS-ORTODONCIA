import type { IntakeFormTemplate } from '../../types/dental';

export interface IntakeTokenResponse {
  token: string;
  url: string;
  expiresAt: string;
}

export interface PublicIntakeContext {
  templateId: string;
  patientId: string | null;
  expiresAt: string;
  template: IntakeFormTemplate | null;
  branding: {
    clinicName: string;
    logoUrl: string;
    phone: string;
    waCountryCode: string;
  } | null;
}

/**
 * Contexto público de un enlace de ficha (kiosco sin sesión).
 * Devuelve la plantilla y la marca; nunca datos de pacientes.
 */
export async function fetchPublicIntakeContext(
  intakeToken: string
): Promise<PublicIntakeContext> {
  const response = await fetch(`/api/public/intake/${encodeURIComponent(intakeToken)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || 'Enlace de ficha no válido o expirado.');
  }
  return data as PublicIntakeContext;
}

/** Crea (con sesión) un token de un solo enlace para el kiosco QR. */
export async function createIntakeToken(
  token: string,
  clinicId: string,
  input: { templateId: string; patientId?: string }
): Promise<IntakeTokenResponse> {
  const response = await fetch('/api/tokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Clinic-Id': clinicId
    },
    body: JSON.stringify(input)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || 'No se pudo generar el enlace de la ficha.');
  }
  return data as IntakeTokenResponse;
}

export interface PublicIntakePayload {
  templateId: string;
  templateName: string;
  name: string;
  cedula: string;
  phone: string;
  email: string;
  birthDate?: string;
  allergies?: string;
  systemicConditions?: string;
  answers: Record<string, string | boolean>;
  signatureDataUrl?: string;
}

/**
 * Envía una ficha desde el kiosco SIN sesión.
 *
 * El único perímetro es el token del enlace: este endpoint no lee datos
 * clínicos, solo inserta una ficha pendiente de revisión.
 */
export async function submitPublicIntake(
  intakeToken: string,
  payload: PublicIntakePayload
): Promise<{ ok: boolean; id: string }> {
  const response = await fetch(`/api/public/intake/${encodeURIComponent(intakeToken)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || 'No se pudo enviar la ficha.');
  }
  return data as { ok: boolean; id: string };
}
