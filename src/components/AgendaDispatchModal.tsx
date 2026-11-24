import React, { useEffect, useMemo, useState } from 'react';
import { useDental } from '../context/DentalContext';
import {
  buildBulkPatientEmailPayload,
  buildDoctorAgendaDispatches,
  buildPatientReminderDispatches,
  extractUniqueAppointmentDates,
  formatSelectedDatesLabel,
  formatSpanishDateShort
} from '../utils/agendaDispatch';
import {
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageSquare,
  Send,
  Stethoscope,
  Users,
  X,
  AlertCircle,
  Ban
} from 'lucide-react';

export type AgendaDispatchMode = 'doctors' | 'patients';

interface AgendaDispatchModalProps {
  isOpen: boolean;
  initialMode: AgendaDispatchMode;
  onClose: () => void;
}

function getLocalIsoDate(offsetDays = 0): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const AgendaDispatchModal: React.FC<AgendaDispatchModalProps> = ({
  isOpen,
  initialMode,
  onClose
}) => {
  const {
    appointments,
    doctors,
    patients,
    clinicConfig,
    markAppointmentsWaSent,
    showToast
  } = useDental();

  const todayStr = getLocalIsoDate(0);
  const tomorrowStr = getLocalIsoDate(1);

  const [mode, setMode] = useState<AgendaDispatchMode>(initialMode);
  const [selectedDates, setSelectedDates] = useState<string[]>([todayStr]);
  const [customDateInput, setCustomDateInput] = useState<string>(todayStr);
  const [includeCancelled, setIncludeCancelled] = useState<boolean>(false);
  const [excludedAptIds, setExcludedAptIds] = useState<Set<string>>(new Set());

  const [waSentDoctorIds, setWaSentDoctorIds] = useState<Set<string>>(new Set());
  const [emailSentDoctorIds, setEmailSentDoctorIds] = useState<Set<string>>(new Set());
  const [waSentAptIds, setWaSentAptIds] = useState<Set<string>>(new Set());
  const [emailSentAptIds, setEmailSentAptIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
    }
  }, [isOpen, initialMode]);

  const appointmentDatesSummary = useMemo(
    () => extractUniqueAppointmentDates(appointments),
    [appointments]
  );

  const quickDateOptions = useMemo(() => {
    const map = new Map<string, { date: string; activeCount: number; tag?: string }>();
    map.set(todayStr, { date: todayStr, activeCount: 0, tag: 'Hoy' });
    map.set(tomorrowStr, { date: tomorrowStr, activeCount: 0, tag: 'Mañana' });
    for (const item of appointmentDatesSummary) {
      const existing = map.get(item.date);
      map.set(item.date, {
        date: item.date,
        activeCount: item.activeCount,
        tag: existing?.tag
      });
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [appointmentDatesSummary, todayStr, tomorrowStr]);

  const doctorResult = useMemo(
    () =>
      buildDoctorAgendaDispatches({
        doctors,
        appointments,
        selectedDates,
        clinicConfig,
        includeCancelled
      }),
    [doctors, appointments, selectedDates, clinicConfig, includeCancelled]
  );

  const patientResult = useMemo(
    () =>
      buildPatientReminderDispatches({
        appointments,
        patients,
        selectedDates,
        clinicConfig,
        includeCancelled
      }),
    [appointments, patients, selectedDates, clinicConfig, includeCancelled]
  );

  const checkedPatientItems = useMemo(
    () =>
      patientResult.items.filter(
        item => item.notifiable && !excludedAptIds.has(item.appointment.id)
      ),
    [patientResult.items, excludedAptIds]
  );

  const bulkPatientEmail = useMemo(
    () =>
      buildBulkPatientEmailPayload({
        items: checkedPatientItems,
        selectedDates,
        clinicConfig
      }),
    [checkedPatientItems, selectedDates, clinicConfig]
  );

  if (!isOpen) return null;

  const toggleDate = (dateStr: string) => {
    const clean = dateStr.trim();
    if (!clean) return;
    setSelectedDates(prev =>
      prev.includes(clean)
        ? prev.filter(d => d !== clean)
        : [...prev, clean].sort()
    );
  };

  const handleAddCustomDate = () => {
    if (!customDateInput) return;
    setSelectedDates(prev =>
      prev.includes(customDateInput) ? prev : [...prev, customDateInput].sort()
    );
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copiado al portapapeles`);
    } catch {
      showToast(`No se pudo copiar automáticamente; usa el envío directo`);
    }
  };

  // Doctor queues
  const waEligibleDoctors = doctorResult.dispatches.filter(d => d.hasPhone && d.waUrl);
  const nextUnsentDoctorWa = waEligibleDoctors.find(d => !waSentDoctorIds.has(d.doctor.id));
  const emailEligibleDoctors = doctorResult.dispatches.filter(d => d.hasEmail && d.mailtoUrl);
  const nextUnsentDoctorEmail = emailEligibleDoctors.find(
    d => !emailSentDoctorIds.has(d.doctor.id)
  );

  const handleSendNextDoctorWa = () => {
    if (!nextUnsentDoctorWa?.waUrl) return;
    window.open(nextUnsentDoctorWa.waUrl, '_blank', 'noopener,noreferrer');
    setWaSentDoctorIds(prev => new Set(prev).add(nextUnsentDoctorWa.doctor.id));
    showToast(`WhatsApp abierto para ${nextUnsentDoctorWa.doctor.name}`);
  };

  const handleSendNextDoctorEmail = () => {
    if (!nextUnsentDoctorEmail?.mailtoUrl) return;
    window.location.href = nextUnsentDoctorEmail.mailtoUrl;
    setEmailSentDoctorIds(prev => new Set(prev).add(nextUnsentDoctorEmail.doctor.id));
    showToast(`Correo preparado para ${nextUnsentDoctorEmail.doctor.name}`);
  };

  // Patient queues (strictly checked + selectedDates + notifiable)
  const waEligiblePatients = checkedPatientItems.filter(i => i.hasPhone && i.waUrl);
  const nextUnsentPatientWa = waEligiblePatients.find(
    i => !waSentAptIds.has(i.appointment.id)
  );
  const emailEligiblePatients = checkedPatientItems.filter(i => i.hasEmail && i.mailtoUrl);
  const nextUnsentPatientEmail = emailEligiblePatients.find(
    i => !emailSentAptIds.has(i.appointment.id)
  );

  const handleSendNextPatientWa = () => {
    if (!nextUnsentPatientWa?.waUrl) return;
    window.open(nextUnsentPatientWa.waUrl, '_blank', 'noopener,noreferrer');
    setWaSentAptIds(prev => new Set(prev).add(nextUnsentPatientWa.appointment.id));
    markAppointmentsWaSent([nextUnsentPatientWa.appointment.id]);
    showToast(`WhatsApp abierto para ${nextUnsentPatientWa.appointment.patientName}`);
  };

  const handleSendNextPatientEmail = () => {
    if (!nextUnsentPatientEmail?.mailtoUrl) return;
    window.location.href = nextUnsentPatientEmail.mailtoUrl;
    setEmailSentAptIds(prev => new Set(prev).add(nextUnsentPatientEmail.appointment.id));
    showToast(`Correo preparado para ${nextUnsentPatientEmail.appointment.patientName}`);
  };

  const handleMarkBulkEmailSent = () => {
    const idsWithEmail = emailEligiblePatients.map(i => i.appointment.id);
    setEmailSentAptIds(prev => {
      const next = new Set(prev);
      idsWithEmail.forEach(id => next.add(id));
      return next;
    });
    showToast(`Correo masivo BCC abierto para ${bulkPatientEmail.uniqueEmails.length} paciente(s)`);
  };

  const togglePatientSelection = (aptId: string) => {
    setExcludedAptIds(prev => {
      const next = new Set(prev);
      if (next.has(aptId)) {
        next.delete(aptId);
      } else {
        next.add(aptId);
      }
      return next;
    });
  };

  const selectAllPatients = () => setExcludedAptIds(new Set());
  const deselectAllPatients = () => {
    setExcludedAptIds(new Set(patientResult.items.map(i => i.appointment.id)));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Centro de Envío de Agenda por WhatsApp y Correo"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[var(--app-gradient-from)] to-[var(--app-gradient-to)] text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              {mode === 'doctors' ? (
                <Stethoscope className="w-5 h-5" />
              ) : (
                <Users className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold">
                {mode === 'doctors'
                  ? 'Enviar Agenda a Doctores (WhatsApp y Correo)'
                  : 'Envío Masivo a Pacientes (WhatsApp y Correo)'}
              </h3>
              <p className="text-xs text-white/85">
                Filtro estricto por día: solo se envían citas de los días que selecciones manualmente.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-1 rounded-xl bg-black/20 text-xs">
              <button
                type="button"
                onClick={() => setMode('doctors')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition ${
                  mode === 'doctors'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>Agenda a Doctores</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('patients')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition ${
                  mode === 'patients'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Masivo a Pacientes</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana de envío"
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict Date Selector Section */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
              <Calendar className="w-4 h-4 text-sky-600" />
              <span>1. Selecciona el / los día(s) exactos a enviar:</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCancelled}
                  onChange={e => setIncludeCancelled(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Incluir canceladas</span>
              </label>
              <button
                type="button"
                onClick={() => setSelectedDates([todayStr])}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400"
              >
                Solo Hoy
              </button>
              <button
                type="button"
                onClick={() => setSelectedDates([])}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-500 hover:text-rose-600"
              >
                Limpiar días
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {quickDateOptions.map(opt => {
              const isSelected = selectedDates.includes(opt.date);
              return (
                <button
                  key={opt.date}
                  type="button"
                  onClick={() => toggleDate(opt.date)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold border transition ${
                    isSelected
                      ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                  <span>
                    {opt.tag ? `${opt.tag} · ` : ''}
                    {formatSpanishDateShort(opt.date)}
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.activeCount} cita{opt.activeCount === 1 ? '' : 's'}
                  </span>
                </button>
              );
            })}

            <div className="flex items-center gap-1.5 ml-auto">
              <input
                type="date"
                aria-label="Seleccionar fecha específica para agregar"
                value={customDateInput}
                onChange={e => setCustomDateInput(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddCustomDate}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white font-semibold"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Agregar día</span>
              </button>
            </div>
          </div>

          {selectedDates.length === 0 ? (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Ningún día seleccionado. Selecciona al menos un día arriba para habilitar el envío por WhatsApp y Correo.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-sky-700 dark:text-sky-300">
                Días activos ({selectedDates.length}):
              </span>
              {selectedDates.map(d => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 font-semibold"
                >
                  {formatSpanishDateShort(d)}
                  <button
                    type="button"
                    onClick={() => toggleDate(d)}
                    aria-label={`Quitar fecha ${d}`}
                    className="hover:text-rose-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <span className="ml-auto font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                Citas en días seleccionados:{' '}
                {mode === 'doctors'
                  ? doctorResult.totalAppointments
                  : patientResult.totalAppointments}
              </span>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* MODE 1: DOCTORS */}
          {mode === 'doctors' && (
            <>
              {doctors.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                  <Stethoscope className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                    No hay doctores registrados aún
                  </p>
                  <p className="text-slate-500">
                    Registra primero a los especialistas con su teléfono WhatsApp y correo electrónico en el módulo <strong>Doctores &amp; Liquidación</strong>.
                  </p>
                </div>
              ) : selectedDates.length === 0 ? null : doctorResult.dispatches.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                  <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                    Sin agendas médicas para {formatSelectedDatesLabel(selectedDates)}
                  </p>
                  <p className="text-slate-500">
                    Ningún doctor registrado tiene citas programadas en los días seleccionados. Selecciona otra fecha arriba.
                  </p>
                </div>
              ) : (
                <>
                  {/* Doctors Bulk Action Toolbar */}
                  <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {doctorResult.dispatches.length} doctor(es) con citas en los días seleccionados
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        Cada doctor recibe únicamente el detalle de sus pacientes para: {formatSelectedDatesLabel(selectedDates)}.
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!nextUnsentDoctorWa}
                        onClick={handleSendNextDoctorWa}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold shadow-xs transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          {nextUnsentDoctorWa
                            ? `Siguiente WhatsApp (${waSentDoctorIds.size}/${waEligibleDoctors.length})`
                            : waEligibleDoctors.length === 0
                              ? 'Sin teléfonos WA'
                              : `Todos enviados (${waEligibleDoctors.length}/${waEligibleDoctors.length}) ✓`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!nextUnsentDoctorEmail}
                        onClick={handleSendNextDoctorEmail}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-semibold shadow-xs transition"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>
                          {nextUnsentDoctorEmail
                            ? `Siguiente Correo (${emailSentDoctorIds.size}/${emailEligibleDoctors.length})`
                            : emailEligibleDoctors.length === 0
                              ? 'Sin correos'
                              : `Correos listos (${emailEligibleDoctors.length}/${emailEligibleDoctors.length}) ✓`}
                        </span>
                      </button>

                      {doctorResult.bulkMailtoUrl && (
                        <a
                          href={doctorResult.bulkMailtoUrl}
                          onClick={() =>
                            showToast(
                              `Correo grupal BCC preparado para ${doctorResult.uniqueDoctorEmails.length} doctor(es)`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 font-semibold hover:bg-sky-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Correo Grupal BCC ({doctorResult.uniqueDoctorEmails.length})</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Individual Doctor Cards */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {doctorResult.dispatches.map(item => {
                      const waSent = waSentDoctorIds.has(item.doctor.id);
                      const emailSent = emailSentDoctorIds.has(item.doctor.id);
                      return (
                        <div
                          key={item.doctor.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-xs flex flex-col"
                        >
                          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                                <Stethoscope className="w-4 h-4 text-sky-600" />
                                <span>{item.doctor.name}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {item.doctor.specialty} ·{' '}
                                <strong className="text-sky-700 dark:text-sky-300">
                                  {item.appointmentCount} cita{item.appointmentCount === 1 ? '' : 's'}
                                </strong>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                                <span
                                  className={`px-2 py-0.5 rounded font-medium ${
                                    item.hasPhone
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                  }`}
                                >
                                  WA: {item.hasPhone ? item.displayPhone : 'Sin teléfono'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded font-medium ${
                                    item.hasEmail
                                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                  }`}
                                >
                                  Correo: {item.hasEmail ? item.email : 'Sin correo'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1">
                              {waSent && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> WA Enviado
                                </span>
                              )}
                              {emailSent && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> Correo
                                </span>
                              )}
                            </div>
                          </div>

                          <pre className="p-3 text-[11px] font-sans whitespace-pre-wrap text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 max-h-44 overflow-y-auto flex-1">
                            {item.whatsappMessage}
                          </pre>

                          <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                            {item.waUrl ? (
                              <a
                                href={item.waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  setWaSentDoctorIds(prev => new Set(prev).add(item.doctor.id))
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Enviar WhatsApp</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 font-semibold">
                                Sin WhatsApp
                              </span>
                            )}

                            {item.mailtoUrl ? (
                              <a
                                href={item.mailtoUrl}
                                onClick={() =>
                                  setEmailSentDoctorIds(prev => new Set(prev).add(item.doctor.id))
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold transition"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Enviar Correo</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 font-semibold">
                                Sin Correo
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(item.whatsappMessage, `Agenda de ${item.doctor.name}`)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-sky-400 ml-auto"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {selectedDates.length > 0 && doctorResult.unassignedAppointments.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px]">
                  <strong>Citas sin doctor coincidente ({doctorResult.unassignedAppointments.length}):</strong>{' '}
                  {doctorResult.unassignedAppointments
                    .map(a => `${a.time} ${a.patientName} (${a.dentistName})`)
                    .join(' · ')}
                </div>
              )}

              {selectedDates.length > 0 && doctorResult.doctorsWithoutAppointments.length > 0 && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Doctores sin citas en los días seleccionados:{' '}
                  {doctorResult.doctorsWithoutAppointments.map(d => d.name).join(', ')}
                </div>
              )}
            </>
          )}

          {/* MODE 2: MASS PATIENTS */}
          {mode === 'patients' && (
            <>
              {selectedDates.length === 0 ? null : patientResult.items.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                    No hay pacientes citados para {formatSelectedDatesLabel(selectedDates)}
                  </p>
                  <p className="text-slate-500">
                    Agrega o selecciona otro día con citas arriba para preparar el envío masivo por WhatsApp y Correo.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mass Patient Dispatch Controls */}
                  <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-sm">
                          {checkedPatientItems.length} de {patientResult.notifiableCount} paciente(s) seleccionado(s) para envío
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          Con WhatsApp válido: <strong>{waEligiblePatients.length}</strong> · Con Correo válido:{' '}
                          <strong>{bulkPatientEmail.uniqueEmails.length}</strong>
                          {patientResult.blockedCount > 0 && (
                            <span className="text-rose-600 ml-2">
                              · {patientResult.blockedCount} bloqueado(s) por inactivo/fallecido
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={selectAllPatients}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Marcar todos
                        </button>
                        <button
                          type="button"
                          onClick={deselectAllPatients}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-500"
                        >
                          Desmarcar
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {/* Mass WhatsApp Stepper */}
                      <button
                        type="button"
                        disabled={!nextUnsentPatientWa}
                        onClick={handleSendNextPatientWa}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold shadow-xs transition"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>
                          {nextUnsentPatientWa
                            ? `Enviar WhatsApp Masivo (${waSentAptIds.size}/${waEligiblePatients.length} · Siguiente: ${nextUnsentPatientWa.appointment.patientName.split(' ')[0]})`
                            : waEligiblePatients.length === 0
                              ? 'Sin WhatsApp disponibles'
                              : `WhatsApp Masivo Completado (${waEligiblePatients.length}/${waEligiblePatients.length}) ✓`}
                        </span>
                      </button>

                      {/* Mass Email BCC */}
                      {bulkPatientEmail.mailtoUrl ? (
                        <a
                          href={bulkPatientEmail.mailtoUrl}
                          onClick={handleMarkBulkEmailSent}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold shadow-xs transition"
                        >
                          <Mail className="w-4 h-4" />
                          <span>
                            Enviar Correo Masivo BCC ({bulkPatientEmail.uniqueEmails.length})
                          </span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 font-semibold">
                          <Mail className="w-4 h-4" />
                          <span>Sin correos en días seleccionados</span>
                        </span>
                      )}

                      {/* Sequential Personalized Email */}
                      <button
                        type="button"
                        disabled={!nextUnsentPatientEmail}
                        onClick={handleSendNextPatientEmail}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 font-semibold hover:bg-sky-50 disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {nextUnsentPatientEmail
                            ? `Correo Individual 1 a 1 (${emailSentAptIds.size}/${emailEligiblePatients.length})`
                            : 'Correos 1 a 1 al día'}
                        </span>
                      </button>

                      {bulkPatientEmail.uniqueEmails.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              bulkPatientEmail.uniqueEmails.join(', '),
                              'Lista de correos'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-sky-400"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar Correos</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Recipients List strictly for Selected Dates */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2.5 px-3 w-8">Sel</th>
                          <th className="py-2.5 px-3">Día y Hora</th>
                          <th className="py-2.5 px-3">Paciente</th>
                          <th className="py-2.5 px-3">WhatsApp / Correo</th>
                          <th className="py-2.5 px-3">Cita</th>
                          <th className="py-2.5 px-3 text-right">Envío Individual</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {patientResult.items.map(item => {
                          const apt = item.appointment;
                          const isChecked =
                            item.notifiable && !excludedAptIds.has(apt.id);
                          const isWaDone = waSentAptIds.has(apt.id) || apt.waReminderSent;
                          const isEmailDone = emailSentAptIds.has(apt.id);

                          return (
                            <tr
                              key={apt.id}
                              className={`${
                                !item.notifiable
                                  ? 'bg-rose-50/40 dark:bg-rose-950/10 opacity-75'
                                  : isChecked
                                    ? 'bg-white dark:bg-slate-900'
                                    : 'bg-slate-50/60 dark:bg-slate-900/40 opacity-65'
                              }`}
                            >
                              <td className="py-3 px-3 align-top">
                                <input
                                  type="checkbox"
                                  disabled={!item.notifiable}
                                  checked={isChecked}
                                  onChange={() => togglePatientSelection(apt.id)}
                                  aria-label={`Seleccionar a ${apt.patientName}`}
                                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                />
                              </td>
                              <td className="py-3 px-3 align-top whitespace-nowrap font-mono">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {formatSpanishDateShort(apt.date)}
                                </div>
                                <div className="text-sky-600 font-bold">{apt.time}</div>
                              </td>
                              <td className="py-3 px-3 align-top">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {apt.patientName}
                                </div>
                                {!item.notifiable && (
                                  <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                    <Ban className="w-3 h-3" /> {item.blockedReason}
                                  </span>
                                )}
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {isWaDone && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                      <CheckCircle2 className="w-3 h-3" /> WA Enviado
                                    </span>
                                  )}
                                  {isEmailDone && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                                      <CheckCircle2 className="w-3 h-3" /> Correo
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 align-top space-y-1 text-[11px]">
                                <div
                                  className={
                                    item.hasPhone
                                      ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                                      : 'text-rose-600'
                                  }
                                >
                                  WA: {item.hasPhone ? item.displayPhone : 'Sin teléfono'}
                                </div>
                                <div
                                  className={
                                    item.hasEmail
                                      ? 'text-sky-700 dark:text-sky-300 font-medium'
                                      : 'text-amber-600'
                                  }
                                >
                                  Correo: {item.hasEmail ? item.email : 'Sin correo'}
                                </div>
                              </td>
                              <td className="py-3 px-3 align-top text-[11px] text-slate-600 dark:text-slate-300">
                                <div className="font-semibold">{apt.treatmentType}</div>
                                <div>
                                  {apt.dentistName}
                                </div>
                              </td>
                              <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {item.waUrl ? (
                                    <a
                                      href={item.waUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => {
                                        setWaSentAptIds(prev => new Set(prev).add(apt.id));
                                        markAppointmentsWaSent([apt.id]);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      <span>WA</span>
                                    </a>
                                  ) : (
                                    <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                                      Sin WA
                                    </span>
                                  )}

                                  {item.mailtoUrl ? (
                                    <a
                                      href={item.mailtoUrl}
                                      onClick={() =>
                                        setEmailSentAptIds(prev => new Set(prev).add(apt.id))
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                                    >
                                      <Mail className="w-3.5 h-3.5" />
                                      <span>Correo</span>
                                    </a>
                                  ) : (
                                    <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                                      Sin Correo
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyToClipboard(
                                        item.whatsappMessage,
                                        `Mensaje de ${apt.patientName}`
                                      )
                                    }
                                    title="Copiar mensaje personalizado"
                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-600"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Solo se procesan WhatsApp y correos electrónicos correspondientes a los días seleccionados arriba.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
