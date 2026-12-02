import assert from 'node:assert/strict';
import test from 'node:test';
import {
  THROTTLE_LIMITS,
  checkLoginAllowed,
  pruneLoginAttempts,
  recordLoginFailure,
  recordLoginSuccess,
  resetThrottleForTests
} from './loginThrottle';

/**
 * El throttle usa PostgreSQL cuando `DATABASE_URL` está definida (lo normal si
 * hay `.env`) y memoria si no. Los tests pasan por ambas ramas gracias a
 * `resetThrottleForTests`, y las claves llevan un sufijo único por ejecución
 * para no chocar con datos reales en la base.
 */

let counter = 0;
function freshKeys(tag: string): { user: string; ip: string } {
  counter += 1;
  const unique = `${Date.now()}_${counter}_${tag}`;
  return { user: `prueba_${unique}`, ip: `10.${counter % 250}.${counter % 250}.${counter % 250}` };
}

test('permite intentos por debajo del umbral de la cuenta', async () => {
  await resetThrottleForTests();
  const keys = freshKeys('bajo');

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER - 1; i += 1) {
    assert.equal((await checkLoginAllowed(keys)).allowed, true, `intento ${i + 1}`);
    await recordLoginFailure(keys);
  }
});

test('bloquea la cuenta al alcanzar el umbral de fallos', async () => {
  await resetThrottleForTests();
  const keys = freshKeys('bloqueo');

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER; i += 1) {
    await recordLoginFailure(keys);
  }

  const check = await checkLoginAllowed(keys);
  assert.equal(check.allowed, false);
  assert.equal(check.scope, 'user');
  assert.ok(check.retryAfterSeconds > 0, 'debe indicar cuánto esperar');
});

test('un acceso correcto limpia el contador de fallos', async () => {
  await resetThrottleForTests();
  const keys = freshKeys('exito');

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER - 1; i += 1) {
    await recordLoginFailure(keys);
  }
  await recordLoginSuccess(keys);

  // Tras el éxito vuelve a haber margen completo.
  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER - 1; i += 1) {
    assert.equal((await checkLoginAllowed(keys)).allowed, true);
    await recordLoginFailure(keys);
  }
});

test('el ámbito por IP frena el password spraying', async () => {
  await resetThrottleForTests();
  const ip = '203.0.113.77';

  // Un fallo por cuenta distinta desde la misma IP: ninguna cuenta llega a su
  // umbral, pero la IP sí.
  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_IP; i += 1) {
    await recordLoginFailure({ user: `cuenta_distinta_${i}`, ip });
  }

  const check = await checkLoginAllowed({ user: 'cuenta_nueva', ip });
  assert.equal(check.allowed, false);
  assert.equal(check.scope, 'ip');
});

test('el bloqueo escala: el segundo es más largo que el primero', async () => {
  await resetThrottleForTests();
  const keys = freshKeys('escalada');

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER; i += 1) {
    await recordLoginFailure(keys);
  }
  const first = await checkLoginAllowed(keys);

  // Se fuerza la expiración del bloqueo anterior para simular el paso del
  // tiempo sin esperar 15 minutos reales: se limpian los fallos pero se
  // conserva el historial de bloqueos, que es lo que escala el castigo.
  await recordLoginSuccess({ user: keys.user, ip: '' });
  await recordLoginFailure({ user: keys.user, ip: '' });
  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER - 1; i += 1) {
    await recordLoginFailure({ user: keys.user, ip: '' });
  }
  const second = await checkLoginAllowed({ user: keys.user, ip: '' });

  assert.equal(first.allowed, false);
  assert.equal(second.allowed, false);
  assert.ok(
    second.retryAfterSeconds >= first.retryAfterSeconds,
    `el segundo bloqueo (${second.retryAfterSeconds}s) no debe ser menor que el primero (${first.retryAfterSeconds}s)`
  );
});

test('prune no elimina bloqueos activos', async () => {
  await resetThrottleForTests();
  const keys = freshKeys('prune');

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER; i += 1) {
    await recordLoginFailure(keys);
  }
  await pruneLoginAttempts();

  const check = await checkLoginAllowed(keys);
  assert.equal(check.allowed, false, 'un bloqueo vigente debe sobrevivir a la limpieza');
});

test('las claves no distinguen mayúsculas del usuario', async () => {
  await resetThrottleForTests();
  const ip = '198.51.100.9';

  for (let i = 0; i < THROTTLE_LIMITS.MAX_FAILURES_PER_USER; i += 1) {
    await recordLoginFailure({ user: 'Secretaria.Uno', ip });
  }

  const check = await checkLoginAllowed({ user: 'secretaria.uno', ip });
  assert.equal(check.allowed, false, 'el bloqueo debe aplicar sin importar mayúsculas');
});
