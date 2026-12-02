import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changeOwnPasswordRecord,
  createSignedSessionToken,
  isTokenOlderThanPasswordChange,
  sanitizePublicUser,
  verifyPasswordScrypt,
  type StoredUserRecord
} from './authServer';

const OLD_PASSWORD = 'TribuFavorita2026!';
const NEW_PASSWORD = 'SenderoLuminoso2026#';

function baseRecord(): StoredUserRecord {
  return {
    id: 'usr-test-1',
    username: 'sec.prueba',
    normalizedUsername: 'sec.prueba',
    fullName: 'Secretaria de Prueba',
    role: 'secretaria',
    active: true,
    salt: 'salt-de-prueba',
    passwordHash: 'hash-de-prueba',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

async function recordWithPassword(password: string): Promise<StoredUserRecord> {
  // Se genera un hash real con la misma función que usa el servidor.
  const { hashPasswordScrypt } = await import('./authServer');
  const { salt, passwordHash } = await hashPasswordScrypt(password);
  return { ...baseRecord(), salt, passwordHash };
}

test('cambia la clave correctamente y deja la anterior inválida', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  const now = '2026-06-01T12:00:00.000Z';

  const result = await changeOwnPasswordRecord(
    [record],
    record.id,
    { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD },
    now
  );

  const updated = result.user;
  assert.equal(updated.passwordChangedAt, now);
  assert.equal(updated.updatedAt, now);
  assert.equal(
    await verifyPasswordScrypt(NEW_PASSWORD, updated.salt, updated.passwordHash),
    true
  );
  assert.equal(
    await verifyPasswordScrypt(OLD_PASSWORD, updated.salt, updated.passwordHash),
    false
  );
});

test('rechaza cuando la clave actual no coincide', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([record], record.id, {
        currentPassword: 'claveEquivocada2026!',
        newPassword: NEW_PASSWORD
      }),
    /La clave actual no es correcta/
  );
});

test('mensaje idéntico para usuario inexistente: no filtra si la cuenta existe', async () => {
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([], 'usr-no-existe', {
        currentPassword: OLD_PASSWORD,
        newPassword: NEW_PASSWORD
      }),
    /La clave actual no es correcta/
  );
});

test('rechaza una cuenta inactiva', async () => {
  const record = { ...(await recordWithPassword(OLD_PASSWORD)), active: false };
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([record], record.id, {
        currentPassword: OLD_PASSWORD,
        newPassword: NEW_PASSWORD
      }),
    /La clave actual no es correcta/
  );
});

test('rechaza repetir la misma clave', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([record], record.id, {
        currentPassword: OLD_PASSWORD,
        newPassword: OLD_PASSWORD
      }),
    /debe ser distinta de la actual/
  );
});

test('aplica la política de contraseñas a la clave nueva', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([record], record.id, {
        currentPassword: OLD_PASSWORD,
        newPassword: 'corta1!'
      }),
    /al menos 12 caracteres/
  );
});

test('no permite que la clave nueva contenga el usuario', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  await assert.rejects(
    () =>
      changeOwnPasswordRecord([record], record.id, {
        currentPassword: OLD_PASSWORD,
        newPassword: 'SecPrueba2026!Xy'
      }),
    /nombre de usuario/
  );
});

test('no altera rol, estado, usuario ni nombre', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  const result = await changeOwnPasswordRecord([record], record.id, {
    currentPassword: OLD_PASSWORD,
    newPassword: NEW_PASSWORD
  });
  const updated = result.user;
  assert.equal(updated.role, record.role);
  assert.equal(updated.active, record.active);
  assert.equal(updated.username, record.username);
  assert.equal(updated.fullName, record.fullName);
  assert.equal(updated.id, record.id);
});

test('no toca a los demás usuarios de la lista', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  const other = { ...(await recordWithPassword(OLD_PASSWORD)), id: 'usr-otro', username: 'otro' };
  const result = await changeOwnPasswordRecord([record, other], record.id, {
    currentPassword: OLD_PASSWORD,
    newPassword: NEW_PASSWORD
  });
  const untouched = result.records.find((u) => u.id === other.id);
  assert.equal(untouched?.passwordHash, other.passwordHash);
  assert.equal(untouched?.passwordChangedAt, undefined);
});

test('sanitizePublicUser no expone hash ni salt ni la marca de cambio', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  const result = await changeOwnPasswordRecord([record], record.id, {
    currentPassword: OLD_PASSWORD,
    newPassword: NEW_PASSWORD
  });
  const publicUser = sanitizePublicUser(result.user);
  assert.equal('passwordHash' in publicUser, false);
  assert.equal('salt' in publicUser, false);
  assert.equal('passwordChangedAt' in publicUser, false);
});

test('un token emitido en el mismo instante del cambio sigue siendo válido', async () => {
  const record = await recordWithPassword(OLD_PASSWORD);
  const now = '2026-06-01T12:00:00.000Z';
  const result = await changeOwnPasswordRecord(
    [record],
    record.id,
    { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD },
    now
  );
  const token = createSignedSessionToken(
    sanitizePublicUser(result.user),
    'secreto-de-prueba-0123456789abcdef',
    60_000,
    Date.parse(now)
  );
  const iat = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')).iat;
  assert.equal(isTokenOlderThanPasswordChange(iat, result.user.passwordChangedAt), false);
});
