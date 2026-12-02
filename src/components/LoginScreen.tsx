import React, { useState } from 'react';
import { useDental } from '../context/DentalContext';
import { ClinicLogoMark } from './ClinicLogoMark';
import { CLINIC_BRAND_NAME } from '../utils/clinicBranding';
import { PASSWORD_MIN_LENGTH, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus
} from 'lucide-react';

export const LoginScreen: React.FC = () => {
  const {
    clinicConfig,
    authStatus,
    bootstrapAdminAccount,
    loginWithCredentials
  } = useDental();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isFirstRunSetup = !authStatus.loading && !authStatus.initialized && !authStatus.envPasscodeConfigured;

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password !== confirmPassword) {
      setErrorMsg('Las claves ingresadas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      await bootstrapAdminAccount({
        fullName: fullName.trim(),
        username: username.trim(),
        password
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar el registro inicial.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg('Por favor ingresa tu usuario y clave.');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithCredentials(username.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Usuario o clave incorrectos.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--app-canvas-bg)] dark:bg-[var(--app-canvas-dark)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden">
        {/* Top Clinic Header */}
        <div className="bg-gradient-to-r from-[#FFF3F7] via-[#F7F1FE] to-[#FFF3F7] dark:from-slate-800 dark:via-slate-800/80 dark:to-slate-800 border-b border-sky-200/60 dark:border-slate-800 px-6 py-6 text-center space-y-3">
          <div className="flex justify-center">
            <ClinicLogoMark
              logoUrl={clinicConfig.logoUrl}
              clinicName={clinicConfig.clinicName || CLINIC_BRAND_NAME}
              className="w-28 h-20 rounded-2xl shadow-xs bg-white/90 p-1.5"
            />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-wide text-slate-900 dark:text-white uppercase">
              {clinicConfig.clinicName || CLINIC_BRAND_NAME}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sistema Integral de Gestión Odontológica
            </p>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 dark:bg-slate-900/70 border border-sky-200 dark:border-slate-700 text-[11px] font-bold text-sky-700 dark:text-sky-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {isFirstRunSetup
                ? 'Configuración Inicial · Cuenta Administradora'
                : 'Acceso Seguro · Administradora, Doctores y Secretaria'}
            </span>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-6 sm:p-7 space-y-5">
          {authStatus.loading ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <div className="w-7 h-7 border-2 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p>Verificando estado de acceso...</p>
            </div>
          ) : isFirstRunSetup ? (
            <form onSubmit={handleBootstrapSubmit} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                <div className="font-bold text-sky-800 dark:text-sky-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Primer ingreso al sistema</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  Crea el usuario y clave de la <strong>Administradora principal</strong>. Una vez dentro, podrás crear las cuentas de <strong>Doctores</strong> y <strong>Secretaria</strong> en el módulo de Doctores.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Nombre de la Administradora *
                </span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Dra. María Fernanda"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Usuario de acceso *
                </span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. admin"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs font-mono outline-none focus:border-sky-500"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Clave (mínimo 12 caracteres) *
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                    aria-label="Mostrar u ocultar clave"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {PASSWORD_POLICY_HINT}
                </p>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Confirmar clave *
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{submitting ? 'Creando cuenta...' : 'Crear Administradora e Ingresar'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="text-center space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center justify-center gap-1.5">
                  <Lock className="w-4 h-4 text-sky-600" />
                  <span>Iniciar Sesión</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ingresa con tu usuario y clave asignados para abrir el sistema clínico.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">Usuario</span>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nombre de usuario"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs font-mono outline-none focus:border-sky-500"
                  />
                </div>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300">Clave</span>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                    aria-label="Mostrar u ocultar clave"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{submitting ? 'Verificando acceso...' : 'Entrar al Sistema'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
