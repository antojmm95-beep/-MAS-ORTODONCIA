import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChargeKey,
  findChargeBySource,
  hasChargeForSource,
  listChargesForPatient,
  registerCharge,
  totalChargedCents,
  type ChargeRecord
} from './billingLedger';

const baseInput = {
  clinicId: 'clinica-principal',
  patientId: 'pat-1',
  sourceType: 'budget_item' as const,
  sourceId: 'bi-1',
  amountCents: 4500,
  createdAt: '2026-12-01T10:00:00.000Z'
};

test('registerCharge carga una sola vez la misma fuente natural', () => {
  const first = registerCharge([], baseInput);
  assert.equal(first.isNew, true);
  assert.equal(first.charges.length, 1);
  assert.equal(first.charge.key, buildChargeKey('clinica-principal', 'budget_item', 'bi-1'));

  const second = registerCharge(first.charges, { ...baseInput, amountCents: 9999 });
  assert.equal(second.isNew, false);
  assert.equal(second.charges, first.charges);
  assert.equal(second.charge.amountCents, 4500);
  assert.equal(totalChargedCents(second.charges, 'clinica-principal', 'pat-1'), 4500);
});

test('un mismo id numerico en presupuestos distintos no colisiona y si repite no duplica', () => {
  let charges: ChargeRecord[] = [];
  for (const sourceId of ['bi-1', 'bi-2', 'bi-2']) {
    charges = registerCharge(charges, { ...baseInput, sourceId }).charges;
  }

  assert.equal(charges.length, 2);
  assert.equal(hasChargeForSource(charges, 'clinica-principal', 'budget_item', 'bi-1'), true);
  assert.equal(hasChargeForSource(charges, 'clinica-principal', 'budget_item', 'bi-2'), true);
  assert.equal(hasChargeForSource(charges, 'clinica-principal', 'budget_item', 'bi-3'), false);
  assert.equal(listChargesForPatient(charges, 'clinica-principal', 'pat-1').length, 2);
});

test('el ledger aísla cargos por clínica, tipo y paciente', () => {
  const first = registerCharge([], baseInput);
  const otherClinic = registerCharge(first.charges, {
    ...baseInput,
    clinicId: 'clinica-sucursal'
  });
  const otherType = registerCharge(otherClinic.charges, {
    ...baseInput,
    sourceType: 'odontogram_tooth'
  });

  assert.equal(otherClinic.isNew, true);
  assert.equal(otherType.isNew, true);
  assert.equal(otherType.charges.length, 3);
  assert.equal(findChargeBySource(otherType.charges, 'clinica-principal', 'budget_item', 'bi-1')?.amountCents, 4500);
  assert.equal(totalChargedCents(otherType.charges, 'clinica-principal', 'pat-1'), 9000);
  assert.equal(totalChargedCents(otherType.charges, 'clinica-sucursal', 'pat-1'), 4500);
});
