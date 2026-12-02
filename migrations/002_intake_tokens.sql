-- =============================================================================
-- Tokens de auto-registro de pacientes (kiosco QR)
-- El paciente anónimo solo puede INSERTAR una ficha con un token válido.
-- =============================================================================

CREATE TABLE IF NOT EXISTS intake_tokens (
  token        text PRIMARY KEY,
  clinic_id    text NOT NULL,
  template_id  text NOT NULL,
  patient_id   text,
  expires_at   timestamptz NOT NULL,
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS intake_tokens_clinic_idx
  ON intake_tokens (clinic_id, created_at DESC);
