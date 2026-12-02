import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePasswordInput } from './authServer';

const ok = (password: string, context?: { username?: string; fullName?: string }) =>
  validatePasswordInput(password, context) === null;

test('exige una longitud mínima de 12 caracteres', () => {
  assert.equal(ok('Corta1!'), false);
  assert.equal(ok('OnceChars1!'), false); // 11
  assert.equal(ok('DoceChars12!'), true); // 12
});

test('rechaza por encima del máximo sin desbordarse', () => {
  // Relleno variado para no activar antes la regla de repeticiones.
  const filler = 'aB3!xY7?'.repeat(20);
  assert.equal(ok(`Aa1!${filler}`), false); // > 128
  assert.equal(ok(`Aa1!${filler.slice(0, 124)}`), true); // exactamente 128
});

test('exige al menos tres clases de caracteres', () => {
  // Solo minúsculas y números: dos clases.
  assert.equal(ok('tribufavorita2026'), false);
  // Minúsculas, mayúsculas y números: tres clases.
  assert.equal(ok('TribuFavorita2026'), true);
  // Mayúsculas, minúsculas y símbolo: tres clases.
  assert.equal(ok('TribuFavorita!'), true);
});

test('rechaza claves comunes y sus variantes con relleno', () => {
  assert.equal(ok('Password1234'), false);
  assert.equal(ok('Password1234!Ab'), false); // relleno que esquivaba el match exacto
  assert.equal(ok('Qwerty123456!AB'), false);
  assert.equal(ok('Ortodoncia2026!Ab'), false);
  assert.equal(ok('ClinicaDental2026!'), false);
  assert.equal(ok('Administradora1'), false);
});

test('rechaza secuencias de teclado o numéricas', () => {
  assert.equal(ok('Abc1234567890X!'), false);
  assert.equal(ok('Xqwertyuiop1!'), false);
});

test('rechaza claves basadas en repeticiones', () => {
  assert.equal(ok('aaaaaaaaaaaa'), false);
  assert.equal(ok('Ab1!Ab1!Ab1!'), true);
});

test('rechaza claves que contienen el nombre de usuario', () => {
  assert.equal(ok('Drcarlos2026!x', { username: 'dr.carlos' }), false);
  assert.equal(ok('TribuFavorita2026!', { username: 'dr.carlos' }), true);
});

test('rechaza claves que contienen el nombre de la persona', () => {
  assert.equal(
    ok('LauraSegura2026!', { username: 'sec1', fullName: 'Laura Gómez' }),
    false
  );
  assert.equal(
    ok('TribuFavorita2026!', { username: 'sec1', fullName: 'Laura Gómez' }),
    true
  );
});

test('una clave razonable y larga pasa', () => {
  assert.equal(ok('Tr1buFavorita#2026'), true);
  assert.equal(ok('Cl1nica.Transparente!'), true);
});
