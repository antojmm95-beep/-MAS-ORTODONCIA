import type { Patient } from '../types/dental';

/**
 * Fixture ANONIMIZADO para pruebas de importación.
 *
 * Sustituye al antiguo `coronaPatientsSeed.ts`, que contenía datos personales
 * reales de pacientes (nombres, cédulas, teléfonos y correos). Este archivo solo
 * tiene registros sintéticos, con el mismo formato, para ejercitar el parser.
 */
const FIRST_NAMES = ['MARIA', 'JOSE', 'CARMEN', 'LUIS', 'ANA', 'PEDRO', 'ROSA', 'JORGE'];
const LAST_NAMES = ['GONZALEZ', 'RODRIGUEZ', 'PEREZ', 'HERNANDEZ', 'MORENO', 'DIAZ'];

function makePatient(index: number, overrides: Partial<Patient> = {}): Patient {
  const numeric = String(index).padStart(4, '0');
  const firstName = FIRST_NAMES[index % FIRST_NAMES.length];
  const lastName = LAST_NAMES[index % LAST_NAMES.length];
  return {
    id: `pat-fixture-${numeric}`,
    name: `${firstName} ${lastName} ${numeric}`,
    cedula: `V-${10000000 + index}`,
    phone: `0414-${String(1000000 + index).slice(0, 7)}`,
    email: `contacto${numeric}@correo-ficticio.test`,
    age: 30 + (index % 40),
    gender: index % 2 === 0 ? 'M' : 'F',
    bloodType: 'O+',
    nationality: 'V - VENEZUELA',
    patientType: 'adulto',
    isMinor: false,
    allergies: [],
    systemicConditions: [],
    regularMedications: [],
    historyNumber: String(index),
    migrationHistory: String(index),
    balance: 0,
    totalBilled: 0,
    ...overrides
  } as Patient;
}

/** Set sintético del mismo tamaño que el padrón histórico, sin PII. */
export const ANONYMIZED_SEED_PATIENTS: Patient[] = Array.from({ length: 700 }, (_, i) =>
  makePatient(i + 1)
);

/** Registros con defectos deliberados, para probar la depuración. */
export const SEED_PATIENTS_WITH_ARTIFACTS: Patient[] = [
  makePatient(1),
  makePatient(2, { name: 'X', cedula: 'X', email: '' }),
  makePatient(3, { historyNumber: 'PDF-003' }),
  makePatient(4, { name: 'ADMIN', cedula: '0' })
];
