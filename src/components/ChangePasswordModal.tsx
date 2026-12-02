import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDental } from '../context/DentalContext';
import { PASSWORD_MIN_LENGTH, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';
import { AlertCircle, Eye, EyeOff, KeyRound, X } from 'lucide-react';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Cambio de clave del propio usuario. Exige la clave actual para que una sesión
 * olvidada abierta en otro equipo no pueda apropiarse de la cuenta.
 */
export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({ isOpen, onClose }) => {
  const { changeOwnPassword, currentUser } = useDental();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const reset = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setSubmitting(false);
    setErrorMsg(null);
    setDone(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  // Se cierra con Escape, como el resto de modales de la app.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (newPassword !== confirmPassword) {
      setErrorMsg('La clave nueva y su confirmación no coinciden.');
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMsg('La clave nueva debe ser distinta de la actual.');
      return;
    }

    setSubmitting(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setDone(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar la clave.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs outline-none focus:border-sky-500';

  const modal = (
    <div className="fixed inset-0 z-[60] flex items-start sm:items-center justify-center bg-slate-900/50 px-4 py-8 sm:py-10 overflow-y-auto print:hidden">
      <div className="w-full max-w-md my-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Cambiar mi clave</h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="px-5 py-6 space-y-4">
            <p className="text-xs text-slate-700 dark:text-slate-200">
              Clave actualizada. Las demás sesiones de{' '}
              <strong>{currentUser?.username}</strong> se cerraron; esta sigue activa.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
            >
              Entendido
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-5 py-4 space-y-3">
            {/*
              Campo oculto con el usuario de la sesión. El gestor de contraseñas
              del navegador empareja las credenciales por el `username` del
              formulario: sin esto, al guardar ofrece actualizar CUALQUIERA de
              las cuentas guardadas para el sitio (incluida la del otro usuario).
            */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={currentUser?.username || ''}
              readOnly
              hidden
            />
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300">Clave actual *</span>
              <div className="relative">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((p) => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  aria-label="Mostrar u ocultar claves"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300">Clave nueva *</span>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass.replace(' pr-10', '')}
              />
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {PASSWORD_POLICY_HINT}
              </span>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                Confirmar clave nueva *
              </span>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass.replace(' pr-10', '')}
              />
            </label>

            {errorMsg && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span className="text-[11px] leading-snug">{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {submitting ? 'Guardando…' : 'Cambiar clave'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  // Portal al <body>: el modal se monta desde el Header, que tiene
  // `backdrop-blur` y por tanto crea un bloque contenedor. Sin el portal,
  // `fixed inset-0` se anclaría al header y la ventana saldría pegada arriba.
  return createPortal(modal, document.body);
};
