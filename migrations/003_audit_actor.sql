-- =============================================================================
-- Autoría de los registros clínicos y financieros
-- =============================================================================
-- `app_records` solo tenía marcas de tiempo del servidor. Estas columnas
-- guardan quién creó, editó o borró cada registro. El actor sale siempre de la
-- sesión autenticada, nunca del cuerpo de la petición.
--
-- `audit_log` ya existía con `user_id`/`entity`/`entity_id`, pero el único
-- INSERT nunca los rellenaba. Los índices de abajo hacen consultable el
-- historial por usuario, por registro y por tipo de acción.
-- =============================================================================

ALTER TABLE app_records ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE app_records ADD COLUMN IF NOT EXISTS updated_by text;
ALTER TABLE app_records ADD COLUMN IF NOT EXISTS deleted_by text;

CREATE INDEX IF NOT EXISTS audit_log_user_idx
  ON audit_log (clinic_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_log_entity_idx
  ON audit_log (clinic_id, entity, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_log_action_idx
  ON audit_log (clinic_id, action, created_at DESC);
