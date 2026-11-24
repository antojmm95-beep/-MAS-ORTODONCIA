import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDoctorAndResolveActive,
  computeSpecialistPaymentsSummary,
  createDoctorRecord,
  deleteDoctorAndReassignActive,
  ensureValidActiveDoctor,
  resolveFallbackDoctorName,
  updateDoctorRecord
} from './doctorManagement';
import type { Doctor } from '../types/dental';

const sampleDoc1: Doctor = createDoctorRecord(
  {
    name: 'Dra. Valentina Blanco',
    specialty: 'Ortodoncia',
    colegiado: 'COV-31001',
    mpps: 'MPPS-112233',
    rif: 'V-20111222-3',
    email: 'valentina@masortodoncia.com',
    phone: '+58 414 0001122',
    commissionPercentage: 70,
    assignedBox: 'Consultorio 1',
    status: 'activo'
  },
  'doc-a'
);

const sampleDoc2: Doctor = createDoctorRecord(
  {
    name: 'Dr. Carlos Mendoza',
    specialty: 'Endodoncia',
    colegiado: 'COV-31002',
    mpps: 'MPPS-445566',
    rif: 'V-19333444-5',
    email: 'carlos@masortodoncia.com',
    phone: '+58 412 9998877',
    commissionPercentage: 60,
    assignedBox: 'Consultorio 2',
    status: 'activo'
  },
  'doc-b'
);

test('adding the first doctor automatically sets it as activeDoctor', () => {
  const { nextDoctors, nextActiveDoctor } = addDoctorAndResolveActive([], null, sampleDoc1);
  assert.equal(nextDoctors.length, 1);
  assert.equal(nextActiveDoctor.id, 'doc-a');
});

test('adding a second doctor preserves existing activeDoctor', () => {
  const { nextDoctors, nextActiveDoctor } = addDoctorAndResolveActive(
    [sampleDoc1],
    sampleDoc1,
    sampleDoc2
  );
  assert.equal(nextDoctors.length, 2);
  assert.equal(nextActiveDoctor.id, 'doc-a');
});

test('deleting the active doctor reassigns activeDoctor to the next remaining doctor', () => {
  const result = deleteDoctorAndReassignActive([sampleDoc1, sampleDoc2], sampleDoc1, 'doc-a');
  assert.equal(result.removedDoctor?.id, 'doc-a');
  assert.equal(result.nextDoctors.length, 1);
  assert.equal(result.nextActiveDoctor?.id, 'doc-b');
});

test('deleting a non-active doctor keeps the current activeDoctor', () => {
  const result = deleteDoctorAndReassignActive([sampleDoc1, sampleDoc2], sampleDoc1, 'doc-b');
  assert.equal(result.nextDoctors.length, 1);
  assert.equal(result.nextActiveDoctor?.id, 'doc-a');
});

test('deleting the last remaining doctor results in empty array and null activeDoctor', () => {
  const result = deleteDoctorAndReassignActive([sampleDoc2], sampleDoc2, 'doc-b');
  assert.deepEqual(result.nextDoctors, []);
  assert.equal(result.nextActiveDoctor, null);
});

test('ensureValidActiveDoctor returns null when doctors list is empty', () => {
  assert.equal(ensureValidActiveDoctor([], sampleDoc1), null);
  assert.equal(ensureValidActiveDoctor([sampleDoc2], sampleDoc1)?.id, 'doc-b');
});

test('updateDoctorRecord updates fields without losing order', () => {
  const updated = updateDoctorRecord([sampleDoc1, sampleDoc2], {
    ...sampleDoc2,
    commissionPercentage: 65
  });
  assert.equal(updated[1].commissionPercentage, 65);
  assert.equal(updated[0].id, 'doc-a');
});

test('resolveFallbackDoctorName handles empty doctors cleanly without hardcoded old names', () => {
  assert.equal(resolveFallbackDoctorName([], null, '+ Ortodoncia'), '+ Ortodoncia');
  assert.equal(resolveFallbackDoctorName([sampleDoc1], null, '+ Ortodoncia'), 'Dra. Valentina Blanco');
  assert.equal(resolveFallbackDoctorName([sampleDoc1, sampleDoc2], sampleDoc2), 'Dr. Carlos Mendoza');
});

test('computeSpecialistPaymentsSummary builds totals dynamically from active doctors list', () => {
  const empty = computeSpecialistPaymentsSummary([], [{ doctorName: 'Dra. Valentina Blanco', total: 100 }]);
  assert.deepEqual(empty, []);

  const summary = computeSpecialistPaymentsSummary(
    [sampleDoc1, sampleDoc2],
    [
      { doctorName: 'Dra. Valentina Blanco', total: 200 },
      { doctorName: 'Valentina Blanco', total: 100 },
      { doctorName: 'Dr. Carlos Mendoza', total: 150 }
    ]
  );
  assert.equal(summary.length, 2);
  assert.equal(summary[0].totalProduced, 300);
  assert.equal(summary[0].doctorCommission, 210);
  assert.equal(summary[0].clinicShare, 90);
  assert.equal(summary[1].totalProduced, 150);
  assert.equal(summary[1].doctorCommission, 90);
});
