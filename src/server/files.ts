import crypto from 'node:crypto';
import express, { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { clinicIdFromHeader, serverConfig } from './config.ts';
import { buildSignedFileUrl, verifyFileSignature } from './fileUrls.ts';
import { getFileObject, saveFileObject, softDeleteFileObject } from './repository.ts';
import { deleteObject, getObject, putObject, storageKind } from './storage.ts';
import type { AppUserPublic } from '../types/dental.ts';

interface AuthenticatedRequest extends Request {
  authUser?: AppUserPublic;
}

export interface FileRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  /** Clínica del usuario autenticado; las URLs firmadas usan la del enlace. */
  resolveClinicId: (req: Request) => string;
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'application/pdf': 'pdf',
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'model/stl': 'stl',
  'application/octet-stream': 'bin',
  'application/dicom': 'dcm'
};

function sanitizeFileName(raw: unknown): string {
  let name = typeof raw === 'string' ? raw.trim() : '';
  if (name.includes('%')) {
    try {
      name = decodeURIComponent(name);
    } catch {
      // Encabezado con escape inválido: se usa tal cual.
    }
  }
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'archivo';
}

function extensionFor(contentType: string, fileName: string): string {
  const known = MIME_EXTENSIONS[contentType.toLowerCase()];
  if (known) return known;
  const fromName = fileName.split('.').pop();
  if (fromName && /^[a-zA-Z0-9]{1,8}$/.test(fromName)) return fromName.toLowerCase();
  return 'bin';
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; contentType: string } {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!match) throw new Error('Formato de archivo inválido. Se esperaba un data URL.');
  const contentType = (match[1] || 'application/octet-stream').toLowerCase();
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || '';
  return {
    buffer: isBase64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8'),
    contentType
  };
}

function isAllowedContentType(contentType: string): boolean {
  const clean = contentType.toLowerCase().split(';')[0].trim();
  if (clean === 'image/svg+xml' || clean === 'text/html' || clean.startsWith('text/')) return false;
  return (
    clean.startsWith('image/') ||
    clean.startsWith('audio/') ||
    clean.startsWith('video/') ||
    clean === 'application/pdf' ||
    clean === 'application/octet-stream' ||
    clean === 'application/dicom' ||
    clean === 'model/stl'
  );
}

export function createFileRouter(deps: FileRouterDeps): Router {
  const router = Router();
  const jsonParser = express.json({ limit: `${Math.ceil(serverConfig.maxUploadBytes / (1024 * 1024)) + 5}mb` });
  // Cuerpo binario directo: evita el +33 % de base64 y permite llegar al máximo
  // real de subida (antes el límite JSON dejaba fuera los archivos grandes).
  const rawParser = express.raw({ type: () => true, limit: serverConfig.maxUploadBytes });

  const bodyParser = (req: Request, res: Response, next: NextFunction) => {
    if (req.is('application/json')) return jsonParser(req, res, next);
    return rawParser(req, res, next);
  };

  router.post('/', deps.requireAuth, bodyParser, async (req: AuthenticatedRequest, res) => {
    try {
      let buffer: Buffer;
      let contentType: string;
      let fileNameInput: unknown;
      let patientIdInput: unknown;
      let categoryInput: unknown;

      if (Buffer.isBuffer(req.body)) {
        // Subida binaria: los metadatos llegan por query o headers.
        buffer = req.body;
        contentType =
          String(req.headers['x-file-content-type'] || req.headers['content-type'] || '')
            .toLowerCase()
            .split(';')[0]
            .trim() || 'application/octet-stream';
        fileNameInput = req.headers['x-file-name'] || req.query.fileName;
        patientIdInput = req.query.patientId;
        categoryInput = req.query.category;
      } else {
        const body = (req.body || {}) as {
          dataUrl?: string;
          base64?: string;
          contentType?: string;
          fileName?: string;
          patientId?: string;
          category?: string;
        };
        if (typeof body.dataUrl === 'string' && body.dataUrl.startsWith('data:')) {
          const decoded = decodeDataUrl(body.dataUrl);
          buffer = decoded.buffer;
          contentType = body.contentType || decoded.contentType;
        } else if (typeof body.base64 === 'string' && body.base64.trim()) {
          buffer = Buffer.from(body.base64, 'base64');
          contentType = body.contentType || 'application/octet-stream';
        } else {
          res.status(400).json({ error: 'Debe enviar un cuerpo binario, dataUrl o base64.' });
          return;
        }
        fileNameInput = body.fileName;
        patientIdInput = body.patientId;
        categoryInput = body.category;
      }

      contentType = String(contentType || '').toLowerCase().split(';')[0].trim();
      if (!isAllowedContentType(contentType)) {
        res.status(415).json({ error: `Tipo de archivo no permitido: ${contentType}` });
        return;
      }
      if (buffer.byteLength === 0) {
        res.status(400).json({ error: 'El archivo está vacío.' });
        return;
      }
      if (buffer.byteLength > serverConfig.maxUploadBytes) {
        res.status(413).json({
          error: `El archivo supera el máximo de ${Math.round(serverConfig.maxUploadBytes / 1024 / 1024)} MB.`
        });
        return;
      }

      const clinicId = deps.resolveClinicId(req) || clinicIdFromHeader(req.headers['x-clinic-id']);
      const fileId = `file-${crypto.randomUUID()}`;
      const fileName = sanitizeFileName(fileNameInput);
      const extension = extensionFor(contentType, fileName);
      const now = new Date();
      const key = serverConfig.storage.enabled
        ? `${clinicId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${fileId}.${extension}`
        : fileId;
      const checksum = crypto.createHash('sha256').update(buffer).digest('hex');

      await putObject({ key, body: buffer, contentType, metadata: { clinic: clinicId } });
      await saveFileObject({
        id: fileId,
        clinic_id: clinicId,
        patient_id: typeof patientIdInput === 'string' ? patientIdInput : null,
        category: typeof categoryInput === 'string' ? categoryInput : null,
        file_name: fileName,
        content_type: contentType,
        byte_size: buffer.byteLength,
        checksum,
        storage_key: key,
        storage_kind: storageKind(),
        created_by: req.authUser?.id || null
      });

      res.status(201).json({
        id: fileId,
        url: buildSignedFileUrl(fileId, clinicId),
        contentType,
        byteSize: buffer.byteLength,
        checksum,
        storage: storageKind()
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo guardar el archivo.';
      res.status(500).json({ error: message });
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const fileId = String(req.params.id || '').trim();
      const clinicId = String(req.query.clinic || '').trim();
      const expiresAt = Number(req.query.expires || 0);
      const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

      const signedAccess =
        Boolean(fileId && clinicId && Number.isFinite(expiresAt) && expiresAt > Date.now()) &&
        verifyFileSignature(fileId, clinicId, expiresAt, sig);

      if (!signedAccess) {
        // Sin firma válida se exige sesión activa y el archivo debe pertenecer a la clínica del usuario.
        return deps.requireAuth(req as AuthenticatedRequest, res, () => {
          handleAuthorizedDownload(req as AuthenticatedRequest, res, fileId).catch(next);
        });
      }

      await streamFile(res, clinicId, fileId, signedAccess);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', deps.requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const clinicId = deps.resolveClinicId(req) || clinicIdFromHeader(req.headers['x-clinic-id']);
      const fileId = String(req.params.id || '').trim();
      const meta = await getFileObject(clinicId, fileId);
      if (meta) await deleteObject(meta.storage_key);
      await softDeleteFileObject(clinicId, fileId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo eliminar el archivo.';
      res.status(500).json({ error: message });
    }
  });

  async function handleAuthorizedDownload(req: AuthenticatedRequest, res: Response, fileId: string) {
    const clinicId = deps.resolveClinicId(req) || clinicIdFromHeader(req.headers['x-clinic-id']);
    await streamFile(res, clinicId, fileId, false);
  }

  async function streamFile(res: Response, clinicId: string, fileId: string, _signed: boolean) {
    const meta = await getFileObject(clinicId, fileId);
    if (!meta) {
      // En desarrollo sin PostgreSQL el metadato no existe: el archivo se guarda
      // con su id como clave plana y el tipo se lee del sidecar local.
      if (serverConfig.databaseEnabled) {
        res.status(404).json({ error: 'Archivo no encontrado.' });
        return;
      }
      try {
        const local = await getObject({ key: fileId });
        res.setHeader('Content-Type', local.contentType);
        if (local.contentLength) res.setHeader('Content-Length', String(local.contentLength));
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        local.body.pipe(res);
        return;
      } catch {
        res.status(404).json({ error: 'Archivo no encontrado.' });
        return;
      }
    }

    const object = await getObject({
      key: meta.storage_key,
      contentType: meta.content_type,
      byteSize: Number(meta.byte_size) || undefined
    });
    res.setHeader('Content-Type', object.contentType);
    if (object.contentLength) res.setHeader('Content-Length', String(object.contentLength));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${sanitizeFileName(meta.file_name)}"`);
    object.body.pipe(res);
  }

  return router;
}
