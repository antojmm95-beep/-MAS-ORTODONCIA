import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AppUserPublic } from '../types/dental.ts';
import { clinicIdFromHeader } from './config.ts';
import { refreshAssetUrls } from './fileUrls.ts';
import { subscribeWorkspaceEvents } from './events.ts';
import {
  getWorkspace,
  syncWorkspace,
  getFolioCounters,
  getWritePolicyContext,
  type SyncActor,
  type SyncRequest,
  type SyncResult
} from './repository.ts';
import { authorizeWrite, resolvePermissionMatrix, BOOTSTRAP_COLLECTIONS } from './permissions.ts';

export interface WorkspaceRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  /** Clínica del usuario autenticado (desde la sesión, no del cliente). */
  resolveClinicId: (req: Request) => string;
}

interface WorkspaceRequest extends Request {
  authUser?: AppUserPublic;
}

function readClinic(req: Request, deps: WorkspaceRouterDeps): string {
  const scoped = deps.resolveClinicId(req);
  return scoped || clinicIdFromHeader(req.headers['x-clinic-id']);
}

function actorOf(req: Request): SyncActor {
  const user = (req as WorkspaceRequest).authUser;
  if (!user) return { id: 'desconocido', role: 'system' };
  return { id: user.id, username: user.username, fullName: user.fullName, role: user.role };
}

/**
 * Descarta del payload las escrituras que el rol no puede hacer.
 *
 * Se rechaza por colección y no se falla la petición entera: el cliente ya
 * muestra los `skipped` por registro, así que los cambios autorizados de la
 * misma sincronización no se pierden.
 *
 * Excepción de arranque: las colecciones de catálogo (`BOOTSTRAP_COLLECTIONS`)
 * que el navegador trae sembradas de fábrica se permiten mientras el servidor no
 * tenga datos de esa colección. Evita que el primer usuario con rol limitado se
 * quede sin catálogos. En cuanto hay datos, vuelve a aplicar la política.
 *
 * Los datos de pacientes, clínicos y financieros NO tienen esta excepción: una
 * colección vacía no debe abrirse a cualquier rol (basta con que alguien borre
 * todo para reabrir el hueco).
 */
async function applyWritePolicy(
  clinicId: string,
  role: AppUserPublic['role'],
  payload: SyncRequest
): Promise<{ payload: SyncRequest; denied: SyncResult['skipped'] }> {
  if (role === 'administradora') return { payload, denied: [] };

  const { rolePermissions, populatedCollections } = await getWritePolicyContext(clinicId);
  const matrix = resolvePermissionMatrix(rolePermissions);
  const denied: SyncResult['skipped'] = [];

  const isBootstrapFor = (collection: string): boolean =>
    BOOTSTRAP_COLLECTIONS.has(collection) && !populatedCollections.has(collection);

  const changes: SyncRequest['changes'] = [];
  for (const change of payload.changes || []) {
    const verdict = authorizeWrite({ role, matrix, collection: change.collection });
    if (verdict.allowed || isBootstrapFor(change.collection)) {
      changes.push(change);
      continue;
    }
    const ids = [
      ...(change.upserts || []).map((record) =>
        typeof record?.id === 'string' ? record.id : ''
      ),
      ...(change.deletedIds || [])
    ].filter(Boolean);
    for (const id of ids.length > 0 ? ids : ['']) {
      denied.push({
        collection: change.collection,
        id,
        reason: `Permiso insuficiente: requiere ${verdict.permission || 'configurar_clinica'}.`
      });
    }
  }

  const singletons: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload.singletons || {})) {
    const verdict = authorizeWrite({ role, matrix, collection: key });
    // Los singletons nunca son siembra: `rolePermissions` y `clinicConfig`
    // deben exigir permiso desde el primer momento.
    if (verdict.allowed) singletons[key] = value;
    else {
      denied.push({
        collection: key,
        id: key,
        reason: `Permiso insuficiente: requiere ${verdict.permission || 'configurar_clinica'}.`
      });
    }
  }

  // Los contadores de folio los empuja el cliente al crear documentos; no se
  // bloquean aquí porque la colección que los produce ya pasó la política.
  return {
    payload: { changes, singletons, folioCounters: payload.folioCounters },
    denied
  };
}

export function createWorkspaceRouter(deps: WorkspaceRouterDeps): Router {
  const router = Router();

  router.get('/', deps.requireAuth, async (req, res) => {
    try {
      const snapshot = await getWorkspace(readClinic(req, deps));
      const collections: Record<string, unknown> = {};
      for (const [name, records] of Object.entries(snapshot.collections)) {
        collections[name] = refreshAssetUrls(records);
      }
      res.json({
        ...snapshot,
        collections,
        singletons: refreshAssetUrls(snapshot.singletons)
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cargar el espacio de trabajo.';
      res.status(500).json({ error: message });
    }
  });

  router.post('/sync', deps.requireAuth, async (req, res) => {
    try {
      const body = (req.body || {}) as SyncRequest;
      if (body.changes && !Array.isArray(body.changes)) {
        res.status(400).json({ error: 'El campo "changes" debe ser un arreglo.' });
        return;
      }
      const clinicId = readClinic(req, deps);
      const actor = actorOf(req);
      const { payload, denied } = await applyWritePolicy(clinicId, actor.role as AppUserPublic['role'], body);

      const requestedChanges = (body.changes || []).length;
      const requestedSingletons = Object.keys(body.singletons || {}).length;
      const allowedSomething =
        (payload.changes || []).length > 0 || Object.keys(payload.singletons || {}).length > 0;

      if (denied.length > 0 && !allowedSomething && requestedChanges + requestedSingletons > 0) {
        res.status(403).json({
          error: denied[0].reason,
          skipped: denied
        });
        return;
      }

      const result = await syncWorkspace(clinicId, payload, actor);
      res.json({ ...result, skipped: [...result.skipped, ...denied] });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo sincronizar.';
      res.status(400).json({ error: message });
    }
  });

  router.get('/folios', deps.requireAuth, async (req, res) => {
    try {
      res.json({ counters: await getFolioCounters(readClinic(req, deps)) });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudieron leer los folios.';
      res.status(500).json({ error: message });
    }
  });

  /**
   * Server-Sent Events: avisa a los demás navegadores de la clínica qué
   * colecciones cambiaron. El cliente re-sincroniza solo esas colecciones.
   */
  router.get('/events', deps.requireAuth, (req, res) => {
    const clinicId = readClinic(req, deps);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 5000\n\n');

    const unsubscribe = subscribeWorkspaceEvents(clinicId, (event) => {
      res.write(`event: workspace\n`);
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    }, 25_000);
    heartbeat.unref?.();

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
  });

  return router;
}
