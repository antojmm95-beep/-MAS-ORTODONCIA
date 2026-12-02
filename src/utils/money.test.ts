import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCents,
  fromCents,
  sumCents,
  lineAmountsCents,
  lineTotalCents,
  applyPercentCents,
  splitCentsEvenly
} from './money';

test('toCents/fromCents convierten sin perder centavos por coma flotante', () => {
  assert.equal(toCents(1.005), 101);
  assert.equal(toCents(19.99), 1999);
  assert.equal(toCents(0.1) + toCents(0.2), 30);
  assert.equal(fromCents(1999), 19.99);
  assert.equal(fromCents(toCents(45.678)), 45.68);
});

test('toCents normaliza entradas inválidas a cero', () => {
  assert.equal(toCents(Number.NaN), 0);
  assert.equal(toCents(Number.POSITIVE_INFINITY), 0);
  assert.equal(sumCents([100, null, undefined, Number.NaN, 250]), 350);
});

test('lineAmountsCents garantiza subtotal − descuento = total en centavos', () => {
  const line = lineAmountsCents(1999, 3, 10);
  assert.deepEqual(line, { grossCents: 5997, discountCents: 600, totalCents: 5397 });
  assert.equal(line.grossCents - line.discountCents, line.totalCents);
  assert.equal(lineTotalCents(1999, 3, 10), 5397);
});

test('el total de muchas líneas no acumula deriva de centavos', () => {
  const items = [
    { price: 0.1, quantity: 1, discount: 0 },
    { price: 0.2, quantity: 1, discount: 0 },
    { price: 19.99, quantity: 3, discount: 10 }
  ];

  const totalCents = items.reduce(
    (acc, item) => acc + lineTotalCents(toCents(item.price), item.quantity, item.discount),
    0
  );

  assert.equal(totalCents, 5427);
  assert.equal(fromCents(totalCents), 54.27);
});

test('applyPercentCents redondea una sola vez y splitCentsEvenly conserva el total', () => {
  assert.equal(applyPercentCents(10000, 3), 300);
  assert.equal(applyPercentCents(333, 33), 110);

  const parts = splitCentsEvenly(10001, 3);
  assert.equal(parts.reduce((acc, part) => acc + part, 0), 10001);
  assert.deepEqual(parts, [3333, 3333, 3335]);
});
