import assert from 'node:assert/strict';
import test from 'node:test';
import { isTokenOlderThanPasswordChange } from '../utils/authServer';

const CHANGED_AT = '2026-06-01T12:00:00.000Z';
const CHANGED_MS = Date.parse(CHANGED_AT);

test('sin cambio de clave, cualquier token es válido', () => {
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS - 1000, null), false);
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS - 1000, undefined), false);
});

test('un token anterior al cambio queda revocado', () => {
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS - 1000, CHANGED_AT), true);
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS - 1, CHANGED_AT), true);
});

test('un token posterior al cambio sigue válido', () => {
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS + 1, CHANGED_AT), false);
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS + 60_000, CHANGED_AT), false);
});

test('el token emitido en el mismo instante del cambio es válido', () => {
  // Es el token que el propio endpoint devuelve al cambiar la clave.
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS, CHANGED_AT), false);
});

test('una fecha inválida no revoca sesiones', () => {
  assert.equal(isTokenOlderThanPasswordChange(CHANGED_MS, 'no-es-una-fecha'), false);
});
