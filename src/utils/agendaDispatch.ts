import type {
  Appointment,
  AppointmentStatus,
  ClinicConfig,
  Doctor,
  Patient
} from '../types/dental';
import {
  buildWhatsAppLink,
  formatWhatsAppTemplate,
  isPatientNotifiable,
  normalizeWhatsAppPhone,
  resolvePatientWhatsAppPhone
} from './dentalCalc';

const SPANISH_WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SPANISH_WEEKDAYS_LONG = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado'
];
const SPANISH_MONTHS_LONG = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  agendada: 'Agendada',
  confirmada: 'Confirmada',
  no_confirmo: 'No confirmó',
  reprogramado: 'Reprogramado',
  atendido: 'Atendido',
  cancelado_paciente: 'Cancelado por el paciente',
  cancelada: 'Cancelada'
};

export interface UniqueAppointmentDateSummary {
  date: string;
  totalCount: number;
  activeCount: number;
}

export interface DoctorAgendaDispatchItem {
  doctor: Doctor;
  appointments: Appointment[];
  appointmentCount: number;
  datesCovered: string[];
  hasPhone: boolean;
  normalizedPhone: string;
  displayPhone: string;
  hasEmail: boolean;
  email: string;
  whatsappMessage: string;
  emailSubject: string;
  emailBody: string;
  waUrl: string | null;
  mailtoUrl: string | null;
}

export interface DoctorAgendaDispatchResult {
  selectedDates: string[];
  totalAppointments: number;
  dispatches: DoctorAgendaDispatchItem[];
  doctorsWithoutAppointments: Doctor[];
  unassignedAppointments: Appointment[];
  bulkMailtoUrl: string | null;
  uniqueDoctorEmails: string[];
}

export interface PatientReminderDispatchItem {
  appointment: Appointment;
  patient?: Patient;
  notifiable: boolean;
  blockedReason?: string;
  hasPhone: boolean;
  normalizedPhone: string;
  displayPhone: string;
  hasEmail: boolean;
  email: string;
  whatsappMessage: string;
  emailSubject: string;
  emailBody: string;
  waUrl: string | null;
  mailtoUrl: string | null;
}

export interface PatientReminderDispatchResult {
  selectedDates: string[];
  totalAppointments: number;
  items: PatientReminderDispatchItem[];
  notifiableCount: number;
  blockedCount: number;
  withPhoneCount: number;
  withEmailCount: number;
}

export interface BulkPatientEmailPayload {
  uniqueEmails: string[];
  subject: string;
  body: string;
  mailtoUrl: string | null;
}

function parseIsoDateUtc(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((dateStr || '').trim())) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function formatSpanishDateShort(dateStr: string): string {
  const dt = parseIsoDateUtc(dateStr);
  if (!dt) return dateStr;
  const wd = SPANISH_WEEKDAYS_SHORT[dt.getUTCDay()];
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = dt.getUTCFullYear();
  return `${wd} ${dd}/${mm}/${yyyy}`;
}

export function formatSpanishDateLong(dateStr: string): string {
  const dt = parseIsoDateUtc(dateStr);
  if (!dt) return dateStr;
  const wd = SPANISH_WEEKDAYS_LONG[dt.getUTCDay()];
  const dd = dt.getUTCDate();
  const month = SPANISH_MONTHS_LONG[dt.getUTCMonth()];
  const yyyy = dt.getUTCFullYear();
  return `${wd} ${dd} de ${month} de ${yyyy}`;
}

export function formatSelectedDatesLabel(dates: string[]): string {
  const sorted = Array.from(new Set(dates.map(d => d.trim()).filter(Boolean))).sort();
  if (sorted.length === 0) return 'Sin días seleccionados';
  if (sorted.length === 1) return formatSpanishDateShort(sorted[0]);
  return sorted.map(formatSpanishDateShort).join(', ');
}

function normalizePersonName(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(dra?|odont)\.?\s+/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidEmail(email?: string): boolean {
  const trimmed = (email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function buildMailtoUrl(params: {
  to?: string;
  bcc?: string[];
  subject: string;
  body: string;
}): string {
  const queryParts: string[] = [];
  if (params.bcc && params.bcc.length > 0) {
    queryParts.push(`bcc=${params.bcc.map(e => encodeURIComponent(e)).join(',')}`);
  }
  queryParts.push(`subject=${encodeURIComponent(params.subject)}`);
  queryParts.push(`body=${encodeURIComponent(params.body)}`);
  const recipient = params.to ? encodeURIComponent(params.to) : '';
  return `mailto:${recipient}?${queryParts.join('&')}`;
}

export function extractUniqueAppointmentDates(
  appointments: Appointment[]
): UniqueAppointmentDateSummary[] {
  const map = new Map<string, { totalCount: number; activeCount: number }>();
  for (const apt of appointments || []) {
    const cleanDate = (apt.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) continue;
    const prev = map.get(cleanDate) || { totalCount: 0, activeCount: 0 };
    const isCancelled = apt.status === 'cancelada' || apt.status === 'cancelado_paciente';
    map.set(cleanDate, {
      totalCount: prev.totalCount + 1,
      activeCount: prev.activeCount + (isCancelled ? 0 : 1)
    });
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, counts]) => ({
      date,
      totalCount: counts.totalCount,
      activeCount: counts.activeCount
    }));
}

export function filterAppointmentsBySelectedDates(
  appointments: Appointment[],
  selectedDates: string[],
  options?: { includeCancelled?: boolean }
): Appointment[] {
  const normalizedDates = new Set(
    (selectedDates || []).map(d => (d || '').trim()).filter(Boolean)
  );
  if (normalizedDates.size === 0) return [];

  const includeCancelled = Boolean(options?.includeCancelled);
  return (appointments || [])
    .filter(apt => {
      if (!normalizedDates.has((apt.date || '').trim())) return false;
      if (!includeCancelled && (apt.status === 'cancelada' || apt.status === 'cancelado_paciente')) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.time || '').localeCompare(b.time || '');
    });
}

export function matchDoctorForAppointment(
  dentistName: string,
  doctors: Doctor[]
): Doctor | undefined {
  const normTarget = normalizePersonName(dentistName);
  if (!normTarget || !doctors || doctors.length === 0) return undefined;

  // 1. Exact normalized match
  const exact = doctors.find(d => normalizePersonName(d.name) === normTarget);
  if (exact) return exact;

  // 2. Full inclusion match
  const partial = doctors.find(d => {
    const normDoc = normalizePersonName(d.name);
    return normDoc.length > 0 && (normTarget.includes(normDoc) || normDoc.includes(normTarget));
  });
  if (partial) return partial;

  // 3. Last-token fallback only if unique among registered doctors
  const targetTokens = normTarget.split(' ').filter(Boolean);
  const lastToken = targetTokens[targetTokens.length - 1];
  if (lastToken && lastToken.length >= 3) {
    const candidates = doctors.filter(d => {
      const docTokens = normalizePersonName(d.name).split(' ').filter(Boolean);
      return docTokens.includes(lastToken);
    });
    if (candidates.length === 1) return candidates[0];
  }

  return undefined;
}

export function buildDoctorAgendaDispatches(params: {
  doctors: Doctor[];
  appointments: Appointment[];
  selectedDates: string[];
  clinicConfig: Pick<ClinicConfig, 'clinicName' | 'phone' | 'address' | 'waCountryCode'>;
  includeCancelled?: boolean;
}): DoctorAgendaDispatchResult {
  const cleanSelectedDates = Array.from(
    new Set((params.selectedDates || []).map(d => d.trim()).filter(Boolean))
  ).sort();

  const filteredAppointments = filterAppointmentsBySelectedDates(
    params.appointments,
    cleanSelectedDates,
    { includeCancelled: params.includeCancelled }
  );

  const clinicName = (params.clinicConfig.clinicName || '+ ORTODONCIA').trim();
  const countryCode = (params.clinicConfig.waCountryCode || '58').replace(/[^0-9]/g, '') || '58';

  const byDoctorId = new Map<string, Appointment[]>();
  const unassignedAppointments: Appointment[] = [];

  for (const apt of filteredAppointments) {
    const matchedDoc = matchDoctorForAppointment(apt.dentistName, params.doctors);
    if (!matchedDoc) {
      unassignedAppointments.push(apt);
      continue;
    }
    const existing = byDoctorId.get(matchedDoc.id) || [];
    existing.push(apt);
    byDoctorId.set(matchedDoc.id, existing);
  }

  const dispatches: DoctorAgendaDispatchItem[] = [];
  const doctorsWithoutAppointments: Doctor[] = [];

  for (const doc of params.doctors || []) {
    const docApts = byDoctorId.get(doc.id) || [];
    if (docApts.length === 0) {
      doctorsWithoutAppointments.push(doc);
      continue;
    }

    const datesCovered = Array.from(new Set(docApts.map(a => a.date))).sort();
    const byDateMap = new Map<string, Appointment[]>();
    for (const apt of docApts) {
      const list = byDateMap.get(apt.date) || [];
      list.push(apt);
      byDateMap.set(apt.date, list);
    }

    const waSections: string[] = [];
    const emailSections: string[] = [];

    for (const dateKey of datesCovered) {
      const dayApts = byDateMap.get(dateKey) || [];
      const dayLabel = formatSpanishDateLong(dateKey);

      const waRows = dayApts.map(
        a =>
          `  • *${a.time}* (${a.durationMinutes} min) — *${a.patientName}* | ${a.treatmentType} [${STATUS_LABELS[a.status] || a.status}]`
      );
      waSections.push(`📅 *${dayLabel}* (${dayApts.length} cita${dayApts.length === 1 ? '' : 's'}):\n${waRows.join('\n')}`);

      const emailRows = dayApts.map(
        a =>
          `  - ${a.time} (${a.durationMinutes} min) | Paciente: ${a.patientName} (${a.patientPhone || 'Sin telf.'}) | ${a.treatmentType} [${STATUS_LABELS[a.status] || a.status}]`
      );
      emailSections.push(`${dayLabel} (${dayApts.length} cita${dayApts.length === 1 ? '' : 's'}):\n${emailRows.join('\n')}`);
    }

    const datesHeader = formatSelectedDatesLabel(datesCovered);

    const whatsappMessage = [
      `📋 *AGENDA ODONTOLÓGICA - ${clinicName}*`,
      `👨‍⚕️ *Doctor(a):* ${doc.name}`,
      `📆 *Día(s) seleccionado(s):* ${datesHeader}`,
      `📊 *Total de citas:* ${docApts.length}`,
      '',
      waSections.join('\n\n'),
      '',
      `🏥 ${clinicName}${params.clinicConfig.phone ? ` · Tel: ${params.clinicConfig.phone}` : ''}`
    ].join('\n');

    const emailSubject = `Agenda Médica (${datesHeader}) - ${doc.name} | ${clinicName}`;
    const emailBody = [
      `Estimado(a) ${doc.name},`,
      '',
      `Le compartimos su programación de citas correspondiente únicamente a: ${datesHeader}.`,
      `Total de pacientes programados: ${docApts.length}`,
      '',
      emailSections.join('\n\n'),
      '',
      `Atentamente,`,
      `${clinicName}`,
      params.clinicConfig.address ? `Dirección: ${params.clinicConfig.address}` : '',
      params.clinicConfig.phone ? `Teléfono: ${params.clinicConfig.phone}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const normalizedPhone = normalizeWhatsAppPhone(doc.phone || '', countryCode);
    const hasPhone = normalizedPhone.length >= 7;
    const cleanEmail = (doc.email || '').trim();
    const hasEmail = isValidEmail(cleanEmail);

    dispatches.push({
      doctor: doc,
      appointments: docApts,
      appointmentCount: docApts.length,
      datesCovered,
      hasPhone,
      normalizedPhone,
      displayPhone: hasPhone ? `+${normalizedPhone}` : '',
      hasEmail,
      email: cleanEmail,
      whatsappMessage,
      emailSubject,
      emailBody,
      waUrl: hasPhone ? buildWhatsAppLink(normalizedPhone, whatsappMessage, countryCode) : null,
      mailtoUrl: hasEmail
        ? buildMailtoUrl({ to: cleanEmail, subject: emailSubject, body: emailBody })
        : null
    });
  }

  const uniqueDoctorEmails = Array.from(
    new Set(dispatches.filter(d => d.hasEmail).map(d => d.email.toLowerCase()))
  );

  const selectedLabel = formatSelectedDatesLabel(cleanSelectedDates);
  const bulkSubject = `Recordatorio de Agenda (${selectedLabel}) | ${clinicName}`;
  const bulkBody = [
    `Estimado equipo médico de ${clinicName},`,
    '',
    `Les recordamos revisar su agenda odontológica correspondiente a los días seleccionados: ${selectedLabel}.`,
    '',
    ...dispatches.map(
      d => `• ${d.doctor.name}: ${d.appointmentCount} cita(s) asignada(s)`
    ),
    '',
    `Cualquier ajuste o reprogramación, por favor coordinar con recepción.`,
    `${clinicName}`
  ].join('\n');

  const bulkMailtoUrl =
    uniqueDoctorEmails.length > 0
      ? buildMailtoUrl({ bcc: uniqueDoctorEmails, subject: bulkSubject, body: bulkBody })
      : null;

  return {
    selectedDates: cleanSelectedDates,
    totalAppointments: filteredAppointments.length,
    dispatches,
    doctorsWithoutAppointments,
    unassignedAppointments,
    bulkMailtoUrl,
    uniqueDoctorEmails
  };
}

export function buildPatientReminderDispatches(params: {
  appointments: Appointment[];
  patients: Patient[];
  selectedDates: string[];
  clinicConfig: Pick<ClinicConfig, 'clinicName' | 'phone' | 'address' | 'waCountryCode' | 'waTemplateReminder'>;
  includeCancelled?: boolean;
}): PatientReminderDispatchResult {
  const cleanSelectedDates = Array.from(
    new Set((params.selectedDates || []).map(d => d.trim()).filter(Boolean))
  ).sort();

  const filteredAppointments = filterAppointmentsBySelectedDates(
    params.appointments,
    cleanSelectedDates,
    { includeCancelled: params.includeCancelled }
  );

  const clinicName = (params.clinicConfig.clinicName || '+ ORTODONCIA').trim();
  const countryCode = (params.clinicConfig.waCountryCode || '58').replace(/[^0-9]/g, '') || '58';
  const baseTemplate =
    (params.clinicConfig.waTemplateReminder || '').trim() ||
    '¡Hola {paciente}! 👋 Te recordamos tu cita en *{clinica}* el día *{fecha}* a las *{hora}* con *{doctor}* ({box}). Por favor confirma tu asistencia respondiendo este mensaje.';

  const patientMap = new Map<string, Patient>();
  for (const p of params.patients || []) {
    patientMap.set(p.id, p);
  }

  const items: PatientReminderDispatchItem[] = filteredAppointments.map(apt => {
    const patient = patientMap.get(apt.patientId);
    const notifiable = patient ? isPatientNotifiable(patient) : true;
    const blockedReason = !notifiable
      ? patient?.inactiveReason === 'fallecimiento'
        ? 'Paciente fallecido'
        : 'Paciente inactivo / notificaciones bloqueadas'
      : undefined;

    const resolvedPhone = resolvePatientWhatsAppPhone(patient, apt.patientPhone, countryCode);
    const hasPhone = resolvedPhone.normalizedPhone.length >= 7;

    const rawEmail = (patient?.email || '').trim();
    const hasEmail = isValidEmail(rawEmail);

    const dateShort = formatSpanishDateShort(apt.date);
    const dateLong = formatSpanishDateLong(apt.date);

    const baseTemplate =
      (params.clinicConfig.waTemplateReminder || '').trim() ||
      '¡Hola {paciente}! 👋 Te recordamos tu cita en *{clinica}* el día *{fecha}* a las *{hora}* con *{doctor}*. Por favor confirma tu asistencia respondiendo este mensaje.';

    const cleanedTemplate = baseTemplate.replace(/\s*\(\{box\}\)/gi, '').replace(/\s*\{box\}/gi, '');

    const renderedTemplate = formatWhatsAppTemplate(cleanedTemplate, {
      paciente: apt.patientName,
      fecha: dateShort,
      hora: apt.time,
      doctor: apt.dentistName,
      box: '',
      clinica: clinicName
    });

    const whatsappMessage = apt.treatmentType
      ? `${renderedTemplate}\n🦷 Procedimiento: ${apt.treatmentType}`
      : renderedTemplate;

    const emailSubject = `Recordatorio de Cita (${dateShort} · ${apt.time}) - ${clinicName}`;
    const emailBody = [
      `Hola ${apt.patientName},`,
      '',
      `Te recordamos tu cita odontológica programada en ${clinicName}:`,
      `• Fecha: ${dateLong}`,
      `• Hora: ${apt.time}`,
      `• Especialista: ${apt.dentistName}`,
      `• Tratamiento: ${apt.treatmentType}`,
      '',
      'Por favor confirma tu asistencia o contáctanos si necesitas reprogramar.',
      '',
      `¡Te esperamos en ${clinicName}!`,
      params.clinicConfig.address ? `Dirección: ${params.clinicConfig.address}` : '',
      params.clinicConfig.phone ? `Teléfono / WhatsApp: ${params.clinicConfig.phone}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    return {
      appointment: apt,
      patient,
      notifiable,
      blockedReason,
      hasPhone,
      normalizedPhone: resolvedPhone.normalizedPhone,
      displayPhone: resolvedPhone.displayPhone,
      hasEmail,
      email: rawEmail,
      whatsappMessage,
      emailSubject,
      emailBody,
      waUrl:
        notifiable && hasPhone
          ? buildWhatsAppLink(resolvedPhone.normalizedPhone, whatsappMessage, countryCode)
          : null,
      mailtoUrl:
        notifiable && hasEmail
          ? buildMailtoUrl({ to: rawEmail, subject: emailSubject, body: emailBody })
          : null
    };
  });

  return {
    selectedDates: cleanSelectedDates,
    totalAppointments: items.length,
    items,
    notifiableCount: items.filter(i => i.notifiable).length,
    blockedCount: items.filter(i => !i.notifiable).length,
    withPhoneCount: items.filter(i => i.notifiable && i.hasPhone).length,
    withEmailCount: items.filter(i => i.notifiable && i.hasEmail).length
  };
}

export function buildBulkPatientEmailPayload(params: {
  items: PatientReminderDispatchItem[];
  selectedDates: string[];
  clinicConfig: Pick<ClinicConfig, 'clinicName' | 'phone' | 'address'>;
}): BulkPatientEmailPayload {
  const seen = new Set<string>();
  const uniqueEmails: string[] = [];

  for (const item of params.items || []) {
    if (!item.notifiable || !item.hasEmail) continue;
    const key = item.email.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueEmails.push(item.email.trim());
    }
  }

  const clinicName = (params.clinicConfig.clinicName || '+ ORTODONCIA').trim();
  const datesLabel = formatSelectedDatesLabel(params.selectedDates);

  const subject = `Recordatorio de Cita Odontológica (${datesLabel}) | ${clinicName}`;
  const body = [
    `Estimado(a) paciente,`,
    '',
    `Le recordamos su cita odontológica programada en ${clinicName} para el día ${datesLabel}.`,
    'Le agradecemos llegar 10 minutos antes de su hora asignada o respondernos para confirmar su asistencia.',
    '',
    `¡Le esperamos!`,
    clinicName,
    params.clinicConfig.address ? `Dirección: ${params.clinicConfig.address}` : '',
    params.clinicConfig.phone ? `Teléfono: ${params.clinicConfig.phone}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const mailtoUrl =
    uniqueEmails.length > 0
      ? buildMailtoUrl({ bcc: uniqueEmails, subject, body })
      : null;

  return {
    uniqueEmails,
    subject,
    body,
    mailtoUrl
  };
}

export interface CalendarWeekDay {
  date: string;
  shortLabel: string;
  fullLabel: string;
  isToday: boolean;
}

export function shiftIsoDate(dateStr: string, offsetDays: number): string {
  const dt = parseIsoDateUtc(dateStr) || new Date();
  const next = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() + offsetDays, 12, 0, 0));
  return next.toISOString().split('T')[0];
}

export function buildWeekDays(referenceDateStr: string, todayDateStr: string): CalendarWeekDay[] {
  const ref = parseIsoDateUtc(referenceDateStr) || parseIsoDateUtc(todayDateStr) || new Date();
  // Week starts on Monday (1) ... Sunday (0 -> 7)
  const dayOfWeek = ref.getUTCDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayUtc = new Date(
    Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate() + diffToMonday, 12, 0, 0)
  );

  const days: CalendarWeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(
      Date.UTC(mondayUtc.getUTCFullYear(), mondayUtc.getUTCMonth(), mondayUtc.getUTCDate() + i, 12, 0, 0)
    );
    const iso = dt.toISOString().split('T')[0];
    const wdShort = SPANISH_WEEKDAYS_SHORT[dt.getUTCDay()];
    const wdLong = SPANISH_WEEKDAYS_LONG[dt.getUTCDay()];
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    days.push({
      date: iso,
      shortLabel: `${wdShort} ${dd}/${mm}`,
      fullLabel: `${wdLong} ${dd}/${mm}`,
      isToday: iso === todayDateStr
    });
  }
  return days;
}

export function getAppointmentsForWeekSlot(
  appointments: Appointment[],
  dayDate: string,
  slotHour24: number,
  slotMinute: number
): Appointment[] {
  return (appointments || []).filter(apt => {
    if ((apt.date || '').trim() !== dayDate) return false;
    const match = (apt.time || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!match) return false;
    const aptHour = parseInt(match[1], 10);
    const aptMinute = parseInt(match[2], 10);
    if (aptHour !== slotHour24) return false;
    const normalizedSlotMin = aptMinute >= 30 ? 30 : 0;
    return normalizedSlotMin === slotMinute;
  });
}

export function resolveAppointmentStatusFlags(
  status: AppointmentStatus,
  prevWaConfirmed: boolean
): { status: AppointmentStatus; waConfirmed: boolean } {
  if (status === 'confirmada') {
    return { status, waConfirmed: true };
  }
  if (status === 'no_confirmo' || status === 'cancelada' || status === 'cancelado_paciente') {
    return { status, waConfirmed: false };
  }
  return { status, waConfirmed: prevWaConfirmed };
}
