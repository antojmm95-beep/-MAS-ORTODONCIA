/**
 * Aritmética monetaria exacta en centavos enteros.
 *
 * Todo cálculo de dinero se hace con enteros (`number` en JS es un double de 53 bits,
 * suficiente para centavos de cualquier monto clínico razonable). Se convierte a centavos
 * en los bordes: al leer entrada del usuario y al formatear para mostrar.
 */

const CENT = 100;

/** Convierte un monto decimal (USD) a centavos enteros. */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  // Number.EPSILON corrige casos como 1.005 * 100 = 100.49999999999999
  return Math.round((amount + Number.EPSILON) * CENT);
}

/** Convierte centavos enteros a monto decimal (USD). */
export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / CENT;
}

/** Suma una lista de centavos sin acumular error de coma flotante. */
export function sumCents(values: Array<number | null | undefined>): number {
  let total = 0;
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      total += Math.round(value);
    }
  }
  return total;
}

/** Aplica un porcentaje (0-100) sobre centavos, redondeando una sola vez. */
export function applyPercentCents(cents: number, percent: number): number {
  if (!Number.isFinite(cents) || !Number.isFinite(percent)) return 0;
  return Math.round((Math.round(cents) * percent) / 100);
}

export interface LineAmountsCents {
  /** Precio × cantidad, sin descuento. */
  grossCents: number;
  /** Descuento en centavos, redondeado una sola vez. */
  discountCents: number;
  /** Importe neto de la línea. */
  totalCents: number;
}

/**
 * Desglose exacto de una línea de presupuesto en centavos.
 * Se redondea una sola vez por concepto para que subtotal − descuento = total
 * y la suma de líneas coincida siempre con el total del documento.
 */
export function lineAmountsCents(
  priceCents: number,
  quantity: number,
  discountPercent: number
): LineAmountsCents {
  const price = Math.round(Number.isFinite(priceCents) ? priceCents : 0);
  const qty = Number.isFinite(quantity) ? quantity : 0;
  const pct = Number.isFinite(discountPercent) ? discountPercent : 0;

  const grossCents = Math.round(price * qty);
  const discountCents = Math.round((grossCents * pct) / 100);
  return {
    grossCents,
    discountCents,
    totalCents: grossCents - discountCents
  };
}

/**
 * Total de una línea de presupuesto en centavos: precio × cantidad − descuento.
 * El redondeo ocurre una única vez, al final, evitando deriva de centavos.
 */
export function lineTotalCents(priceCents: number, quantity: number, discountPercent: number): number {
  return lineAmountsCents(priceCents, quantity, discountPercent).totalCents;
}

/** Reparte un total en `count` partes iguales, dejando el residuo en la última. */
export function splitCentsEvenly(totalCents: number, count: number): number[] {
  const parts = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  const total = Math.round(Number.isFinite(totalCents) ? totalCents : 0);
  const base = Math.trunc(total / parts);
  const remainder = total - base * parts;

  const result: number[] = [];
  for (let i = 0; i < parts; i += 1) {
    result.push(i === parts - 1 ? base + remainder : base);
  }
  return result;
}

/** Formatea centavos como texto decimal con separador de miles. */
export function formatCents(cents: number, locale = 'es-VE'): string {
  return fromCents(cents).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}
