import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultOrthodonticHistory,
  createDefaultEndodonticCase,
  createDefaultSurgeryImplantRecord,
  createDefaultSpecialtyHistories,
  addOrthodonticControlLog,
  removeOrthodonticControlLog,
  upsertEndodonticCase,
  removeEndodonticCase,
  upsertSurgeryRecord,
  removeSurgeryRecord,
  summarizeSpecialtyHistories
} from './specialtyHistory';

test('orthodontic sub-history factory and control log append/remove maintain immutable history', () => {
  const base = createDefaultOrthodonticHistory('Dra. Valentina Pereira');
  assert.equal(base.ortodoncistaTratante, 'Dra. Valentina Pereira');
  assert.equal(base.controles.length, 0);

  const withLog = addOrthodonticControlLog(
    base,
    {
      fecha: '2026-11-20',
      arcoSuperior: '.014 NiTi',
      arcoInferior: '.014 NiTi',
      mecanicaAplicada: 'Cambio de ligaduras y nivelación',
      proximoControl: '2026-12-20'
    },
    '101'
  );
  assert.equal(withLog.controles.length, 1);
  assert.equal(withLog.controles[0].id, 'ortho-ctrl-101');
  assert.ok(withLog.updatedAt);

  const afterRemove = removeOrthodonticControlLog(withLog, 'ortho-ctrl-101');
  assert.equal(afterRemove.controles.length, 0);
});

test('endodontic case list supports adding, updating, and removing per-tooth cases', () => {
  const c1 = createDefaultEndodonticCase('16', 'Dr. Antonio Morera', '1');
  let cases = upsertEndodonticCase([], c1);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].conductos.length, 3);

  const updated = { ...cases[0], diagnosticoPulpar: 'Necrosis Pulpar' as const };
  cases = upsertEndodonticCase(cases, updated);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].diagnosticoPulpar, 'Necrosis Pulpar');

  const c2 = createDefaultEndodonticCase('36', 'Dr. Antonio Morera', '2');
  cases = upsertEndodonticCase(cases, c2);
  assert.equal(cases.length, 2);

  cases = removeEndodonticCase(cases, c1.id);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].piezaDental, '36');
});

test('oral surgery and implants records upsert/remove and summarize specialty counts accurately', () => {
  const histories = createDefaultSpecialtyHistories('Dr. Antonio Morera');
  const rec = createDefaultSurgeryImplantRecord('Dr. Antonio Morera', '55');
  rec.piezasZonas = 'Zona 16';
  rec.implanteMarcaSistema = 'Straumann BLX';

  const procedures = upsertSurgeryRecord([], rec);
  assert.equal(procedures.length, 1);
  assert.equal(procedures[0].piezasZonas, 'Zona 16');

  const summary = summarizeSpecialtyHistories({
    ...histories,
    ortodoncia: { ...histories.ortodoncia!, updatedAt: '2026-11-20T10:00:00Z' },
    endodoncia: { cases: [createDefaultEndodonticCase('21')] },
    cirugiaImplantes: { ...histories.cirugiaImplantes!, procedures }
  });
  assert.equal(summary.ortodonciaCount, 1);
  assert.equal(summary.endodonciaCount, 1);
  assert.equal(summary.cirugiaCount, 1);
  assert.equal(summary.hasAnySaved, true);

  const afterDel = removeSurgeryRecord(procedures, rec.id);
  assert.equal(afterDel.length, 0);
});
