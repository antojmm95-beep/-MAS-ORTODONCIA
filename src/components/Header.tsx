import React, { useState } from 'react';
import { useDental } from '../context/DentalContext';
import { ClinicLogoMark } from './ClinicLogoMark';
import { ChangePasswordModal } from './ChangePasswordModal';
import { CLINIC_BRAND_NAME } from '../utils/clinicBranding';
import { getUserRoleLabel } from '../utils/authRoles';
import { 
  Sun, 
  Moon, 
  Calendar, 
  Search,
  Printer,
  ArrowLeft,
  LogOut,
  KeyRound,
  ShieldCheck
} from 'lucide-react';

interface HeaderProps {
  onOpenNewAppointment: () => void;
  onOpenNewPatient: () => void;
  onOpenPatientSearch: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenNewAppointment, onOpenNewPatient: _onOpenNewPatient, onOpenPatientSearch }) => {
  const { 
    isDarkMode, 
    toggleDarkMode, 
    selectedPatient,
    patients,
    setSelectedPatientId,
    currentTab,
    setCurrentTab,
    rates,
    syncExchangeRatesNow,
    isSyncingRates,
    clinicConfig,
    currentUser,
    logoutSession
  } = useDental();

  const [showPasswordModal, setShowPasswordModal] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-[var(--app-chrome-surface-dark)]/95 backdrop-blur-xs border-b border-sky-200/70 dark:border-sky-900/40 transition-colors print:hidden">
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3">
        
        {/* Zone 1: Wordmark */}
        <div 
          onClick={() => setCurrentTab('inicio')}
          className="flex items-center gap-3 shrink-0 cursor-pointer group"
          title={`Ir a Inicio - ${clinicConfig.clinicName || CLINIC_BRAND_NAME}`}
        >
          <ClinicLogoMark
            logoUrl={clinicConfig.logoUrl}
            clinicName={clinicConfig.clinicName || CLINIC_BRAND_NAME}
            className="h-10 w-16"
          />
          <div>
            <span className="font-display text-base font-bold tracking-tight text-sky-900 dark:text-sky-100 whitespace-nowrap block leading-none group-hover:text-sky-600 transition uppercase">
              {clinicConfig.clinicName || CLINIC_BRAND_NAME}
            </span>
            <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-medium tracking-wide uppercase font-mono tabular-nums">
              <span>
                USD {rates.usdBcv.toFixed(2)} · EUR {rates.eurBcv.toFixed(2)} · BINANCE {rates.binanceUsdt.toFixed(2)} Bs
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  syncExchangeRatesNow(false);
                }}
                disabled={isSyncingRates}
                title="Sincronizar tasas USD BCV, EUR BCV y Binance"
                className="text-sky-600 hover:text-sky-700 dark:text-sky-300 font-sans font-bold underline disabled:opacity-50"
              >
                {isSyncingRates ? 'Sincronizando...' : 'Sync'}
              </button>
            </div>
          </div>
        </div>

        {/* Zone 2: Patient Context (Hidden on main dashboard 'inicio' until user selects a patient) */}
        {currentTab !== 'inicio' ? (
          <div className="hidden md:flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400 text-[11px]">Paciente activo:</span>
              <select
                value={selectedPatient?.id || ''}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                disabled={patients.length === 0}
                aria-label="Seleccionar paciente activo"
                className="bg-sky-50/70 dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl px-2.5 py-1 text-xs outline-none font-medium focus:border-sky-500 max-w-[190px] disabled:opacity-60"
              >
                {patients.length === 0 ? (
                  <option value="">Sin pacientes registrados</option>
                ) : (
                  patients.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.patientInactive ? (p.inactiveReason === 'fallecimiento' ? ' (Fallecido)' : ' (Inactivo)') : ''}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={onOpenPatientSearch}
                className="p-1 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 transition border border-sky-200 dark:border-sky-800 flex items-center gap-1 text-[11px] font-semibold px-2.5"
                title="Búsqueda avanzada de paciente"
              >
                <Search className="w-3 h-3" />
                <span className="hidden xl:inline">Buscar</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="hidden md:flex items-center text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            <span>Panel Principal · Seleccione un módulo o paciente para iniciar</span>
          </div>
        )}

        {/* Zone 3: Quick Action, Return Home, Print & Theme Switch */}
        <div className="flex items-center gap-2 shrink-0">
          {currentTab !== 'inicio' && (
            <button
              type="button"
              onClick={() => setCurrentTab('inicio')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-sky-50 hover:bg-sky-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-sky-200/70 dark:border-slate-700 rounded-xl transition whitespace-nowrap"
              title="Volver al Panel Principal (Inicio)"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
              <span>Inicio</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewAppointment}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition shadow-xs whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>+ Cita</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Imprimir o Exportar PDF"
            title="Imprimir / Exportar PDF"
            className="p-2 text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 transition"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={isDarkMode ? 'Activar modo día' : 'Activar modo oscuro'}
            className="p-2 text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-200 rounded-xl hover:bg-sky-50 dark:hover:bg-slate-800 transition"
            title={isDarkMode ? 'Modo Día' : 'Modo Oscuro'}
          >
            {isDarkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-500" />}
          </button>

          {currentUser && (
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-slate-200 dark:border-slate-700">
              <div
                className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-slate-800 border border-sky-200/70 dark:border-slate-700 text-[11px]"
                title={`Usuario conectado: ${currentUser.username}`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300 shrink-0" />
                <span className="font-bold text-slate-800 dark:text-slate-100 max-w-[120px] truncate">
                  {currentUser.fullName}
                </span>
                <span className="text-[10px] font-bold text-sky-700 dark:text-sky-300">
                  · {getUserRoleLabel(currentUser.role)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                aria-label="Cambiar mi clave"
                title="Cambiar mi clave"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/50 border border-sky-200 dark:border-sky-800 rounded-xl transition whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Mi clave</span>
              </button>
              <button
                type="button"
                onClick={logoutSession}
                aria-label="Cerrar sesión"
                title={`Cerrar sesión (${currentUser.fullName})`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 rounded-xl transition whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          )}
        </div>

      </div>

      <ChangePasswordModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />
    </header>
  );
};
