#!/usr/bin/env bash
# =============================================================================
# Respaldo de + Ortodoncia: PostgreSQL (pg_dump) + objetos de MinIO (mc mirror)
# =============================================================================
# Uso:
#   ./scripts/backup.sh                 # respaldo en ./backups/<fecha>/
#   BACKUP_RETENTION_DAYS=30 ./scripts/backup.sh
#
# Requisitos: docker compose en marcha (servicios `postgres` y `minio`).
# =============================================================================
set -euo pipefail

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
TARGET="${BACKUP_ROOT}/${STAMP}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

POSTGRES_DB="${POSTGRES_DB:-mas_ortodoncia}"
POSTGRES_USER="${POSTGRES_USER:-mas_app}"
S3_BUCKET="${S3_BUCKET:-mas-ortodoncia}"

mkdir -p "${TARGET}"

echo "[backup] Volcando PostgreSQL (${POSTGRES_DB})..."
docker compose exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --format=custom --no-owner \
  > "${TARGET}/postgres-${POSTGRES_DB}.dump"

echo "[backup] Espejando bucket MinIO (${S3_BUCKET})..."
docker compose exec -T minio \
  sh -c "mc alias set local http://127.0.0.1:9000 \"\$MINIO_ROOT_USER\" \"\$MINIO_ROOT_PASSWORD\" >/dev/null && \
         mc mirror --overwrite local/${S3_BUCKET} /data/backup-snapshot-${STAMP}"

docker compose cp \
  "minio:/data/backup-snapshot-${STAMP}" "${TARGET}/minio" >/dev/null

# Un solo tar para mover fuera del servidor con facilidad.
tar -czf "${TARGET}.tar.gz" -C "${BACKUP_ROOT}" "${STAMP}"
sha256sum "${TARGET}.tar.gz" > "${TARGET}.tar.gz.sha256"

# Limpieza de respaldos vencidos.
find "${BACKUP_ROOT}" -maxdepth 1 -name '*.tar.gz' -mtime "+${RETENTION_DAYS}" -delete || true

echo "[backup] Listo: ${TARGET}.tar.gz"
echo "[backup] Copie ese archivo fuera del servidor (S3 externo, NAS o cinta)."
