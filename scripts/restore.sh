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

OBJECTS_TAR="${CONTENT_DIR}/storage-objects.tar.gz"
if [[ -f "${OBJECTS_TAR}" ]]; then
  echo "[restore] Restaurando objetos S3 en el volumen storage_data..."
  docker run --rm \
    -v "mas-ortodoncia_storage_data:/dst" \
    -v "$(cd "${CONTENT_DIR}" && pwd):/in:ro" \
    alpine:3 sh -c 'rm -rf /dst/* /dst/.[!.]* 2>/dev/null; tar -xzf /in/storage-objects.tar.gz -C /dst'
fi

echo "[restore] Restauración completa. Arranque la app: docker compose up -d app"
