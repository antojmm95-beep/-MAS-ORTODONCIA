/**
 * Coordinación mínima entre las escrituras en curso y la actualización en vivo.
 *
 * Si otro dispositivo cambia datos mientras este navegador tiene escrituras sin
 * confirmar, refrescar desde el servidor podría descartar esas ediciones. Este
 * contador permite posponer el refresco hasta que la cola local quede vacía.
 */
let pendingWrites = 0;
const idleListeners = new Set<() => void>();

export function beginWorkspaceWrite(): void {
  pendingWrites += 1;
}

export function endWorkspaceWrite(): void {
  if (pendingWrites > 0) pendingWrites -= 1;
  if (pendingWrites === 0) {
    const listeners = Array.from(idleListeners);
    idleListeners.clear();
    for (const listener of listeners) listener();
  }
}

export function hasPendingWrites(): boolean {
  return pendingWrites > 0;
}

/** Ejecuta `callback` cuando no quede ninguna escritura pendiente. */
export function runWhenIdle(callback: () => void): void {
  if (pendingWrites === 0) {
    callback();
    return;
  }
  idleListeners.add(callback);
}
