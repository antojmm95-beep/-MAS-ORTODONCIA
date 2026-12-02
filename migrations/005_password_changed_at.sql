-- =============================================================================
-- Cambio de clave propio del usuario
-- =============================================================================
-- Marca cuándo se estableció la clave actual. `requireAuth` compara el `iat`
-- del token contra este valor y rechaza los tokens emitidos antes del cambio,
-- que es cómo se cierran las demás sesiones sin mantener una lista de sesiones.
--
-- NULL = la clave nunca cambió: los tokens de cuentas existentes siguen
-- válidos, así que desplegar esto no expulsa a nadie.
-- =============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;
