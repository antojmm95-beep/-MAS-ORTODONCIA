import assert from 'node:assert/strict';
import test from 'node:test';
import { derivePatientBalances, patientBalanceCents } from './patientBalances';
import type { ChargeRecord } from './billingLedger';
import type { PaymentReceipt } from '../types/dental';

const CLINIC = 'clinica-principal';

function charge(partial: Partial<ChargeRecord> & { key: string }): ChargeRecord {
  return {
    clinicId: CLINIC,
    patientId: 'pat-1',
    sourceType: 'budget_item',
    sourceId: partial.key,
    amountCents: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial
  };
}

function payment(partial: Partial<PaymentReceipt> & { id: string }): PaymentReceipt {
  return {
    patientId: 'pat-1',
    receiptNumber: partial.id,
    date: '2026-01-01',
    amount: 0,
    method: 'efectivo',
    reference: '',
    concept: 'Pago',
    cashierName: 'Recepción',
    ...partial
  } as PaymentReceipt;
}

test('sin cargos ni pagos el saldo es cero', () => {
  const balances = derivePatientBalances([], [], CLINIC);
  assert.equal(balances.size, 0);
  assert.equal(patientBalanceCents([], [], CLINIC, 'pat-1'), 0);
});

test('el saldo es cargos menos pagos', () => {
  const charges = [charge({ key: 'c1', amountCents: 100000 })];
  const payments = [payment({ id: 'p1', amount: 400 })];
  const balances = derivePatientBalances(charges, payments, CLINIC);
  assert.deepEqual(balances.get('pat-1'), {
    billedCents: 100000,
    paidCents: 40000,
    balanceCents: 60000
  });
});

test('un pago total deja el saldo en cero', () => {
  const charges = [charge({ key: 'c1', amountCents: 5000 }), charge({ key: 'c2', amountCents: 7500 })];
  const payments = [payment({ id: 'p1', amount: 125 })];
  assert.equal(patientBalanceCents(charges, payments, CLINIC, 'pat-1'), 0);
});

test('un pago excedente produce saldo negativo (a favor), sin recortarlo', () => {
  const charges = [charge({ key: 'c1', amountCents: 1000 })];
  const payments = [payment({ id: 'p1', amount: 30 })];
  const balances = derivePatientBalances(charges, payments, CLINIC);
  assert.equal(balances.get('pat-1')?.balanceCents, -2000);
});

test('los cargos de otra clínica no afectan el saldo', () => {
  const charges = [
    charge({ key: 'c1', amountCents: 1000 }),
    charge({ key: 'c2', clinicId: 'otra-clinica', amountCents: 999999 })
  ];
  const balances = derivePatientBalances(charges, [], CLINIC);
  assert.equal(balances.get('pat-1')?.billedCents, 1000);
});

test('los saldos se calculan por paciente de forma independiente', () => {
  const charges = [
    charge({ key: 'c1', patientId: 'pat-1', amountCents: 1000 }),
    charge({ key: 'c2', patientId: 'pat-2', amountCents: 3000 })
  ];
  const payments = [payment({ id: 'p1', patientId: 'pat-2', amount: 10 })];
  const balances = derivePatientBalances(charges, payments, CLINIC);
  assert.equal(balances.get('pat-1')?.balanceCents, 1000);
  assert.equal(balances.get('pat-2')?.balanceCents, 2000);
});
