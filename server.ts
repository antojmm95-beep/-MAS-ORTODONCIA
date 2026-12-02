import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import type { AppUserPublic, UserAccountRole } from './src/types/dental.ts';
import {
  authenticateUserRecord,
  bootstrapInitialAdminRecord,
  changeOwnPasswordRecord,
  createManagedUserRecord,
  createSignedSessionToken,
  deleteManagedUserRecord,
  isAuthInitialized,
  isTokenOlderThanPasswordChange,
  sanitizePublicUser,
  updateManagedUserRecord,
  verifySignedSessionToken
} from './src/utils/authServer.ts';
import { serverConfig } from './src/server/config.ts';
import { checkDatabase, initDatabase } from './src/server/db.ts';
import { initStorage, storageKind } from './src/server/storage.ts';
import {
  isTokenRevoked,
  pruneRevokedTokens,
  readUsers,
  revokeToken,
  writeUsers
} from './src/server/userStore.ts';
import { createWorkspaceRouter } from './src/server/workspace.ts';
import { createFileRouter } from './src/server/files.ts';
import { createIntakeRouter } from './src/server/publicIntake.ts';
import { queryAuditLog, type AuditQuery } from './src/server/repository.ts';
import {
  checkLoginAllowed,
  recordLoginFailure,
  recordLoginSuccess,
  pruneLoginAttempts
} from './src/server/loginThrottle.ts';
import { query } from './src/server/db.ts';

interface AuthenticatedRequest extends Request {
  authUser?: AppUserPublic;
  authTokenJti?: string;
  authTokenExp?: number;
  /** Clínica del usuario autenticado: perímetro de todos sus datos. */
  authClinicId?: string;
}

const PORT = serverConfig.port;
const SESSION_SECRET = serverConfig.sessionSecret;
const ENV_ADMIN_PASSCODE = serverConfig.adminPasscode;

let storeMutex: Promise<unknown> = Promise.resolve();
function withStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const next = storeMutex.then(task, task);
  storeMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sesión no iniciada. Por favor ingrese usuario y clave.' });
      return;
    }

    const payload = verifySignedSessionToken(token, SESSION_SECRET);
    if (!payload || (await isTokenRevoked(payload.jti))) {
      res.status(401).json({ error: 'La sesión expiró o fue cerrada. Inicie sesión nuevamente.' });
      return;
    }

    if (payload.userId === 'env-admin' && ENV_ADMIN_PASSCODE.trim().length > 0) {
      req.authUser = {
        id: 'env-admin',
        username: 'administradora',
        fullName: 'Administradora Principal',
        role: 'administradora',
        clinicId: serverConfig.defaultClinicId,
        active: true,
        createdAt: new Date(payload.iat).toISOString(),
        updatedAt: new Date(payload.iat).toISOString()
      };
      req.authClinicId = serverConfig.defaultClinicId;
      req.authTokenJti = payload.jti;
      req.authTokenExp = payload.exp;
      next();
      return;
    }

    const records = await readUsers();
    const matched = records.find((u) => u.id === payload.userId && u.active);
    if (!matched) {
      res.status(401).json({ error: 'Usuario desactivado o inexistente.' });
      return;
    }

    // Una clave nueva invalida los tokens emitidos antes del cambio: así se
    // cierran las demás sesiones sin mantener una lista de sesiones vivas.
    if (isTokenOlderThanPasswordChange(payload.iat, matched.passwordChangedAt)) {
      res.status(401).json({
        error: 'Su clave cambió en otro dispositivo. Inicie sesión con la clave nueva.'
      });
      return;
    }

    req.authUser = sanitizePublicUser(matched);
    // La clínica sale de la sesión, nunca de un header manipulable por el cliente.
    req.authClinicId = matched.clinicId || serverConfig.defaultClinicId;
    req.authTokenJti = payload.jti;
    req.authTokenExp = payload.exp;
    next();
  } catch {
    res.status(401).json({ error: 'No autorizado.' });
  }
}

/**
 * Clínica efectiva de la petición: la de la sesión autenticada.
 * Se define fuera de `startServer` para pasarla a los routers.
 */
function clinicIdOf(req: Request): string {
  const scoped = (req as AuthenticatedRequest).authClinicId;
  return scoped || serverConfig.defaultClinicId;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'administradora') {
    res.status(403).json({
      error: 'Solo la Administradora puede crear o modificar usuarios del sistema.'
    });
    return;
  }
  next();
}

/**
 * Comprueba si el intento puede proceder. El límite real vive en
 * `loginThrottle.ts` y cuenta **solo los fallos**, con dos ámbitos (cuenta e IP).
 * Si está bloqueado responde 429 con `Retry-After`.
 */
async function loginPreCheck(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'desconocida';
  const username = String((req.body || {}).username || '');
  const check = await checkLoginAllowed({ user: username, ip });
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSeconds));
    res.status(429).json({
      error: `Demasiados intentos fallidos. Vuelva a intentarlo en ${Math.ceil(
        check.retryAfterSeconds / 60
      )} minuto(s).`
    });
    return;
  }
  next();
}

function loginKeysOf(req: Request): { user: string | null; ip: string } {
  return {
    user: String((req.body || {}).username || '') || null,
    ip: req.ip || req.socket.remoteAddress || 'desconocida'
  };
}

/** Deja constancia del intento fallido sin exponer si la cuenta existe. */
async function auditLoginFailure(req: Request): Promise<void> {
  try {
    const body = (req.body || {}) as { username?: string };
    await query(
      `INSERT INTO audit_log (clinic_id, user_id, action, entity, entity_id, detail)
       VALUES ($1, NULL, 'auth.login.failed', 'auth', $2, $3::jsonb)`,
      [
        serverConfig.defaultClinicId,
        String(body.username || '').slice(0, 120) || null,
        JSON.stringify({
          username: String(body.username || '').slice(0, 120),
          ip: req.ip || req.socket.remoteAddress || 'desconocida'
        })
      ]
    );
  } catch {
    // La auditoría nunca debe romper el flujo de autenticación.
  }
}

async function startServer() {
  await initDatabase();
  await initStorage();

  if (serverConfig.sessionSecretWasGenerated) {
    console.warn(
      '[auth] SESSION_SECRET no configurado: se generó uno temporal. ' +
        'En producción configure SESSION_SECRET en .env para que las sesiones sobrevivan reinicios.'
    );
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    if (serverConfig.isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Los archivos tienen su propio parser porque el cuerpo puede ser grande.
  app.use(
    '/api/files',
    createFileRouter({ requireAuth, resolveClinicId: clinicIdOf })
  );
  // Kiosco QR: la ruta pública solo inserta; la de tokens exige sesión.
  app.use('/api', createIntakeRouter({ requireAuth, resolveClinicId: clinicIdOf }));
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', async (_req, res) => {
    const database = await checkDatabase();
    res.json({
      ok: database.ok || !serverConfig.databaseEnabled,
      storage: storageKind(),
      database: {
        enabled: serverConfig.databaseEnabled,
        ...database
      },
      serverTime: new Date().toISOString()
    });
  });

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const records = await readUsers();
      const envPasscodeConfigured = ENV_ADMIN_PASSCODE.trim().length > 0;
      const initialized = isAuthInitialized(records, ENV_ADMIN_PASSCODE);
      res.json({ initialized, envPasscodeConfigured });
    } catch {
      res.status(500).json({ error: 'No se pudo consultar el estado de acceso.' });
    }
  });

  app.post('/api/auth/bootstrap', loginPreCheck, async (req, res) => {
    try {
      const { fullName, username, password } = req.body || {};
      const result = await withStoreLock(async () => {
        const records = await readUsers();
        const created = await bootstrapInitialAdminRecord(
          records,
          { fullName: String(fullName || ''), username: String(username || ''), password: String(password || '') },
          ENV_ADMIN_PASSCODE
        );
        await writeUsers(created.records);
        return sanitizePublicUser(created.user);
      });
      await recordLoginSuccess(loginKeysOf(req));
      const token = createSignedSessionToken(result, SESSION_SECRET);
      res.status(201).json({ token, user: result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo configurar la cuenta administradora.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/login', loginPreCheck, async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const cleanUser = String(username || '');
      const cleanPass = String(password || '');
      if (!cleanUser.trim() || !cleanPass) {
        res.status(400).json({ error: 'Ingrese usuario y clave.' });
        return;
      }

      const authenticated = await withStoreLock(async () => {
        const records = await readUsers();
        const authRes = await authenticateUserRecord(records, cleanUser, cleanPass, ENV_ADMIN_PASSCODE);
        if (!authRes) return null;
        if (authRes.records !== records) {
          await writeUsers(authRes.records);
        }
        return authRes.user;
      });

      if (!authenticated) {
        // Solo los fallos cuentan para el bloqueo, y cada uno queda auditado.
        await recordLoginFailure(loginKeysOf(req));
        await auditLoginFailure(req);
        res.status(401).json({ error: 'Usuario o clave incorrectos (o cuenta suspendida).' });
        return;
      }

      // Un acceso correcto limpia el estado de esa cuenta y de esa IP.
      await recordLoginSuccess(loginKeysOf(req));
      const token = createSignedSessionToken(authenticated, SESSION_SECRET);
      res.json({ token, user: authenticated });
    } catch {
      res.status(500).json({ error: 'Error al validar credenciales.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (req.authTokenJti) {
      await revokeToken(req.authTokenJti, req.authTokenExp || Date.now() + 12 * 60 * 60 * 1000);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  /**
   * Cambio de clave por el propio usuario.
   *
   * Nunca acepta `id` ni `role` del cuerpo: opera exclusivamente sobre el
   * usuario de la sesión, para que no sirva de puerta para editar a otros.
   * El token anterior deja de valer (ver `requireAuth`), así que se devuelve
   * uno nuevo para no cortar la sesión desde la que se hace el cambio.
   */
  app.put('/api/auth/password', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      const userId = req.authUser?.id;
      if (!userId) {
        res.status(401).json({ error: 'Sesión no válida. Inicie sesión nuevamente.' });
        return;
      }

      const updatedUser = await withStoreLock(async () => {
        const records = await readUsers();
        const result = await changeOwnPasswordRecord(records, userId, {
          currentPassword: String(currentPassword || ''),
          newPassword: String(newPassword || '')
        });
        await writeUsers(result.records);
        return sanitizePublicUser(result.user);
      });

      const token = createSignedSessionToken(updatedUser, SESSION_SECRET);

      void query(
        `INSERT INTO audit_log (clinic_id, user_id, action, entity, entity_id, detail)
         VALUES ($1, $2, 'auth.password.changed', 'users', $2, $3::jsonb)`,
        [clinicIdOf(req), userId, JSON.stringify({ self: true })]
      ).catch(() => {});

      res.json({ token, user: updatedUser });
    } catch (err) {
      // 400 y no 401: la sesión es válida, lo que falla es la clave actual.
      const msg = err instanceof Error ? err.message : 'No se pudo cambiar la clave.';
      res.status(400).json({ error: msg });
    }
  });

  app.use('/api/workspace', createWorkspaceRouter({ requireAuth, resolveClinicId: clinicIdOf }));

  /**
   * Historial de cambios (quién creó, editó o cobró cada registro).
   * Solo la Administradora puede consultarlo: incluye importes y nombres.
   */
  app.get('/api/audit', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const asString = (value: unknown): string | undefined => {
        const raw = typeof value === 'string' ? value.trim() : '';
        return raw || undefined;
      };
      const filters: AuditQuery = {
        from: asString(req.query.from),
        to: asString(req.query.to),
        userId: asString(req.query.userId),
        entity: asString(req.query.entity),
        entityId: asString(req.query.entityId),
        action: asString(req.query.action),
        limit: Number(req.query.limit) || undefined,
        offset: Number(req.query.offset) || undefined
      };
      const result = await queryAuditLog(clinicIdOf(req), filters);
      res.json(result);
    } catch {
      res.status(500).json({ error: 'No se pudo cargar el historial de cambios.' });
    }
  });

  app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
    try {
      res.json({ users: (await readUsers()).map(sanitizePublicUser) });
    } catch {
      res.status(500).json({ error: 'No se pudo cargar la lista de usuarios.' });
    }
  });

  app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { username, fullName, password, role, doctorId, doctorName, active } = req.body || {};
      const createdUser = await withStoreLock(async () => {
        const records = await readUsers();
        const created = await createManagedUserRecord(records, {
          username: String(username || ''),
          fullName: String(fullName || ''),
          password: String(password || ''),
          role: role as UserAccountRole,
          doctorId: typeof doctorId === 'string' ? doctorId : undefined,
          doctorName: typeof doctorName === 'string' ? doctorName : undefined,
          active: typeof active === 'boolean' ? active : true
        });
        await writeUsers(created.records);
        return sanitizePublicUser(created.user);
      });
      res.status(201).json({ user: createdUser });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear el usuario.';
      res.status(400).json({ error: msg });
    }
  });

  app.put('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const targetId = String(req.params.id || '');
      const { username, fullName, password, role, doctorId, doctorName, active } = req.body || {};
      const updatedUser = await withStoreLock(async () => {
        const records = await readUsers();
        const updated = await updateManagedUserRecord(
          records,
          targetId,
          {
            username: typeof username === 'string' ? username : undefined,
            fullName: typeof fullName === 'string' ? fullName : undefined,
            password: typeof password === 'string' ? password : undefined,
            role: typeof role === 'string' ? (role as UserAccountRole) : undefined,
            doctorId: typeof doctorId === 'string' ? doctorId : undefined,
            doctorName: typeof doctorName === 'string' ? doctorName : undefined,
            active: typeof active === 'boolean' ? active : undefined
          },
          req.authUser?.id || ''
        );
        await writeUsers(updated.records);
        return sanitizePublicUser(updated.user);
      });
      res.json({ user: updatedUser });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el usuario.';
      res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const targetId = String(req.params.id || '');
      await withStoreLock(async () => {
        const records = await readUsers();
        const nextRecords = deleteManagedUserRecord(records, targetId, req.authUser?.id || '');
        await writeUsers(nextRecords);
      });
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el usuario.';
      res.status(400).json({ error: msg });
    }
  });

  // Limpieza periódica de tokens revocados vencidos y de intentos de acceso
  // ya expirados (la tabla no debe crecer con cada IP que prueba una vez).
  void pruneRevokedTokens().catch(() => {});
  void pruneLoginAttempts().catch(() => {});
  const pruneTimer = setInterval(() => {
    void pruneRevokedTokens().catch(() => {});
    void pruneLoginAttempts().catch(() => {});
  }, 60 * 60 * 1000);
  pruneTimer.unref?.();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Error no controlado:', error);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Error interno del servidor.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`+ Ortodoncia server listening on http://0.0.0.0:${PORT}`);
    console.log(
      `[mode] datos: ${serverConfig.databaseEnabled ? 'PostgreSQL' : 'almacén local de desarrollo'} · ` +
        `archivos: ${storageKind()}`
    );
  });
}

startServer().catch((error) => {
  console.error('[server] No se pudo iniciar:', error);
  process.exit(1);
});
