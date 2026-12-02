#!/usr/bin/env bash
# =============================================================================
# Restauración de + Ortodoncia desde un respaldo de backup.sh
# =============================================================================
# Uso:
#   ./scripts/restore.sh backups/20260101-020000.tar.gz
#
# ADVERTENCIA: sobrescribe la base de datos y el bucket actuales.
# Detenga la app antes de ejecutarlo:  docker compose stop app
# =============================================================================
set -euo pipefail

ARCHIVE="${1:-}"
if [[ -z "${ARCHIVE}" || ! -f "${ARCHIVE}" ]]; then
  echo "Uso: $0 <ruta/al/respaldo.tar.gz>"
  exit 1
fi

POSTGRES_DB="${POSTGRES_DB:-mas_ortodoncia}"
POSTGRES_USER="${POSTGRES_USER:-mas_app}"
S3_BUCKET="${S3_BUCKET:-mas-ortodoncia}"

WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

echo "[restore] Extrayendo ${ARCHIVE}..."
tar -xzf "${ARCHIVE}" -C "${WORKDIR}"
CONTENT_DIR="$(find "${WORKDIR}" -mindepth 1 -maxdepth 1 -type d | head -n1)"

DUMP_FILE="$(find "${CONTENT_DIR}" -maxdepth 1 -name '*.dump' | head -n1)"
if [[ -z "${DUMP_FILE}" ]]; then
  echo "[restore] No se encontró un volcado .dump en el archivo."
  exit 1
fi

echo "[restore] Restaurando PostgreSQL (${POSTGRES_DB})..."
docker compose exec -T postgres \
  pg_restore -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists --no-owner \
  < "${DUMP_FILE}"

if [[ -d "${CONTENT_DIR}/minio" ]]; then
  echo "[restore] Restaurando objetos de MinIO (${S3_BUCKET})..."
  SNAPSHOT_DIR="$(find "${CONTENT_DIR}/minio" -mindepth 1 -maxdepth 1 -type d | head -n1)"
  if [[ -n "${SNAPSHOT_DIR}" ]]; then
    docker compose cp "${SNAPSHOT_DIR}" "minio:/data/restore-tmp"
    docker compose exec -T minio \
      sh -c "mc alias set local http://127.0.0.1:9000 \"\$MINIO_ROOT_USER\" \"\$MINIO_ROOT_PASSWORD\" >/dev/null && \
             mc mirror --overwrite /data/restore-tmp local/${S3_BUCKET} && \
             rm -rf /data/restore-tmp"
  fi
fi

echo "[restore] Restauración completa. Arranque la app: docker compose up -d app"
