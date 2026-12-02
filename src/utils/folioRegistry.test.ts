import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFolio,
  parseFolioSequence,
  reserveNextFolio,
  rebuildCountersFromFolios,
  type FolioCounters
} from './folioRegistry';

test('reserveNextFolio avanza de forma monotónica aunque el llamador no pase folios', () => {
  let counters: FolioCounters = {};
  const first = reserveNextFolio(counters, 'PRE');
  counters = first.counters;
  const second = reserveNextFolio(counters, 'PRE');
  counters = second.counters;
  const third = reserveNextFolio(counters, 'PRE');

  assert.equal(first.folio, 'PRE-0000001');
  assert.equal(second.folio, 'PRE-0000002');
  assert.equal(third.folio, 'PRE-0000003');
  assert.equal(third.sequence, 3);
});

test('el folio no retrocede al borrar registros: manda el mayor emitido', () => {
  const counters: FolioCounters = { REC: 7 };
  const result = reserveNextFolio(counters, 'REC', [
    'REC-2026-0003',
    'REC-2026-0009',
    'REC-2026-0001'
  ], 2026);

  assert.equal(result.folio, 'REC-2026-0010');
  assert.equal(result.counters.REC, 10);
});

test('un contador perdido se reconcilia con los folios ya emitidos', () => {
  const result = reserveNextFolio({}, 'FACT', ['FACT-00918', 'FACT-48190']);
  assert.equal(result.folio, 'FACT-00048191');
  assert.equal(result.sequence, 48191);
});

test('parseFolioSequence acepta formatos históricos y reconstruye el contador', () => {
  assert.equal(parseFolioSequence('PRE', '0009047'), 9047);
  assert.equal(parseFolioSequence('PRE', 'PRE-2026-0000050'), 50);
  assert.equal(parseFolioSequence('CI', 'CI-2026-0026'), 26);
  assert.equal(parseFolioSequence('CIE', 'CIE-2026-001'), 1);
  assert.equal(parseFolioSequence('REC', 'REC-2026-0201'), 201);
  assert.equal(parseFolioSequence('RX', 'REC-2026-0040'), null);
  assert.equal(rebuildCountersFromFolios('CI', ['CI-2026-0001', 'CI-2026-0009']), 9);
});

test('formatFolio mantiene el relleno por tipo de documento', () => {
  assert.equal(formatFolio('CI', 26, 2026), 'CI-2026-0026');
  assert.equal(formatFolio('CIE', 1, 2026), 'CIE-2026-001');
  assert.equal(formatFolio('FACT', 48191), 'FACT-00048191');
  assert.equal(formatFolio('CTRL', 12), 'CTRL-000012');
});
