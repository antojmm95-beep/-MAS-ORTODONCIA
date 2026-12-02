#!/usr/bin/env bash
# =============================================================================
# Respaldo de + Ortodoncia: PostgreSQL (pg_dump) + objetos S3 (volumen RustFS)
# =============================================================================
# Uso:
#   ./scripts/backup.sh                 # respaldo en ./backups/<fecha>/
#   BACKUP_RETENTION_DAYS=30 ./scripts/backup.sh
#
# Requisitos: docker compose en marcha (servicios `postgres` y `storage`).
#
# Los objetos viven en el volumen `storage_data`, cuyo contenido está en
# /data dentro del contenedor. Se copia con un contenedor auxiliar en lugar de
# usar `mc` (la imagen minio/mc ya no existe en Docker Hub).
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

echo "[backup] Copiando objetos S3 (${S3_BUCKET}) del volumen storage_data..."
# Contenedor efímero: monta el volumen en solo lectura y lo empaqueta.
docker run --rm \
  -v "mas-ortodoncia_storage_data:/src:ro" \
  -v "$(cd "${TARGET}" && pwd):/out" \
  alpine:3 sh -c 'cd /src && tar -czf /out/storage-objects.tar.gz .'

# Un solo tar para mover fuera del servidor con facilidad.
tar -czf "${TARGET}.tar.gz" -C "${BACKUP_ROOT}" "${STAMP}"
sha256sum "${TARGET}.tar.gz" > "${TARGET}.tar.gz.sha256"

# Limpieza de respaldos vencidos.
find "${BACKUP_ROOT}" -maxdepth 1 -name '*.tar.gz' -mtime "+${RETENTION_DAYS}" -delete || true

echo "[backup] Listo: ${TARGET}.tar.gz"
echo "[backup] Copie ese archivo fuera del servidor (S3 externo, NAS o cinta)."
