-- =============================================================================
-- Límite de intentos de acceso
-- =============================================================================
-- El bloqueo vivía en un Map en memoria: reiniciar el contenedor borraba todos
-- los bloqueos y no servía con más de una réplica.
--
-- `key` tiene dos formas:
--   user:<usuario>  → fuerza bruta contra una cuenta
--   ip:<ip>         → password spraying (un intento por cuenta, muchas cuentas)
-- =============================================================================

CREATE TABLE IF NOT EXISTS login_attempts (
  key               text PRIMARY KEY,
  failed            integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  blocked_until     timestamptz,
  lockouts          integer NOT NULL DEFAULT 0 CHECK (lockouts >= 0),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_attempts_blocked_idx
  ON login_attempts (blocked_until);

CREATE INDEX IF NOT EXISTS login_attempts_window_idx
  ON login_attempts (window_started_at);
