import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  authenticateUserRecord,
  bootstrapInitialAdminRecord,
  createManagedUserRecord,
  createSignedSessionToken,
  deleteManagedUserRecord,
  hashPasswordScrypt,
  isAuthInitialized,
  readUserStoreFile,
  resolveSafeUserStorePath,
  sanitizePublicUser,
  timingSafeEqualStrings,
  updateManagedUserRecord,
  verifyPasswordScrypt,
  verifySignedSessionToken,
  writeUserStoreFile
} from './authServer';
import {
  getUserRoleLabel,
  mapUserAccountRoleToAppRole,
  USER_ACCOUNT_ROLES
} from './authRoles';

test('authRoles helpers map all three user roles accurately', () => {
  assert.equal(USER_ACCOUNT_ROLES.length, 3);
  assert.equal(mapUserAccountRoleToAppRole('administradora'), 'admin');
  assert.equal(mapUserAccountRoleToAppRole('doctor'), 'doctor');
  assert.equal(mapUserAccountRoleToAppRole('secretaria'), 'recepcion');

  assert.equal(getUserRoleLabel('administradora'), 'Administradora');
  assert.equal(getUserRoleLabel('doctor'), 'Doctor(a)');
  assert.equal(getUserRoleLabel('secretaria'), 'Secretaria');
});

test('scrypt password hashing verifies matching password and rejects wrong password', async () => {
  const { salt, passwordHash } = await hashPasswordScrypt('ClaveSegura2026!');
  assert.ok(salt.length >= 32);
  assert.ok(passwordHash.length === 128);

  const valid = await verifyPasswordScrypt('ClaveSegura2026!', salt, passwordHash);
  const invalid = await verifyPasswordScrypt('ClaveIncorrecta', salt, passwordHash);
  assert.equal(valid, true);
  assert.equal(invalid, false);
});

test('timingSafeEqualStrings handles matching, mismatching, and different length strings', () => {
  assert.equal(timingSafeEqualStrings('secreto-123', 'secreto-123'), true);
  assert.equal(timingSafeEqualStrings('secreto-123', 'secreto-124'), false);
  assert.equal(timingSafeEqualStrings('secreto', 'secreto-largo'), false);
});

test('signed session token validates signature and expiration', () => {
  const secret = 'test-signing-secret-0123456789abcdef';
  const publicUser = {
    id: 'usr-1',
    username: 'dra.ana',
    fullName: 'Dra. Ana Pérez',
    role: 'doctor' as const,
    doctorId: 'doc-1',
    doctorName: 'Dra. Ana Pérez',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };

  const now = 1_700_000_000_000;
  const token = createSignedSessionToken(publicUser, secret, 60_000, now);
  const verified = verifySignedSessionToken(token, secret, now + 10_000);
  assert.ok(verified);
  assert.equal(verified.userId, 'usr-1');
  assert.equal(verified.role, 'doctor');

  // Expired token rejected
  assert.equal(verifySignedSessionToken(token, secret, now + 60_001), null);

  // Tampered signature rejected
  const [payloadPart] = token.split('.');
  assert.equal(verifySignedSessionToken(`${payloadPart}.tamperedSig`, secret, now + 1000), null);

  // Wrong secret rejected
  assert.equal(verifySignedSessionToken(token, 'other-secret', now + 1000), null);
});

test('bootstrapInitialAdminRecord creates initial Administradora and blocks duplicates', async () => {
  assert.equal(isAuthInitialized([], ''), false);
  assert.equal(isAuthInitialized([], 'env-passcode'), true);

  const first = await bootstrapInitialAdminRecord(
    [],
    { fullName: 'Dra. María Fernanda', username: 'admin.clinica', password: 'TribuFavorita2026!' },
    ''
  );
  assert.equal(first.records.length, 1);
  assert.equal(first.user.role, 'administradora');
  assert.equal(isAuthInitialized(first.records, ''), true);

  // Second bootstrap blocked
  await assert.rejects(
    () =>
      bootstrapInitialAdminRecord(
        first.records,
        { fullName: 'Otra Admin', username: 'admin2', password: 'TribuFavorita2026!' },
        ''
      ),
    /configuración inicial ya fue completada/i
  );

  // Bootstrap blocked when ADMIN_PASSCODE env var is configured
  await assert.rejects(
    () =>
      bootstrapInitialAdminRecord(
        [],
        { fullName: 'Otra Admin', username: 'admin2', password: 'TribuFavorita2026!' },
        'passcode-from-env'
      ),
    /configuración inicial ya fue completada/i
  );
});

test('authenticateUserRecord verifies credentials, active status, and env passcode', async () => {
  const { records } = await bootstrapInitialAdminRecord(
    [],
    { fullName: 'Admin Principal', username: 'Admin', password: 'TribuFavorita2026!' },
    ''
  );

  // Case-insensitive username lookup
  const ok = await authenticateUserRecord(records, 'admin', 'TribuFavorita2026!', '');
  assert.ok(ok);
  assert.equal(ok.user.role, 'administradora');
  assert.equal('passwordHash' in ok.user, false);

  const wrongPass = await authenticateUserRecord(records, 'admin', 'wrong', '');
  assert.equal(wrongPass, null);

  // Env passcode login returns virtual or matching admin
  const envLogin = await authenticateUserRecord([], 'administradora', 'SuperPasscode!', 'SuperPasscode!');
  assert.ok(envLogin);
  assert.equal(envLogin.user.id, 'env-admin');
  assert.equal(envLogin.user.role, 'administradora');
});

test('create, update, suspend, and delete managed users for Doctor, Secretaria, and Administradora', async () => {
  const boot = await bootstrapInitialAdminRecord(
    [],
    { fullName: 'Admin Clínica', username: 'admin', password: 'TribuFavorita2026Xy' },
    ''
  );
  let records = boot.records;
  const adminId = boot.user.id;

  // Create Doctor account
  const docRes = await createManagedUserRecord(records, {
    username: 'dr.carlos',
    fullName: 'Dr. Carlos Méndez',
    password: 'TribuFavorita2026!D',
    role: 'doctor',
    doctorId: 'doc-101',
    doctorName: 'Dr. Carlos Méndez'
  });
  records = docRes.records;
  assert.equal(docRes.user.role, 'doctor');
  assert.equal(docRes.user.doctorId, 'doc-101');

  // Create Secretaria account
  const secRes = await createManagedUserRecord(records, {
    username: 'sec.laura',
    fullName: 'Laura Gómez',
    password: 'TribuFavorita2026!S',
    role: 'secretaria'
  });
  records = secRes.records;
  assert.equal(secRes.user.role, 'secretaria');
  assert.equal(secRes.user.doctorId, undefined);

  // Reject duplicate username (case-insensitive)
  await assert.rejects(
    () =>
      createManagedUserRecord(records, {
        username: 'DR.CARLOS',
        fullName: 'Otro',
        password: 'TribuFavorita2026!',
        role: 'doctor'
      }),
    /ya está registrado/i
  );

  // Suspend secretaria -> login fails
  const suspended = await updateManagedUserRecord(
    records,
    secRes.user.id,
    { active: false },
    adminId
  );
  records = suspended.records;
  assert.equal(await authenticateUserRecord(records, 'sec.laura', 'TribuFavorita2026!S', ''), null);

  // Update doctor password -> new password works, old fails
  const updatedDoc = await updateManagedUserRecord(
    records,
    docRes.user.id,
    { password: 'NuevaClaveDoc456' },
    adminId
  );
  records = updatedDoc.records;
  assert.equal(await authenticateUserRecord(records, 'dr.carlos', 'TribuFavorita2026!D', ''), null);
  assert.ok(await authenticateUserRecord(records, 'dr.carlos', 'NuevaClaveDoc456', ''));

  // Protect last active administradora from self-delete or demotion
  assert.throws(
    () => deleteManagedUserRecord(records, adminId, adminId),
    /No puedes eliminar/i
  );
  await assert.rejects(
    () => updateManagedUserRecord(records, adminId, { role: 'secretaria' }, 'other-admin'),
    /al menos una Administradora activa/i
  );

  // Delete doctor & secretaria cleanly
  records = deleteManagedUserRecord(records, docRes.user.id, adminId);
  records = deleteManagedUserRecord(records, secRes.user.id, adminId);
  assert.equal(records.length, 1);
  assert.equal(sanitizePublicUser(records[0]).username, 'admin');
});

test('resolveSafeUserStorePath and file persistence store and read back safely', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ortodoncia-auth-test-'));
  try {
    const { dataDir, filePath } = resolveSafeUserStorePath(tempRoot);
    assert.ok(filePath.startsWith(dataDir + path.sep));

    const boot = await bootstrapInitialAdminRecord(
      [],
      { fullName: 'Admin Test', username: 'admintest', password: 'TribuFavorita2026!' },
      ''
    );
    await writeUserStoreFile(dataDir, filePath, boot.records);
    const loaded = await readUserStoreFile(filePath);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].username, 'admintest');
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
