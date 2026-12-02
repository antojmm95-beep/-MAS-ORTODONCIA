import type { PaymentReceipt } from '../types/dental';
import type { ChargeRecord } from './billingLedger';

export interface PatientLedgerBalance {
  billedCents: number;
  paidCents: number;
  balanceCents: number;
}

/**
 * Saldo derivado de la contabilidad de solo-inserción.
 *
 * `billed` = suma de cargos, `balance` = cargos − pagos. Al no depender de un
 * campo mutable del paciente, dos dispositivos que cobran a la vez no pueden
 * pisarse: cada cobro es un registro con clave natural e índice único, y el
 * saldo se recalcula a partir de ellos.
 */
export function derivePatientBalances(
  charges: ChargeRecord[],
  payments: PaymentReceipt[],
  clinicId: string
): Map<string, PatientLedgerBalance> {
  const balances = new Map<string, PatientLedgerBalance>();

  const entry = (patientId: string): PatientLedgerBalance => {
    const existing = balances.get(patientId);
    if (existing) return existing;
    const created = { billedCents: 0, paidCents: 0, balanceCents: 0 };
    balances.set(patientId, created);
    return created;
  };

  for (const charge of charges) {
    if (charge.clinicId !== clinicId) continue;
    const target = entry(charge.patientId);
    target.billedCents += Number(charge.amountCents) || 0;
  }

  for (const payment of payments) {
    const target = entry(payment.patientId);
    target.paidCents += Math.round((Number(payment.amount) || 0) * 100);
  }

  for (const value of balances.values()) {
    value.balanceCents = value.billedCents - value.paidCents;
  }

  return balances;
}

/** Saldo pendiente en centavos de un paciente concreto. */
export function patientBalanceCents(
  charges: ChargeRecord[],
  payments: PaymentReceipt[],
  clinicId: string,
  patientId: string
): number {
  return derivePatientBalances(charges, payments, clinicId).get(patientId)?.balanceCents ?? 0;
}
