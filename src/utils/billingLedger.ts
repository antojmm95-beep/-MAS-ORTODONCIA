/**
 * Registro de cargos (ledger) idempotente.
 *
 * Regla de negocio: cada presupuesto o tratamiento se carga UNA sola vez.
 * La unicidad no depende de la disciplina del llamador: se aplica sobre la clave
 * natural del cargo (`sourceType` + `sourceId`), de modo que un doble clic, un
 * re-render o un reintento produzcan el mismo resultado.
 */

export type ChargeSourceType = 'budget_item' | 'odontogram_tooth' | 'invoice' | 'manual';

export interface ChargeRecord {
  /** Clave natural: `clinicId::sourceType::sourceId`. */
  key: string;
  clinicId: string;
  patientId: string;
  sourceType: ChargeSourceType;
  sourceId: string;
  amountCents: number;
  createdAt: string;
}

export function buildChargeKey(
  clinicId: string,
  sourceType: ChargeSourceType,
  sourceId: string
): string {
  return `${clinicId}::${sourceType}::${sourceId}`;
}

/**
 * Devuelve el cargo si ya existe para esa fuente. Es la consulta que permite
 * cargar el saldo del paciente sin duplicar deuda.
 */
export function findChargeBySource(
  charges: ChargeRecord[],
  clinicId: string,
  sourceType: ChargeSourceType,
  sourceId: string
): ChargeRecord | undefined {
  const key = buildChargeKey(clinicId, sourceType, sourceId);
  return charges.find(charge => charge.key === key);
}

export function hasChargeForSource(
  charges: ChargeRecord[],
  clinicId: string,
  sourceType: ChargeSourceType,
  sourceId: string
): boolean {
  return Boolean(findChargeBySource(charges, clinicId, sourceType, sourceId));
}

/**
 * Registra un cargo si no existe. Devuelve el registro resultante y si fue nuevo,
 * para que el llamador pueda decidir si debe reflejar el saldo.
 */
export function registerCharge(
  charges: ChargeRecord[],
  input: {
    clinicId: string;
    patientId: string;
    sourceType: ChargeSourceType;
    sourceId: string;
    amountCents: number;
    createdAt: string;
  }
): { charges: ChargeRecord[]; charge: ChargeRecord; isNew: boolean } {
  const key = buildChargeKey(input.clinicId, input.sourceType, input.sourceId);
  const existing = charges.find(charge => charge.key === key);
  if (existing) {
    return { charges, charge: existing, isNew: false };
  }

  const charge: ChargeRecord = {
    key,
    clinicId: input.clinicId,
    patientId: input.patientId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    amountCents: Math.round(input.amountCents),
    createdAt: input.createdAt
  };

  return { charges: [charge, ...charges], charge, isNew: true };
}

/**
 * Cargos pendientes de cobro (aún no saldados). En este modelo el saldo se deriva
 * de cargos − pagos, por lo que aquí solo se exponen los cargos de la fuente.
 */
export function listChargesForPatient(
  charges: ChargeRecord[],
  clinicId: string,
  patientId: string
): ChargeRecord[] {
  return charges.filter(
    charge => charge.clinicId === clinicId && charge.patientId === patientId
  );
}

/** Suma de centavos cargados a un paciente. */
export function totalChargedCents(
  charges: ChargeRecord[],
  clinicId: string,
  patientId: string
): number {
  return listChargesForPatient(charges, clinicId, patientId).reduce(
    (total, charge) => total + charge.amountCents,
    0
  );
}
