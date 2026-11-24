import React, { useEffect, useMemo, useState } from 'react';
import { useDental } from '../context/DentalContext';
import { Appointment, AppointmentStatus } from '../types/dental';
import { generateDoctorICSContent, paginateList } from '../utils/dentalCalc';
import {
  buildWeekDays,
  formatSpanishDateShort,
  getAppointmentsForWeekSlot,
  shiftIsoDate
} from '../utils/agendaDispatch';
import { AgendaDispatchModal, AgendaDispatchMode } from './AgendaDispatchModal';
import {
  Calendar,
  Clock,
  Plus,
  MessageSquare,
  Filter,
  Phone,
  ExternalLink,
  Download,
  Lock,
  Trash2,
  Stethoscope,
  Users,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  RefreshCw,
  HelpCircle,
  UserCheck,
  XCircle,
  Ban
} from 'lucide-react';

interface AgendaViewProps {
  onOpenNewAppointment: () => void;
}

interface ContextMenuState {
  appointment: Appointment;
  x: number;
  y: number;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const AgendaView: React.FC<AgendaViewProps> = ({ onOpenNewAppointment }) => {
  const {
    appointments,
    updateAppointmentStatus,
    generateDirectWhatsAppUrl,
    setSelectedPatientId,
    setCurrentTab,
    syncAppointmentWithGoogleCalendar,
    doctors,
    blockedSlots,
    addBlockedSlot,
    removeBlockedSlot,
    clinicConfig,
    showToast
  } = useDental();

  const todayStr = getLocalTodayIso();

  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [viewMode, setViewMode] = useState<
    'semanal' | 'lista' | 'profesional' | 'mes' | 'bloqueos' | 'google_cal'
  >('semanal');
  const [listPage, setListPage] = useState<number>(1);
  const [selectedDoctor, setSelectedDoctor] = useState<string>('ALL');
  const [weekAnchorDate, setWeekAnchorDate] = useState<string>(todayStr);
  const [dispatchModalMode, setDispatchModalMode] = useState<AgendaDispatchMode | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Blocked slot creation state
  const [blkDate, setBlkDate] = useState(todayStr);
  const [blkStart, setBlkStart] = useState('12:30');
  const [blkEnd, setBlkEnd] = useState('13:30');
  const [blkReason, setBlkReason] = useState('Almuerzo / Esterilización');

  // Close right-click context menu on Escape or outside click / scroll
  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [contextMenu]);

  const filteredAppointments = useMemo(() => {
    return appointments.filter(apt => {
      if (selectedDoctor !== 'ALL') {
        const docNorm = selectedDoctor.replace(/^(dr\.?|dra\.?)\s+/i, '').trim().toLowerCase();
        const aptDocNorm = (apt.dentistName || '').replace(/^(dr\.?|dra\.?)\s+/i, '').trim().toLowerCase();
        if (apt.dentistName !== selectedDoctor && (!docNorm || !aptDocNorm.includes(docNorm))) {
          return false;
        }
      }
      if (statusFilter !== 'todos' && apt.status !== statusFilter) return false;
      return true;
    });
  }, [appointments, selectedDoctor, statusFilter]);

  const paginatedList = paginateList(filteredAppointments, listPage, 20);

  const weekDays = useMemo(
    () => buildWeekDays(weekAnchorDate, todayStr),
    [weekAnchorDate, todayStr]
  );

  const weekRangeLabel = useMemo(() => {
    if (weekDays.length < 7) return '';
    return `${formatSpanishDateShort(weekDays[0].date)} — ${formatSpanishDateShort(weekDays[6].date)}`;
  }, [weekDays]);

  const monthSummary = useMemo(() => {
    const [yStr, mStr] = (weekAnchorDate || todayStr).split('-');
    const year = Number(yStr) || 2026;
    const monthIdx = (Number(mStr) || 11) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    const firstDayOffset = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    return {
      year,
      monthNum: String(monthIdx + 1).padStart(2, '0'),
      label: `${monthNames[monthIdx] || 'Mes'} ${year}`,
      daysInMonth,
      firstDayOffset
    };
  }, [weekAnchorDate, todayStr]);

  const getStatusBadge = (status: AppointmentStatus) => {
    switch (status) {
      case 'reprogramado':
        return {
          label: 'Reprogramado',
          className:
            'text-amber-700 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800',
          cardClass:
            'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/80 dark:text-amber-200 dark:border-amber-700'
        };
      case 'no_confirmo':
        return {
          label: 'No confirmó',
          className:
            'text-orange-700 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800',
          cardClass:
            'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/80 dark:text-orange-200 dark:border-orange-700'
        };
      case 'cancelado_paciente':
        return {
          label: 'Cancelado por el paciente',
          className:
            'text-rose-700 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800',
          cardClass:
            'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/80 dark:text-rose-200 dark:border-rose-700'
        };
      case 'atendido':
        return {
          label: 'Atendido',
          className:
            'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800',
          cardClass:
            'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700'
        };
      case 'confirmada':
        return {
          label: 'Confirmada',
          className:
            'text-blue-700 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800',
          cardClass:
            'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/80 dark:text-blue-200 dark:border-blue-700'
        };
      case 'cancelada':
        return {
          label: 'Cancelada',
          className:
            'text-slate-500 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700',
          cardClass:
            'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        };
      default:
        return {
          label: 'Agendada',
          className:
            'text-slate-700 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700',
          cardClass:
            'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/80 dark:text-sky-200 dark:border-sky-700'
        };
    }
  };

  const handleOpenContextMenu = (e: React.MouseEvent, apt: Appointment) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 250;
    const menuHeight = 370;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuWidth - 12));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuHeight - 12));
    setContextMenu({ appointment: apt, x, y });
  };

  const handleContextStatusChange = (status: AppointmentStatus) => {
    if (!contextMenu) return;
    updateAppointmentStatus(contextMenu.appointment.id, status);
    setContextMenu(null);
  };

  const handleSendWaReminder = (apt: Appointment) => {
    const clinicLabel = clinicConfig.clinicName || '+ ORTODONCIA';
    const text = `¡Hola ${apt.patientName.split(' ')[0]}! 🦷 Te recordamos tu cita odontológica en ${clinicLabel} el ${apt.date} a las ${apt.time} con ${apt.dentistName} para ${apt.treatmentType}. Por favor indícanos si confirmas tu asistencia. ¡Te esperamos!`;
    const url = generateDirectWhatsAppUrl(apt.patientPhone, text);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleGoToPatientChart = (patientId: string) => {
    setSelectedPatientId(patientId);
    setCurrentTab('pacientes');
  };

  const timeSlots = [
    '07:00 a. m.', '07:30 a. m.',
    '08:00 a. m.', '08:30 a. m.',
    '09:00 a. m.', '09:30 a. m.',
    '10:00 a. m.', '10:30 a. m.',
    '11:00 a. m.', '11:30 a. m.',
    '12:00 p. m.', '12:30 p. m.',
    '01:00 p. m.', '01:30 p. m.',
    '02:00 p. m.', '02:30 p. m.',
    '03:00 p. m.', '03:30 p. m.',
    '04:00 p. m.', '04:30 p. m.',
    '05:00 p. m.', '05:30 p. m.'
  ];

  const activeDoctorLabel =
    selectedDoctor === 'ALL'
      ? `001 - ${clinicConfig.clinicName || '+ ORTODONCIA'}`
      : selectedDoctor;

  return (
    <div className="space-y-6">
      {/* Top Header & Clinic Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300 flex items-center justify-center font-bold">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Agenda Odontológica y Coordinación de Pacientes
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300 whitespace-nowrap">
                  Google Calendar Sync ✓
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Control de citas, confirmación de pacientes y coordinación clínica.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDispatchModalMode('doctors')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg transition border border-emerald-200 dark:border-emerald-800 whitespace-nowrap"
              title="Enviar agenda por WhatsApp y Correo a los doctores de los días seleccionados"
            >
              <Stethoscope className="w-4 h-4 text-emerald-600" />
              <span>Enviar Agenda a Doctores</span>
            </button>

            <button
              type="button"
              onClick={() => setDispatchModalMode('patients')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-300 rounded-lg transition border border-sky-200 dark:border-sky-800 whitespace-nowrap"
              title="Envío masivo por WhatsApp y Correo a pacientes de los días seleccionados"
            >
              <Users className="w-4 h-4 text-sky-600" />
              <span>Envío Masivo a Pacientes</span>
            </button>

            <button
              type="button"
              onClick={onOpenNewAppointment}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg shadow-xs transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>+ Agregar Cita</span>
            </button>
          </div>
        </div>

        {/* Top Toolbar: Doctor selector, View Mode */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Doctor(a):</span>
              <select
                value={selectedDoctor}
                onChange={e => {
                  setSelectedDoctor(e.target.value);
                  setListPage(1);
                }}
                aria-label="Filtrar agenda por doctor"
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg outline-none font-medium"
              >
                <option value="ALL">001 - {clinicConfig.clinicName || '+ ORTODONCIA'} (Todos)</option>
                {doctors.map((doc, idx) => (
                  <option key={doc.id} value={doc.name}>
                    {String(idx + 2).padStart(3, '0')} - {doc.name} ({doc.specialty})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'semanal', label: 'Semanal' },
                  { id: 'lista', label: 'Listado de Citas' },
                  { id: 'profesional', label: 'Por Profesional' },
                  { id: 'mes', label: 'Mes' },
                  { id: 'bloqueos', label: 'Bloqueos' },
                  { id: 'google_cal', label: 'Google Cal Doctor' }
                ] as const
              ).map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                    viewMode === m.id
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-sky-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Color Legend Strip */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Confirmada
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Reprogramado
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> No confirmó
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Atendido
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Cancelado por el paciente
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> WhatsApp Enviado
            </span>
          </div>
        </div>
      </div>

      {/* Status & Right-click Hint Filter Strip */}
      {(viewMode === 'semanal' || viewMode === 'lista' || viewMode === 'profesional' || viewMode === 'mes') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> Filtrar por Estado:
            </span>
            <select
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value);
                setListPage(1);
              }}
              aria-label="Filtrar citas por estado"
              className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg px-2.5 py-1.5 outline-none"
            >
              <option value="todos">Todos los Estados</option>
              <option value="agendada">Agendada</option>
              <option value="confirmada">Confirmada</option>
              <option value="no_confirmo">No confirmó</option>
              <option value="reprogramado">Reprogramado</option>
              <option value="atendido">Atendido</option>
              <option value="cancelado_paciente">Cancelado por el paciente</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-sky-500" />
            <span>
              <strong>Tip:</strong> Haz <strong>clic derecho</strong> sobre cualquier cita del calendario para marcarla como{' '}
              <strong>Confirmada</strong>, <strong>Reprogramado</strong> o <strong>No confirmó</strong>.
            </span>
          </div>
        </div>
      )}

      {/* VIEW MODE: Por Profesional */}
      {viewMode === 'profesional' && (
        doctors.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center text-xs text-slate-500">
            No hay doctores registrados aún. Agregue especialistas en el módulo{' '}
            <strong>Doctores &amp; Liquidación</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {doctors.map(doc => {
              const docLast = doc.name.split(' ').slice(-1)[0].toLowerCase();
              const docApts = filteredAppointments.filter(a =>
                a.dentistName.toLowerCase().includes(docLast)
              );
              return (
                <div
                  key={doc.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs"
                >
                  <div className="p-3.5 bg-sky-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Stethoscope className="w-4 h-4 text-sky-600" /> {doc.name}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {doc.specialty} · {docApts.length} cita{docApts.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="p-3 space-y-2">
                    {docApts.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-6 text-center">Agenda disponible</p>
                    ) : (
                      docApts.map(a => {
                        const badge = getStatusBadge(a.status);
                        return (
                          <div
                            key={a.id}
                            onContextMenu={e => handleOpenContextMenu(e, a)}
                            onClick={() => handleGoToPatientChart(a.patientId)}
                            title="Clic derecho para cambiar estado"
                            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-sky-400 cursor-pointer text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sky-600 tabular-nums">
                                {a.date} · {a.time}
                              </span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${badge.className}`}>
                                {badge.label}
                              </span>
                            </div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {a.patientName}
                            </div>
                            <div className="text-[11px] text-slate-500">{a.treatmentType}</div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* VIEW MODE: Mes */}
      {viewMode === 'mes' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Vista Mensual — {monthSummary.label}
              </h3>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDate(weekAnchorDate, -30))}
                aria-label="Mes anterior"
                className="p-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(todayStr)}
                className="px-2 py-0.5 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDate(weekAnchorDate, 30))}
                aria-label="Mes siguiente"
                className="p-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredAppointments.length} cita(s) programadas
            </span>
          </div>
          <div className="grid grid-cols-7 gap-2 text-xs">
            {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map(d => (
              <div key={d} className="text-center font-bold text-slate-500 py-1">
                {d}
              </div>
            ))}
            {Array.from({ length: monthSummary.firstDayOffset }, (_, idx) => (
              <div key={`pad-${idx}`} className="min-h-[82px] rounded-lg bg-slate-50/20 dark:bg-slate-900/20" />
            ))}
            {Array.from({ length: monthSummary.daysInMonth }, (_, idx) => {
              const dayNum = idx + 1;
              const dayStr = `${monthSummary.year}-${monthSummary.monthNum}-${String(dayNum).padStart(2, '0')}`;
              const dayApts = filteredAppointments
                .filter(a => a.date === dayStr)
                .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
              const isTodayCell = dayStr === todayStr;
              return (
                <div
                  key={dayNum}
                  className={`min-h-[82px] p-2 rounded-lg border ${
                    isTodayCell
                      ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span
                      className={`font-bold tabular-nums ${
                        isTodayCell ? 'text-sky-600' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {dayApts.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold tabular-nums">
                        {dayApts.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayApts.slice(0, 3).map(a => {
                      const badge = getStatusBadge(a.status);
                      return (
                        <div
                          key={a.id}
                          onContextMenu={e => handleOpenContextMenu(e, a)}
                          onClick={() => handleGoToPatientChart(a.patientId)}
                          title={`${a.patientName} (${badge.label}) — Clic derecho para cambiar estado`}
                          className={`px-1.5 py-0.5 rounded border text-[10px] truncate cursor-pointer ${badge.cardClass}`}
                        >
                          {a.time} {a.patientName.split(' ')[0]}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW MODE: Bloqueos Horarios */}
      {viewMode === 'bloqueos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={e => {
              e.preventDefault();
              addBlockedSlot({
                date: blkDate,
                startTime: blkStart,
                endTime: blkEnd,
                box: 'TODOS',
                reason: blkReason
              });
            }}
            className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-sky-600" /> Registrar Bloqueo (No Disponible)
            </h3>
            <div className="grid grid-cols-3 gap-3">
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Fecha
                <input
                  type="date"
                  value={blkDate}
                  onChange={e => setBlkDate(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Hora Inicio
                <input
                  type="time"
                  value={blkStart}
                  onChange={e => setBlkStart(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Hora Fin
                <input
                  type="time"
                  value={blkEnd}
                  onChange={e => setBlkEnd(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
            </div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300">
              Motivo del Bloqueo
              <input
                type="text"
                required
                value={blkReason}
                onChange={e => setBlkReason(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold"
            >
              Bloquear Franja Horaria
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Bloqueos Activos ({blockedSlots.length})
            </h3>
            {blockedSlots.map(b => (
              <div
                key={b.id}
                className="p-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {b.date} · {b.startTime} - {b.endTime}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">{b.reason}</div>
                </div>
                <button
                  type="button"
                  onClick={() => removeBlockedSlot(b.id)}
                  aria-label="Eliminar bloqueo"
                  className="p-1.5 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW MODE: Google Calendar por Doctor (.ics export) */}
      {viewMode === 'google_cal' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Exportar &amp; Sincronizar Google Calendar por Doctor (.ICS)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Descarga el calendario individual de cada odontólogo para importarlo en Google Calendar o Apple Calendar.
            </p>
          </div>
          {doctors.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              No hay doctores registrados para exportar calendarios .ICS. Agregue especialistas en{' '}
              <strong>Doctores &amp; Liquidación</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {doctors.map(doc => {
                const docLast = doc.name.split(' ').slice(-1)[0].toLowerCase();
                const docApts = appointments.filter(a =>
                  a.dentistName.toLowerCase().includes(docLast)
                );
                const handleDownloadIcs = () => {
                  const ics = generateDoctorICSContent(doc.name, clinicConfig.clinicName, docApts);
                  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `agenda-${docLast}.ics`;
                  a.click();
                  URL.revokeObjectURL(url);
                  showToast(`Archivo .ICS descargado para ${doc.name}`);
                };
                return (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{doc.name}</div>
                      <div className="text-slate-500">
                        {doc.specialty} · {docApts.length} cita(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadIcs}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> Descargar .ICS
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 1: Weekly Time Grid */}
      {viewMode === 'semanal' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 bg-gradient-to-r from-[var(--app-gradient-from)] to-[var(--app-gradient-to)] text-white flex flex-wrap justify-between items-center gap-2 text-xs font-semibold">
            <span>Agenda Semanal de: {activeDoctorLabel}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDate(weekAnchorDate, -7))}
                aria-label="Semana anterior"
                className="p-1 rounded bg-white/15 hover:bg-white/25 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(todayStr)}
                className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 transition"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDate(weekAnchorDate, 7))}
                aria-label="Semana siguiente"
                className="p-1 rounded bg-white/15 hover:bg-white/25 transition"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono ml-1">{weekRangeLabel}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                  <th className="py-2.5 px-3 w-28 text-center border-r border-slate-200 dark:border-slate-700 font-bold font-mono">
                    Hora
                  </th>
                  {weekDays.map(d => (
                    <th
                      key={d.date}
                      className={`py-2.5 px-2 text-center border-r border-slate-200 dark:border-slate-700 font-semibold min-w-[130px] ${
                        d.isToday
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold'
                          : ''
                      }`}
                    >
                      <div>{d.shortLabel}</div>
                      {d.isToday && <span className="text-[10px] text-sky-600 block">HOY</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {timeSlots.map((slot, sIdx) => {
                  const rawHour = parseInt(slot.slice(0, 2), 10);
                  const isPm = slot.includes('p. m.');
                  const hour24 = isPm && rawHour !== 12 ? rawHour + 12 : rawHour;
                  const slotMin = parseInt(slot.slice(3, 5), 10);

                  return (
                    <tr key={sIdx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      {/* Hour cell */}
                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 whitespace-nowrap text-[11px]">
                        {slot}
                      </td>

                      {/* Day Columns */}
                      {weekDays.map(day => {
                        const slotAppointments = getAppointmentsForWeekSlot(
                          filteredAppointments,
                          day.date,
                          hour24,
                          slotMin
                        );

                        return (
                          <td
                            key={day.date}
                            className={`p-1 border-r border-slate-200 dark:border-slate-800 h-11 align-top ${
                              day.isToday ? 'bg-sky-50/30 dark:bg-sky-950/20' : ''
                            }`}
                          >
                            <div className="space-y-1">
                              {slotAppointments.map(apt => {
                                const badge = getStatusBadge(apt.status);
                                return (
                                  <div
                                    key={apt.id}
                                    data-appointment-id={apt.id}
                                    onClick={() => handleGoToPatientChart(apt.patientId)}
                                    onContextMenu={e => handleOpenContextMenu(e, apt)}
                                    title={`${apt.patientName} (${badge.label}) — Clic derecho para cambiar estado`}
                                    className={`p-1.5 rounded-lg border text-[11px] cursor-pointer transition shadow-xs leading-tight select-none ${badge.cardClass}`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-bold truncate">{apt.patientName}</span>
                                      <span className="text-[9px] font-bold uppercase px-1 py-0.2 rounded bg-white/60 dark:bg-black/25 shrink-0">
                                        {badge.label}
                                      </span>
                                    </div>
                                    <div className="text-[10px] opacity-85 truncate mt-0.5">
                                      {apt.time} · {apt.treatmentType}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: Full Detailed Appointment List */}
      {viewMode === 'lista' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs">
            <span className="font-bold text-slate-900 dark:text-white">
              Listado Detallado de Citas ({filteredAppointments.length})
            </span>
            <span className="text-slate-400">
              Sincronización activa con Google Calendar y WhatsApp
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <th className="py-3 px-3 font-semibold">Fecha y Hora</th>
                  <th className="py-3 px-3 font-semibold">Paciente</th>
                  <th className="py-3 px-3 font-semibold">Tratamiento / Odontólogo</th>
                  <th className="py-3 px-3 font-semibold">Estado Clínico</th>
                  <th className="py-3 px-3 font-semibold text-right">Google Cal &amp; Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {paginatedList.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 italic">
                      No hay citas para los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  paginatedList.items.map(apt => {
                    const badge = getStatusBadge(apt.status);
                    return (
                      <tr
                        key={apt.id}
                        onContextMenu={e => handleOpenContextMenu(e, apt)}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {/* Fecha y Hora */}
                        <td className="py-3.5 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-sky-500" />
                            <span>{apt.date}</span>
                            <span className="text-sky-600">{apt.time}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5 font-normal">
                            {apt.durationMinutes} min
                          </span>
                        </td>

                        {/* Paciente */}
                        <td className="py-3.5 px-3">
                          <div
                            className="font-semibold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
                            onClick={() => handleGoToPatientChart(apt.patientId)}
                          >
                            {apt.patientName}
                          </div>
                          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{apt.patientPhone}</span>
                          </div>
                        </td>

                        {/* Tratamiento / Odontólogo */}
                        <td className="py-3.5 px-3 max-w-[260px]">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {apt.treatmentType}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {apt.dentistName}
                          </div>
                        </td>

                        {/* Estado */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <select
                            value={apt.status}
                            aria-label={`Estado de cita de ${apt.patientName}`}
                            onChange={e =>
                              updateAppointmentStatus(apt.id, e.target.value as AppointmentStatus)
                            }
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold outline-none cursor-pointer ${badge.className}`}
                          >
                            <option value="agendada">Agendada</option>
                            <option value="confirmada">Confirmada</option>
                            <option value="no_confirmo">No confirmó</option>
                            <option value="reprogramado">Reprogramado</option>
                            <option value="atendido">Atendido</option>
                            <option value="cancelado_paciente">Cancelado por el paciente</option>
                            <option value="cancelada">Cancelada</option>
                          </select>
                        </td>

                        {/* Google Calendar & Acciones */}
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => syncAppointmentWithGoogleCalendar(apt)}
                              title="Anclar y abrir en Google Calendar"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-lg transition border border-slate-300 dark:border-slate-700"
                            >
                              <span>📅 Google Cal</span>
                              <ExternalLink className="w-3 h-3 text-slate-500" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSendWaReminder(apt)}
                              title="Enviar recordatorio vía WhatsApp"
                              className="p-1.5 text-emerald-600 hover:text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg transition"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>

                            {apt.status !== 'atendido' && (
                              <button
                                type="button"
                                onClick={() => updateAppointmentStatus(apt.id, 'atendido')}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition"
                              >
                                Atendido
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {paginatedList.totalItems > 0 && (
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                Mostrando{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {paginatedList.startIndex}–{paginatedList.endIndex}
                </strong>{' '}
                de{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {paginatedList.totalItems}
                </strong>{' '}
                · Página {paginatedList.page} de {paginatedList.totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={paginatedList.page <= 1}
                  onClick={() => setListPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                </button>
                <button
                  type="button"
                  disabled={paginatedList.page >= paginatedList.totalPages}
                  onClick={() => setListPage(p => Math.min(paginatedList.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold disabled:opacity-40"
                >
                  Siguiente <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Right-Click Context Menu for Appointment Status */}
      {contextMenu && (
        <div
          role="menu"
          aria-label="Cambiar estado de cita"
          onClick={e => e.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 text-xs animate-in fade-in duration-100"
        >
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
            <div className="font-bold text-slate-900 dark:text-white truncate">
              {contextMenu.appointment.patientName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {contextMenu.appointment.date} · {contextMenu.appointment.time}
            </div>
          </div>

          <div className="px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Estado de confirmación
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('confirmada')}
            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold transition"
          >
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
            <span>Confirmada</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('reprogramado')}
            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold transition"
          >
            <RefreshCw className="w-4 h-4 text-amber-600" />
            <span>Reprogramado</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('no_confirmo')}
            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-semibold transition"
          >
            <HelpCircle className="w-4 h-4 text-orange-600" />
            <span>No confirmó</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('atendido')}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-medium"
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Atendido</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('agendada')}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
          >
            <Calendar className="w-3.5 h-3.5 text-sky-600" />
            <span>Agendada</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('cancelado_paciente')}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-medium"
          >
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>Cancelado por el paciente</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleContextStatusChange('cancelada')}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 font-medium"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>Cancelada</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleSendWaReminder(contextMenu.appointment);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-medium"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Enviar WhatsApp</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleGoToPatientChart(contextMenu.appointment.patientId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir Historia Clínica</span>
          </button>
        </div>
      )}

      <AgendaDispatchModal
        isOpen={dispatchModalMode !== null}
        initialMode={dispatchModalMode || 'doctors'}
        onClose={() => setDispatchModalMode(null)}
      />
    </div>
  );
};
