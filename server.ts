import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import type { AppUserPublic, UserAccountRole } from './src/types/dental.ts';
import {
  authenticateUserRecord,
  bootstrapInitialAdminRecord,
  createManagedUserRecord,
  createSignedSessionToken,
  deleteManagedUserRecord,
  isAuthInitialized,
  readUserStoreFile,
  resolveSafeUserStorePath,
  sanitizePublicUser,
  updateManagedUserRecord,
  verifySignedSessionToken,
  writeUserStoreFile
} from './src/utils/authServer.ts';

interface AuthenticatedRequest extends Request {
  authUser?: AppUserPublic;
  authTokenJti?: string;
}

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '';
const { dataDir, filePath: usersFilePath } = resolveSafeUserStorePath(process.cwd());
const revokedTokenJtis = new Set<string>();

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
    if (!payload || revokedTokenJtis.has(payload.jti)) {
      res.status(401).json({ error: 'La sesión expiró o fue cerrada. Inicie sesión nuevamente.' });
      return;
    }

    if (payload.userId === 'env-admin' && ENV_ADMIN_PASSCODE.trim().length > 0) {
      req.authUser = {
        id: 'env-admin',
        username: 'administradora',
        fullName: 'Administradora Principal',
        role: 'administradora',
        active: true,
        createdAt: new Date(payload.iat).toISOString(),
        updatedAt: new Date(payload.iat).toISOString()
      };
      req.authTokenJti = payload.jti;
      next();
      return;
    }

    const records = await readUserStoreFile(usersFilePath);
    const matched = records.find((u) => u.id === payload.userId && u.active);
    if (!matched) {
      res.status(401).json({ error: 'Usuario desactivado o inexistente.' });
      return;
    }

    req.authUser = sanitizePublicUser(matched);
    req.authTokenJti = payload.jti;
    next();
  } catch {
    res.status(401).json({ error: 'No autorizado.' });
  }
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const records = await readUserStoreFile(usersFilePath);
      const envPasscodeConfigured = ENV_ADMIN_PASSCODE.trim().length > 0;
      const initialized = isAuthInitialized(records, ENV_ADMIN_PASSCODE);
      res.json({ initialized, envPasscodeConfigured });
    } catch {
      res.status(500).json({ error: 'No se pudo consultar el estado de acceso.' });
    }
  });

  app.post('/api/auth/bootstrap', async (req, res) => {
    try {
      const { fullName, username, password } = req.body || {};
      const result = await withStoreLock(async () => {
        const records = await readUserStoreFile(usersFilePath);
        const created = await bootstrapInitialAdminRecord(
          records,
          { fullName: String(fullName || ''), username: String(username || ''), password: String(password || '') },
          ENV_ADMIN_PASSCODE
        );
        await writeUserStoreFile(dataDir, usersFilePath, created.records);
        return sanitizePublicUser(created.user);
      });
      const token = createSignedSessionToken(result, SESSION_SECRET);
      res.status(201).json({ token, user: result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo configurar la cuenta administradora.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const cleanUser = String(username || '');
      const cleanPass = String(password || '');
      if (!cleanUser.trim() || !cleanPass) {
        res.status(400).json({ error: 'Ingrese usuario y clave.' });
        return;
      }

      const authenticated = await withStoreLock(async () => {
        const records = await readUserStoreFile(usersFilePath);
        const authRes = await authenticateUserRecord(records, cleanUser, cleanPass, ENV_ADMIN_PASSCODE);
        if (!authRes) return null;
        if (authRes.records !== records) {
          await writeUserStoreFile(dataDir, usersFilePath, authRes.records);
        }
        return authRes.user;
      });

      if (!authenticated) {
        res.status(401).json({ error: 'Usuario o clave incorrectos (o cuenta suspendida).' });
        return;
      }

      const token = createSignedSessionToken(authenticated, SESSION_SECRET);
      res.json({ token, user: authenticated });
    } catch {
      res.status(500).json({ error: 'Error al validar credenciales.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authTokenJti) {
      revokedTokenJtis.add(req.authTokenJti);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const records = await readUserStoreFile(usersFilePath);
      res.json({ users: records.map(sanitizePublicUser) });
    } catch {
      res.status(500).json({ error: 'No se pudo cargar la lista de usuarios.' });
    }
  });

  app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { username, fullName, password, role, doctorId, doctorName, active } = req.body || {};
      const createdUser = await withStoreLock(async () => {
        const records = await readUserStoreFile(usersFilePath);
        const created = await createManagedUserRecord(records, {
          username: String(username || ''),
          fullName: String(fullName || ''),
          password: String(password || ''),
          role: role as UserAccountRole,
          doctorId: typeof doctorId === 'string' ? doctorId : undefined,
          doctorName: typeof doctorName === 'string' ? doctorName : undefined,
          active: typeof active === 'boolean' ? active : true
        });
        await writeUserStoreFile(dataDir, usersFilePath, created.records);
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
        const records = await readUserStoreFile(usersFilePath);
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
        await writeUserStoreFile(dataDir, usersFilePath, updated.records);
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
        const records = await readUserStoreFile(usersFilePath);
        const nextRecords = deleteManagedUserRecord(records, targetId, req.authUser?.id || '');
        await writeUserStoreFile(dataDir, usersFilePath, nextRecords);
      });
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el usuario.';
      res.status(400).json({ error: msg });
    }
  });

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`+ Ortodoncia server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
