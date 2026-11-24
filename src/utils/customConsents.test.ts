import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEditableOverrideFromConsent,
  createInitialConsentFormState,
  removeCustomConsentTemplate,
  resolveEffectiveConsentTemplate,
  upsertCustomConsentTemplate
} from './consentDocument';
import { buildConsentPdfDoc } from './consentPdfExport';
import { ClinicConfig, InformedConsent, Patient } from '../types/dental';
import { DEFAULT_CLINIC_CONFIG } from '../data/mockData';

const samplePatient: Patient = {
  id: 'pat-test-1',
  name: 'ERIKA COLOMBO',
  cedula: '16980523',
  age: 30,
  gender: 'F',
  bloodType: 'O+',
  allergies: ['Penicilina'],
  systemicConditions: [],
  regularMedications: [],
  phone: '0414-0001122',
  email: 'erika@correo.com',
  emergencyContact: { name: 'Familiar', phone: '0414-9998877', relationship: 'Madre' },
  balance: 0,
  totalBilled: 0
};

const sampleClinic: ClinicConfig = {
  ...DEFAULT_CLINIC_CONFIG,
  clinicName: '+ ORTODONCIA',
  rif: 'J-24041972-2',
  phone: '+58 424-2005077',
  email: 'contacto@masortodoncia.com',
  address: 'Ciudad Tiuna Torre B06 Local 4'
};

const sampleDoctor = {
  name: 'ANTONIO MORERA',
  colegiado: 'COV-38152',
  mpps: 'MPPS-39905',
  phone: '+58 412-6035218',
  email: 'antojmm95@gmail.com'
};

test('Custom consent templates can be created, updated, resolved, and deleted', () => {
  const { list: list1, saved: created, isUpdate: firstUpdate } = upsertCustomConsentTemplate([], {
    shortLabel: 'Bichectomía Estética',
    group: 'personalizado',
    specialtyBadge: 'Cirugía Estética Bucofacial',
    text: 'Autorizo la resección parcial de las bolsas grasas de Bichat con fines funcionales y estéticos.',
    risks: ['Edema facial durante 5 a 7 días', 'Asimetría transitoria', ' ', 'Hematoma local'],
    defaultDiagnosis: 'Hipertrofia de bolsas adiposas de Bichat',
    defaultTreatment: 'Bichectomía bilateral intraoral bajo anestesia local',
    additionalNotes: 'Uso de faja facial compresiva por 72 horas.'
  });

  assert.equal(firstUpdate, false);
  assert.equal(list1.length, 1);
  assert.equal(created.title, 'CONSENTIMIENTO INFORMADO · BICHECTOMÍA ESTÉTICA');
  assert.deepEqual(created.risks, [
    'Edema facial durante 5 a 7 días',
    'Asimetría transitoria',
    'Hematoma local'
  ]);
  assert.equal(created.additionalNotes, 'Uso de faja facial compresiva por 72 horas.');

  const resolvedCustom = resolveEffectiveConsentTemplate(created.id, list1);
  assert.equal(resolvedCustom.isCustom, true);
  assert.equal(resolvedCustom.shortLabel, 'Bichectomía Estética');
  assert.equal(resolvedCustom.risks.length, 3);

  const initialForm = createInitialConsentFormState(created.id, sampleDoctor.name, list1);
  assert.equal(initialForm.diagnosis, 'Hipertrofia de bolsas adiposas de Bichat');
  assert.equal(initialForm.additionalNotes, 'Uso de faja facial compresiva por 72 horas.');

  const { list: list2, saved: updated, isUpdate: secondUpdate } = upsertCustomConsentTemplate(list1, {
    id: created.id,
    shortLabel: 'Bichectomía Facial',
    group: 'cirugia',
    text: 'Texto legal actualizado para bichectomía.',
    risks: ['Edema facial leve', 'Restricción de dieta blanda']
  });

  assert.equal(secondUpdate, true);
  assert.equal(list2.length, 1);
  assert.equal(updated.id, created.id);
  assert.equal(updated.group, 'cirugia');
  assert.equal(updated.shortLabel, 'Bichectomía Facial');

  const remaining = removeCustomConsentTemplate(list2, created.id);
  assert.equal(remaining.length, 0);
});

test('Template overrides and archived consent edits preserve custom clauses, risks, and generate valid PDFs', async () => {
  const { list, saved } = upsertCustomConsentTemplate([], {
    shortLabel: 'Carillas Cerámicas',
    group: 'general',
    specialtyBadge: 'Estética Dental',
    title: 'CONSENTIMIENTO INFORMADO · CARILLAS DE PORCELANA',
    text: 'Comprendo el desgaste dental mínimo requerido para la adhesión de carillas cerámicas.',
    risks: ['Sensibilidad térmica leve', 'Despegamiento eventual ante hábitos parafuncionales']
  });

  const form = createInitialConsentFormState(saved.id, sampleDoctor.name, list);
  form.customClauses = [
    'El paciente aprueba el color A1 seleccionado mediante prueba estética mock-up.',
    'Se compromete al uso nocturno de férula de relajación miorelajante.'
  ];
  form.additionalNotes = 'Piezas incluidas: #13 a #23 superior.';

  const pdfRes = buildConsentPdfDoc({
    folio: 'CI-2026-0099',
    procedureType: saved.id,
    patient: samplePatient,
    doctor: sampleDoctor,
    formState: form,
    clinicConfig: sampleClinic,
    generatedDateText: '22 de Noviembre de 2026',
    customTemplates: list,
    templateOverride: {
      subtitle: 'Rehabilitación estética anterior superior',
      risks: [...saved.risks, 'Cambio de tono respecto a dientes no tratados']
    }
  });

  assert.equal(
    pdfRes.filename,
    'Consentimiento_CI-2026-0099_CARILLAS_CERAMICAS_ERIKA_COLOMBO.pdf'
  );
  const blob = pdfRes.doc.output('blob');
  assert.ok(blob.size > 800, `Expected PDF blob size > 800 bytes, got ${blob.size}`);
  const hdr = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
  assert.equal(hdr, '%PDF-');

  const archived: InformedConsent = {
    id: 'con-1',
    folio: 'CI-2026-0099',
    patientId: samplePatient.id,
    patientName: samplePatient.name,
    patientCedula: samplePatient.cedula,
    procedureType: 'exodoncia',
    procedureTitle: 'CONSENTIMIENTO EDITADO · EXODONCIA PIEZA 48',
    subtitle: 'Nota agregada posteriormente',
    content: 'Texto editado directamente en el documento.',
    risks: ['Dolor postoperatorio', 'Riesgo específico agregado por el doctor'],
    additionalNotes: 'Información agregada después del guardado inicial.',
    customClauses: ['Control postoperatorio obligatorio a los 7 días.'],
    doctorName: sampleDoctor.name,
    signedDate: '22 nov 2026',
    isSigned: true
  };

  const restoredOverride = buildEditableOverrideFromConsent(archived, list);
  assert.equal(restoredOverride.title, 'CONSENTIMIENTO EDITADO · EXODONCIA PIEZA 48');
  assert.equal(restoredOverride.text, 'Texto editado directamente en el documento.');
  assert.deepEqual(restoredOverride.risks, ['Dolor postoperatorio', 'Riesgo específico agregado por el doctor']);
});
