/** Mínimo de longitud de clave. Debe coincidir con `authServer.ts` (servidor). */
export const PASSWORD_MIN_LENGTH = 12;

/**
 * Texto de ayuda para la interfaz.
 *
 * Vive en un módulo propio, sin imports de Node, para que el bundle del
 * navegador no arrastre `authServer.ts` (que usa `node:crypto` y `node:fs`).
 */
export const PASSWORD_POLICY_HINT =
  `Mínimo ${PASSWORD_MIN_LENGTH} caracteres, combinando al menos tres de: mayúsculas, minúsculas, números y símbolos.`;
