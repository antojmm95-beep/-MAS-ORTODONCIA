import test from 'node:test';
import assert from 'node:assert/strict';
import type { Appointment, ClinicConfig, Doctor, Patient } from '../types/dental';
import {
  buildBulkPatientEmailPayload,
  buildDoctorAgendaDispatches,
  buildPatientReminderDispatches,
  buildWeekDays,
  extractUniqueAppointmentDates,
  filterAppointmentsBySelectedDates,
  getAppointmentsForWeekSlot,
  matchDoctorForAppointment,
  resolveAppointmentStatusFlags
} from './agendaDispatch';

const BASE_CLINIC: ClinicConfig = {
  clinicName: '+ ORTODONCIA',
  rif: 'J-24041972-2',
  phone: '+58 424-2005077',
  email: 'contacto@masortodoncia.com',
  address: 'CIUDAD TIUNA TORRE B06 LOCAL 4',
  logoUrl: '',
  waCountryCode: '58',
  waTemplateReminder:
    '¡Hola {paciente}! 👋 Te recordamos tu cita en *{clinica}* el día *{fecha}* a las *{hora}* con *{doctor}* ({box}).',
  igftRate: 3
};

const DOCTORS: Doctor[] = [
  {
    id: 'doc-1',
    name: 'Dra. Sofía Ramírez',
    specialty: 'Ortodoncia',
    colegiado: 'COV-1001',
    mpps: 'MPPS-1001',
    rif: 'V-15000111-1',
    email: 'sofia@masortodoncia.com',
    phone: '0414-1112233',
    commissionPercentage: 40,
    assignedBox: 'Consultorio 1',
    status: 'activo',
    patientsTreatedCount: 0,
    monthlyProduction: 0
  },
  {
    id: 'doc-2',
    name: 'Dr. Carlos Mendoza',
    specialty: 'Cirugía Bucal',
    colegiado: 'COV-2002',
    mpps: 'MPPS-2002',
    rif: 'V-16000222-2',
    email: 'carlos@masortodoncia.com',
    phone: '0412-9998877',
    commissionPercentage: 50,
    assignedBox: 'Consultorio 2',
    status: 'activo',
    patientsTreatedCount: 0,
    monthlyProduction: 0
  },
  {
    id: 'doc-3',
    name: 'Dra. Elena Vargas',
    specialty: 'Endodoncia',
    colegiado: 'COV-3003',
    mpps: 'MPPS-3003',
    rif: 'V-17000333-3',
    email: '',
    phone: '',
    commissionPercentage: 45,
    assignedBox: 'Consultorio 3',
    status: 'activo',
    patientsTreatedCount: 0,
    monthlyProduction: 0
  }
];

const PATIENTS: Patient[] = [
  {
    id: 'pat-1',
    name: 'Ana Lucía Torres',
    cedula: 'V-20111222',
    phone: '0414-5550101',
    email: 'ana.torres@gmail.com',
    age: 26,
    gender: 'F',
    bloodType: 'O+',
    allergies: [],
    systemicConditions: [],
    regularMedications: [],
    emergencyContact: { name: 'Luis', phone: '0414-0000001', relationship: 'Padre' },
    balance: 0,
    totalBilled: 0
  },
  {
    id: 'pat-2',
    name: 'Pedro Morales',
    cedula: 'V-18222333',
    phone: '0424-5550202',
    email: 'pedro.morales@hotmail.com',
    age: 34,
    gender: 'M',
    bloodType: 'A+',
    allergies: [],
    systemicConditions: [],
    regularMedications: [],
    emergencyContact: { name: 'Rosa', phone: '0414-0000002', relationship: 'Madre' },
    balance: 0,
    totalBilled: 0
  },
  {
    id: 'pat-3',
    name: 'Valeria Díaz',
    cedula: 'V-24333444',
    phone: '0412-5550303',
    email: 'valeria.diaz@yahoo.com',
    age: 29,
    gender: 'F',
    bloodType: 'B+',
    allergies: [],
    systemicConditions: [],
    regularMedications: [],
    emergencyContact: { name: 'Marta', phone: '0414-0000003', relationship: 'Madre' },
    balance: 0,
    totalBilled: 0
  },
  {
    id: 'pat-4-inactive',
    name: 'Carmen Inactiva',
    cedula: 'V-10444555',
    phone: '0416-5550404',
    email: 'carmen.inactiva@gmail.com',
    age: 65,
    gender: 'F',
    bloodType: 'O-',
    allergies: [],
    systemicConditions: [],
    regularMedications: [],
    patientInactive: true,
    inactiveReason: 'inactivo',
    emergencyContact: { name: 'Juan', phone: '0414-0000004', relationship: 'Hijo' },
    balance: 0,
    totalBilled: 0
  }
];

const APPOINTMENTS: Appointment[] = [
  {
    id: 'apt-day1-a',
    patientId: 'pat-1',
    patientName: 'Ana Lucía Torres',
    patientPhone: '0414-5550101',
    date: '2026-11-20',
    time: '10:30',
    durationMinutes: 45,
    box: 'Consultorio 1',
    dentistName: 'Dra. Sofía Ramírez',
    treatmentType: 'Control de Brackets',
    status: 'confirmada',
    waReminderSent: false,
    waConfirmed: false
  },
  {
    id: 'apt-day1-b',
    patientId: 'pat-2',
    patientName: 'Pedro Morales',
    patientPhone: '0424-5550202',
    date: '2026-11-20',
    time: '08:30',
    durationMinutes: 30,
    box: 'Consultorio 1',
    dentistName: 'Sofía Ramírez',
    treatmentType: 'Cementado de Tubos',
    status: 'agendada',
    waReminderSent: false,
    waConfirmed: false
  },
  {
    id: 'apt-day1-cancelled',
    patientId: 'pat-3',
    patientName: 'Valeria Díaz',
    patientPhone: '0412-5550303',
    date: '2026-11-20',
    time: '15:00',
    durationMinutes: 45,
    box: 'Consultorio 2',
    dentistName: 'Dr. Carlos Mendoza',
    treatmentType: 'Exodoncia Simple',
    status: 'cancelada',
    waReminderSent: false,
    waConfirmed: false
  },
  {
    id: 'apt-day2-c',
    patientId: 'pat-3',
    patientName: 'Valeria Díaz',
    patientPhone: '0412-5550303',
    date: '2026-11-22',
    time: '09:00',
    durationMinutes: 60,
    box: 'Consultorio 2',
    dentistName: 'Dr. Carlos Mendoza',
    treatmentType: 'Cirugía de Terceros Molares',
    status: 'agendada',
    waReminderSent: false,
    waConfirmed: false
  },
  {
    id: 'apt-day3-inactive',
    patientId: 'pat-4-inactive',
    patientName: 'Carmen Inactiva',
    patientPhone: '0416-5550404',
    date: '2026-11-25',
    time: '11:00',
    durationMinutes: 30,
    box: 'Consultorio 3',
    dentistName: 'Dra. Elena Vargas',
    treatmentType: 'Endodoncia Pieza 16',
    status: 'agendada',
    waReminderSent: false,
    waConfirmed: false
  }
];

test('filterAppointmentsBySelectedDates strictly returns empty when no dates are selected', () => {
  const result = filterAppointmentsBySelectedDates(APPOINTMENTS, []);
  assert.equal(result.length, 0);
});

test('filterAppointmentsBySelectedDates strictly excludes unselected days and cancelled appointments by default', () => {
  const day1 = filterAppointmentsBySelectedDates(APPOINTMENTS, ['2026-11-20']);
  assert.equal(day1.length, 2);
  assert.deepEqual(
    day1.map(a => a.id),
    ['apt-day1-b', 'apt-day1-a'] // sorted chronologically: 08:30 then 10:30
  );

  const day1WithCancelled = filterAppointmentsBySelectedDates(APPOINTMENTS, ['2026-11-20'], {
    includeCancelled: true
  });
  assert.equal(day1WithCancelled.length, 3);
});

test('extractUniqueAppointmentDates summarizes counts per date sorted ascending', () => {
  const summary = extractUniqueAppointmentDates(APPOINTMENTS);
  assert.deepEqual(summary, [
    { date: '2026-11-20', totalCount: 3, activeCount: 2 },
    { date: '2026-11-22', totalCount: 1, activeCount: 1 },
    { date: '2026-11-25', totalCount: 1, activeCount: 1 }
  ]);
});

test('matchDoctorForAppointment matches doctors ignoring Dra./Dr. prefix and accents', () => {
  assert.equal(matchDoctorForAppointment('Sofía Ramírez', DOCTORS)?.id, 'doc-1');
  assert.equal(matchDoctorForAppointment('Dra. Sofia Ramirez', DOCTORS)?.id, 'doc-1');
  assert.equal(matchDoctorForAppointment('Dr. Carlos Mendoza', DOCTORS)?.id, 'doc-2');
  assert.equal(matchDoctorForAppointment('Por asignar', DOCTORS), undefined);
});

test('buildDoctorAgendaDispatches strictly isolates appointments to selected days', () => {
  const resDay1 = buildDoctorAgendaDispatches({
    doctors: DOCTORS,
    appointments: APPOINTMENTS,
    selectedDates: ['2026-11-20'],
    clinicConfig: BASE_CLINIC
  });

  // Only Dra. Sofía Ramírez has active appointments on 2026-11-20
  assert.equal(resDay1.totalAppointments, 2);
  assert.equal(resDay1.dispatches.length, 1);
  assert.equal(resDay1.dispatches[0].doctor.id, 'doc-1');
  assert.equal(resDay1.dispatches[0].appointmentCount, 2);
  assert.ok(resDay1.dispatches[0].waUrl?.startsWith('https://wa.me/584141112233?text='));
  assert.ok(resDay1.dispatches[0].mailtoUrl?.startsWith('mailto:sofia%40masortodoncia.com?'));
  assert.ok(!resDay1.dispatches[0].whatsappMessage.includes('Valeria Díaz'));
  assert.ok(resDay1.dispatches[0].whatsappMessage.includes('Pedro Morales'));
  assert.ok(resDay1.dispatches[0].whatsappMessage.includes('Ana Lucía Torres'));
  assert.equal(resDay1.doctorsWithoutAppointments.length, 2);

  // Selecting ONLY Day 2 (2026-11-22) must include ONLY Dr. Carlos Mendoza and NEVER Dra. Sofía Ramírez
  const resDay2 = buildDoctorAgendaDispatches({
    doctors: DOCTORS,
    appointments: APPOINTMENTS,
    selectedDates: ['2026-11-22'],
    clinicConfig: BASE_CLINIC
  });
  assert.equal(resDay2.dispatches.length, 1);
  assert.equal(resDay2.dispatches[0].doctor.id, 'doc-2');
  assert.ok(resDay2.dispatches[0].whatsappMessage.includes('Cirugía de Terceros Molares'));
});

test('buildPatientReminderDispatches strictly sends ONLY to patients on selected days and respects inactive block', () => {
  const resDay2 = buildPatientReminderDispatches({
    appointments: APPOINTMENTS,
    patients: PATIENTS,
    selectedDates: ['2026-11-22'],
    clinicConfig: BASE_CLINIC
  });

  assert.equal(resDay2.totalAppointments, 1);
  assert.equal(resDay2.items[0].appointment.patientName, 'Valeria Díaz');
  assert.equal(resDay2.items[0].email, 'valeria.diaz@yahoo.com');
  assert.ok(resDay2.items[0].waUrl?.includes('584125550303'));
  assert.ok(resDay2.items[0].mailtoUrl?.includes('valeria.diaz%40yahoo.com'));
  assert.ok(!resDay2.items[0].whatsappMessage.includes('Ana Lucía Torres'));

  // Day 3 contains only inactive patient Carmen -> must be flagged non-notifiable with null links
  const resDay3 = buildPatientReminderDispatches({
    appointments: APPOINTMENTS,
    patients: PATIENTS,
    selectedDates: ['2026-11-25'],
    clinicConfig: BASE_CLINIC
  });
  assert.equal(resDay3.totalAppointments, 1);
  assert.equal(resDay3.notifiableCount, 0);
  assert.equal(resDay3.blockedCount, 1);
  assert.equal(resDay3.items[0].waUrl, null);
  assert.equal(resDay3.items[0].mailtoUrl, null);
});

test('buildBulkPatientEmailPayload builds BCC mailto exclusively from selected days and deduplicates emails', () => {
  const resMultiDay = buildPatientReminderDispatches({
    appointments: [
      ...APPOINTMENTS,
      {
        id: 'apt-day1-dup',
        patientId: 'pat-1',
        patientName: 'Ana Lucía Torres',
        patientPhone: '0414-5550101',
        date: '2026-11-20',
        time: '16:00',
        durationMinutes: 30,
        box: 'Consultorio 1',
        dentistName: 'Dra. Sofía Ramírez',
        treatmentType: 'Retiro de ligadura',
        status: 'agendada',
        waReminderSent: false,
        waConfirmed: false
      }
    ],
    patients: PATIENTS,
    selectedDates: ['2026-11-20'],
    clinicConfig: BASE_CLINIC
  });

  const bulk = buildBulkPatientEmailPayload({
    items: resMultiDay.items,
    selectedDates: ['2026-11-20'],
    clinicConfig: BASE_CLINIC
  });

  assert.deepEqual(bulk.uniqueEmails, ['pedro.morales@hotmail.com', 'ana.torres@gmail.com']);
  assert.ok(bulk.mailtoUrl?.startsWith('mailto:?bcc=pedro.morales%40hotmail.com,ana.torres%40gmail.com'));
  assert.ok(!bulk.mailtoUrl?.includes('valeria.diaz'));
  assert.ok(!bulk.mailtoUrl?.includes('carmen.inactiva'));
});

test('buildWeekDays generates Monday-to-Sunday dates and marks today accurately', () => {
  const days = buildWeekDays('2026-11-22', '2026-11-22'); // 2026-11-22 is Sunday
  assert.equal(days.length, 7);
  assert.equal(days[0].date, '2026-11-16'); // Monday
  assert.equal(days[6].date, '2026-11-22'); // Sunday
  assert.equal(days[6].isToday, true);
  assert.equal(days.filter(d => d.isToday).length, 1);
});

test('getAppointmentsForWeekSlot matches exact date and 30-min slot without duplicating 11:00 into 11:30', () => {
  const slot1030 = getAppointmentsForWeekSlot(APPOINTMENTS, '2026-11-20', 10, 30);
  const slot1000 = getAppointmentsForWeekSlot(APPOINTMENTS, '2026-11-20', 10, 0);
  const wrongDay = getAppointmentsForWeekSlot(APPOINTMENTS, '2026-11-21', 10, 30);

  assert.deepEqual(slot1030.map(a => a.id), ['apt-day1-a']);
  assert.equal(slot1000.length, 0);
  assert.equal(wrongDay.length, 0);
});

test('resolveAppointmentStatusFlags updates waConfirmed for confirmada, reprogramado, and no_confirmo', () => {
  assert.deepEqual(resolveAppointmentStatusFlags('confirmada', false), {
    status: 'confirmada',
    waConfirmed: true
  });
  assert.deepEqual(resolveAppointmentStatusFlags('no_confirmo', true), {
    status: 'no_confirmo',
    waConfirmed: false
  });
  assert.deepEqual(resolveAppointmentStatusFlags('reprogramado', true), {
    status: 'reprogramado',
    waConfirmed: true
  });
});

