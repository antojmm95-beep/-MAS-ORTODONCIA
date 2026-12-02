/**
 * Folios consecutivos sin duplicados.
 *
 * Problema anterior: los folios se derivaban de `array.length`, por lo que al
 * eliminar un registro el contador retrocedía y el siguiente documento repetía
 * un número ya emitido.
 *
 * Solución: un contador persistente por tipo de documento que solo avanza
 * (`next` nunca retrocede) y que además se reconcilia contra los folios ya
 * emitidos, de modo que un contador perdido o corrupto no produzca colisiones.
 */

export type FolioPrefix = 'PRE' | 'REC' | 'RX' | 'CI' | 'CIE' | 'CE' | 'FACT' | 'CTRL';

const PAD: Record<FolioPrefix, number> = {
  PRE: 7,
  REC: 4,
  RX: 4,
  CI: 4,
  CIE: 3,
  CE: 4,
  FACT: 8,
  CTRL: 6
};

/** Estado de contadores por tipo de documento. Cada valor es el último emitido. */
export type FolioCounters = Partial<Record<FolioPrefix, number>>;

export function formatFolio(prefix: FolioPrefix, sequence: number, year?: number): string {
  const padded = String(Math.max(0, Math.floor(sequence))).padStart(PAD[prefix], '0');
  return year ? `${prefix}-${year}-${padded}` : `${prefix}-${padded}`;
}

/**
 * Extrae el número de secuencia de un folio ya emitido.
 * Acepta los formatos históricos para poder reconciliar datos existentes.
 */
export function parseFolioSequence(prefix: FolioPrefix, folio: string): number | null {
  if (!folio) return null;
  const pattern = new RegExp(`^${prefix}-(?:\\d{4}-)?(\\d+)$`);
  const match = String(folio).trim().match(pattern);
  if (!match) {
    // Formato presupuesto histórico: solo dígitos con padding.
    if (prefix === 'PRE' && /^\d+$/.test(String(folio).trim())) {
      return Number(String(folio).trim());
    }
    return null;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Reserva el siguiente folio de un tipo. Nunca retrocede:
 * el nuevo contador es `max(contadorActual, secuenciaMáximaEmitida) + 1`.
 */
export function reserveNextFolio(
  counters: FolioCounters,
  prefix: FolioPrefix,
  existingFolios: string[] = [],
  year?: number
): { counters: FolioCounters; folio: string; sequence: number } {
  const current = Number.isFinite(counters[prefix]) ? Number(counters[prefix]) : 0;

  let highestIssued = 0;
  for (const folio of existingFolios) {
    const parsed = parseFolioSequence(prefix, folio);
    if (parsed !== null && parsed > highestIssued) {
      highestIssued = parsed;
    }
  }

  const sequence = Math.max(current, highestIssued) + 1;
  const nextCounters: FolioCounters = { ...counters, [prefix]: sequence };

  return {
    counters: nextCounters,
    folio: formatFolio(prefix, sequence, year),
    sequence
  };
}

/** Reconstruye los contadores a partir de los folios existentes (migraciones). */
export function rebuildCountersFromFolios(prefix: FolioPrefix, existingFolios: string[]): number {
  let highest = 0;
  for (const folio of existingFolios) {
    const parsed = parseFolioSequence(prefix, folio);
    if (parsed !== null && parsed > highest) highest = parsed;
  }
  return highest;
}
