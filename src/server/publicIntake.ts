import crypto from 'node:crypto';
import express, { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { isDatabaseEnabled, query } from './db.ts';
import { clinicIdFromHeader, serverConfig } from './config.ts';
import { syncWorkspace, getIntakeTemplateForKiosk } from './repository.ts';
import { putObject, storageKind } from './storage.ts';

export interface IntakeRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  /** Clínica del usuario autenticado (creación de tokens). */
  resolveClinicId: (req: Request) => string;
}

interface AuthenticatedRequest extends Request {
  authUser?: { id: string; role: string; fullName?: string; username?: string };
}

interface IntakeTokenRow {
  token: string;
  clinic_id: string;
  template_id: string;
  patient_id: string | null;
  expires_at: string | Date;
}

/** Tokens creados en memoria cuando no hay PostgreSQL (solo desarrollo). */
const devTokens = new Map<string, IntakeTokenRow>();

const TOKEN_TTL_DAYS = 30;
const MAX_PAYLOAD_FIELDS = 60;

function nowPlusDays(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/**
 * Límite de envíos por token, en memoria. El kiosco es público: sin esto un
 * token filtrado podría usarse para llenar la base de fichas basura.
 */
const submissionsByToken = new Map<string, { count: number; windowStart: number }>();
const MAX_SUBMISSIONS_PER_TOKEN = 50;
const SUBMISSION_WINDOW_MS = 60 * 60 * 1000;

function submissionRateLimited(token: string): boolean {
  const now = Date.now();
  const entry = submissionsByToken.get(token);
  if (!entry || now - entry.windowStart > SUBMISSION_WINDOW_MS) {
    submissionsByToken.set(token, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_SUBMISSIONS_PER_TOKEN;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeText(value: unknown, maxLength = 400): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

/** Copia solo campos primitivos: nada de objetos anidados arbitrarios. */
function sanitizeAnswers(value: unknown): Record<string, string | boolean> {
  if (!isPlainObject(value)) return {};
  const result: Record<string, string | boolean> = {};
  for (const [rawKey, rawValue] of Object.entries(value).slice(0, MAX_PAYLOAD_FIELDS)) {
    const key = sanitizeText(rawKey, 60);
    if (!key) continue;
    if (typeof rawValue === 'boolean') result[key] = rawValue;
    else if (typeof rawValue === 'string') result[key] = sanitizeText(rawValue, 800);
    else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) result[key] = String(rawValue);
  }
  return result;
}

function decodeSignature(dataUrl: unknown): { buffer: Buffer; contentType: string } | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!match) return null;
  const contentType = (match[1] || 'image/png').toLowerCase();
  if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') return null;
  const payload = match[3] || '';
  const buffer = match[2] ? Buffer.from(payload, 'base64') : Buffer.from(payload, 'utf8');
  if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) return null;
  return { buffer, contentType };
}

export function createIntakeRouter(deps: IntakeRouterDeps): Router {
  const router = Router();

  // --- Crear un token (solo usuarios autenticados) ---------------------------
  router.post('/tokens', deps.requireAuth, express.json({ limit: '64kb' }), async (req, res) => {
    try {
      const body = (req.body || {}) as { templateId?: string; patientId?: string };
      const templateId = sanitizeText(body.templateId, 120);
      if (!templateId) {
        res.status(400).json({ error: 'Falta el identificador de la plantilla de ficha.' });
        return;
      }
      const clinicId = deps.resolveClinicId(req) || clinicIdFromHeader(req.headers['x-clinic-id']);
      const token = crypto.randomBytes(24).toString('base64url');
      const expiresAt = nowPlusDays(TOKEN_TTL_DAYS);
      const patientId = sanitizeText(body.patientId, 120) || null;
      // El creador sale de la sesión autenticada; el header `x-user-id` lo
      // controla el cliente y sería falsificable.
      const createdBy = (req as AuthenticatedRequest).authUser?.id || null;

      if (isDatabaseEnabled()) {
        await query(
          `INSERT INTO intake_tokens (token, clinic_id, template_id, patient_id, expires_at, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [token, clinicId, templateId, patientId, expiresAt, createdBy]
        );
        await query(
          `INSERT INTO audit_log (clinic_id, user_id, action, entity, entity_id, detail)
           VALUES ($1, $2, 'intake_token.create', 'intakeTokens', $3, $4::jsonb)`,
          [
            clinicId,
            createdBy,
            token,
            JSON.stringify({ templateId, patientId, expiresAt: expiresAt.toISOString() })
          ]
        );
      } else {
        devTokens.set(token, {
          token,
          clinic_id: clinicId,
          template_id: templateId,
          patient_id: patientId,
          expires_at: expiresAt.toISOString()
        });
      }

      res.status(201).json({
        token,
        url: `/api/public/intake/${token}`,
        expiresAt: expiresAt.toISOString()
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo crear el token.';
      res.status(500).json({ error: message });
    }
  });

  // --- Leer contexto público del token (nada clínico) -----------------------
  router.get('/public/intake/:token', async (req, res) => {
    try {
      const token = sanitizeText(req.params.token, 200);
      const row = await findToken(token);
      if (!row) {
        res.status(404).json({ error: 'Enlace de ficha no válido o expirado.' });
        return;
      }
      // Solo se expone lo imprescindible para renderizar el formulario: la
      // definición de la plantilla y la marca de la clínica. Nunca datos de pacientes.
      const { template, branding } = await getIntakeTemplateForKiosk(row.clinic_id, row.template_id);
      res.json({
        templateId: row.template_id,
        patientId: row.patient_id,
        expiresAt: new Date(row.expires_at).toISOString(),
        template,
        branding
      });
    } catch {
      res.status(500).json({ error: 'No se pudo validar el enlace.' });
    }
  });

  // --- Enviar ficha (anónimo, solo inserta) ---------------------------------
  router.post(
    '/public/intake/:token',
    express.json({ limit: `${Math.ceil(serverConfig.maxUploadBytes / (1024 * 1024)) + 2}mb` }),
    async (req, res) => {
      try {
        const token = sanitizeText(req.params.token, 200);
        const row = await findToken(token);
        if (!row) {
          res.status(404).json({ error: 'Enlace de ficha no válido o expirado.' });
          return;
        }
        if (submissionRateLimited(token)) {
          res.status(429).json({ error: 'Demasiadas fichas enviadas con este enlace. Intente más tarde.' });
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const patientName = sanitizeText(body.name || body.patientName, 160);
        const cedula = sanitizeText(body.cedula, 40);
        if (!patientName || !cedula) {
          res.status(400).json({ error: 'Nombre y cédula son obligatorios.' });
          return;
        }

        let signatureRef: string | undefined;
        const signature = decodeSignature(body.signatureDataUrl);
        if (signature) {
          const fileId = `file-${crypto.randomUUID()}`;
          const key = serverConfig.storage.enabled
            ? `${row.clinic_id}/intake/${fileId}.png`
            : fileId;
          await putObject({ key, body: signature.buffer, contentType: signature.contentType });
          signatureRef = `/api/files/${encodeURIComponent(fileId)}?clinic=${encodeURIComponent(row.clinic_id)}`;
        }

        const submissionId = `sub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const record = {
          id: submissionId,
          templateId: row.template_id,
          templateName: sanitizeText(body.templateName, 160) || row.template_id,
          patientName,
          cedula,
          phone: sanitizeText(body.phone, 40),
          email: sanitizeText(body.email, 160),
          birthDate: sanitizeText(body.birthDate, 20),
          allergies: sanitizeText(body.allergies, 800),
          systemicConditions: sanitizeText(body.systemicConditions, 800),
          answers: sanitizeAnswers(body.answers),
          ...(signatureRef ? { signatureDataUrl: signatureRef } : {}),
          submittedAt: new Date().toLocaleString('es-VE', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          }),
          status: 'pendiente_revision',
          source: 'kiosco_publico'
        };

        // Se reutiliza el mismo camino de sincronización que la app: el evento
        // SSE llega a la recepción sin que este endpoint lea nada de la base.
        // El kiosco es escritura de sistema: no hay sesión y la política de
        // permisos no aplica (es el único camino anónimo legítimo).
        await syncWorkspace(
          row.clinic_id,
          { changes: [{ collection: 'intakeSubmissions', upserts: [record] }] },
          { id: 'kiosco-publico', fullName: 'Kiosco de auto-registro', role: 'system' }
        );

        res.status(201).json({ ok: true, id: submissionId, storage: storageKind() });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'No se pudo enviar la ficha.';
        res.status(500).json({ error: message });
      }
    }
  );

  async function findToken(token: string): Promise<IntakeTokenRow | null> {
    if (!token) return null;
    if (!isDatabaseEnabled()) {
      const row = devTokens.get(token);
      if (!row) return null;
      return new Date(row.expires_at).getTime() > Date.now() ? row : null;
    }
    const rows = await query<IntakeTokenRow>(
      `SELECT token, clinic_id, template_id, patient_id, expires_at
         FROM intake_tokens
        WHERE token = $1 AND expires_at > now()`,
      [token]
    );
    return rows[0] || null;
  }

  return router;
}
