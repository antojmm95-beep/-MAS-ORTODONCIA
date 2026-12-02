-- =============================================================================
-- + Ortodoncia — esquema inicial PostgreSQL
-- Se ejecuta automáticamente en el primer arranque del contenedor postgres.
-- También puede aplicarse con: npm run db:migrate
-- =============================================================================

CREATE TABLE IF NOT EXISTS clinics (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO clinics (id, name)
VALUES ('clinica-principal', '+ Ortodoncia')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id                  text PRIMARY KEY,
  clinic_id           text NOT NULL DEFAULT 'clinica-principal',
  username            text NOT NULL,
  normalized_username text NOT NULL,
  full_name           text NOT NULL,
  role                text NOT NULL,
  doctor_id           text,
  doctor_name         text,
  active              boolean NOT NULL DEFAULT true,
  salt                text NOT NULL,
  password_hash       text NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  last_login_at       timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS users_normalized_username_uq
  ON users (normalized_username);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti         text PRIMARY KEY,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_records (
  clinic_id   text NOT NULL,
  collection  text NOT NULL,
  record_id   text NOT NULL,
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  PRIMARY KEY (clinic_id, collection, record_id)
);

CREATE INDEX IF NOT EXISTS app_records_collection_idx
  ON app_records (clinic_id, collection, updated_at DESC);

-- Idempotencia estructural de la contabilidad: un cargo, pago o folio no puede
-- duplicarse aunque dos navegadores hagan doble clic al mismo tiempo.
CREATE UNIQUE INDEX IF NOT EXISTS app_records_charges_key_uq
  ON app_records ((data->>'key'))
  WHERE collection = 'charges' AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_records_payment_idempotency_uq
  ON app_records ((data->>'idempotencyKey'))
  WHERE collection = 'payments'
    AND deleted_at IS NULL
    AND data->>'idempotencyKey' IS NOT NULL
    AND data->>'idempotencyKey' <> '';

CREATE UNIQUE INDEX IF NOT EXISTS app_records_payment_treatment_uq
  ON app_records ((data->>'treatmentRefId'))
  WHERE collection = 'payments'
    AND deleted_at IS NULL
    AND data->>'treatmentRefId' IS NOT NULL
    AND data->>'treatmentRefId' <> '';

CREATE UNIQUE INDEX IF NOT EXISTS app_records_payment_receipt_uq
  ON app_records ((data->>'receiptNumber'))
  WHERE collection = 'payments' AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_records_invoice_number_uq
  ON app_records ((data->>'invoiceNumber'))
  WHERE collection = 'seniatInvoices' AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_records_invoice_control_uq
  ON app_records ((data->>'controlNumber'))
  WHERE collection = 'seniatInvoices' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS app_singletons (
  clinic_id   text NOT NULL,
  key         text NOT NULL,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, key)
);

CREATE TABLE IF NOT EXISTS folio_counters (
  clinic_id   text NOT NULL,
  prefix      text NOT NULL,
  sequence    bigint NOT NULL DEFAULT 0 CHECK (sequence >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, prefix)
);

CREATE TABLE IF NOT EXISTS file_objects (
  id            text PRIMARY KEY,
  clinic_id     text NOT NULL,
  patient_id    text,
  category      text,
  file_name     text,
  content_type  text NOT NULL,
  byte_size     bigint NOT NULL CHECK (byte_size >= 0),
  checksum      text NOT NULL,
  storage_key   text NOT NULL,
  storage_kind  text NOT NULL DEFAULT 's3',
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

CREATE INDEX IF NOT EXISTS file_objects_patient_idx
  ON file_objects (clinic_id, patient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id          bigserial PRIMARY KEY,
  clinic_id   text NOT NULL,
  user_id     text,
  action      text NOT NULL,
  entity      text,
  entity_id   text,
  detail      jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_clinic_idx
  ON audit_log (clinic_id, created_at DESC);
