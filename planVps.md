# Plan de Producción — VPS + Docker + PostgreSQL

**Estado:** este documento describe la arquitectura **ya implementada** en el
repositorio. Los pasos operativos concretos están en [`vps.md`](./vps.md); este
archivo explica el diseño y el porqué de cada decisión.

> **Nota histórica.** Una versión anterior de este documento proponía migrar a
> **Fastify + Kysely** y convertir las 32 colecciones en tablas tipadas con
> columnas por entidad. **Eso no se hizo y no se va a hacer.** El backend está
> sobre Express 4 + `pg` con un modelo documental (ver §4). Si alguien lee el
> historial de git y ve esa propuesta, este es el estado real.

---

## 1. Arquitectura implementada

```
                 Internet (HTTPS)                     ← solo con dominio
                        │
           ┌────────────▼─────────────┐
           │  Caddy 2 (perfil `tls`)  │
           └────────────┬─────────────┘
                        │ red interna Docker
           ┌────────────▼─────────────────────┐
           │  app — Express 4 + tsx (Node 22) │  SPA (Vite) + /api/*
           └────────────┬─────────────────────┘
                        │
        ┌───────────────┴───────────────┐
        │                               │
┌───────▼────────┐            ┌─────────▼──────────┐
│  postgres:16   │            │  storage (RustFS)  │
│  datos + ledger│            │  binarios privados │
└────────────────┘            └────────────────────┘
```

Componentes en `docker-compose.yml`:

| Servicio | Imagen | Puertos | Perfil | Función |
|---|---|---|---|---|
| `app` | build local (`Dockerfile`) | `${APP_BIND_IP}:${APP_PORT}` | — | SPA + API |
| `postgres` | `postgres:16-alpine` | ninguno | — | Datos clínicos y contables |
| `storage` | `rustfs/rustfs` | ninguno | — | Almacenamiento S3 privado |
| `caddy` | `caddy:2-alpine` | 80, 443 | `tls` | HTTPS automático |
| `pgadmin` | `dpage/pgadmin4:8` | `127.0.0.1:5050` | `tools` | Administración visual de la BD |

**Solo Caddy publica puertos al exterior**, y solo si se levanta con
`--profile tls`. Postgres y storage nunca salen de la red interna.

### Por qué RustFS y no MinIO

MinIO **retiró sus imágenes de Docker Hub** (`minio/minio` y `minio/mc` dejan de
existir; `quay.io/minio/*` exige autenticación). Un `docker compose up` en un
VPS limpio fallaba con `pull access denied`. RustFS es compatible con la API S3
al 100 %, se descarga libremente y la app no necesitó cambios de código: solo el
endpoint.

El bucket lo crea la propia app al arrancar (`HeadBucket` → `CreateBucket`), así
que se eliminó el contenedor de inicialización que usaba `mc`.

### Dos escenarios de despliegue

| | Sin dominio (pruebas) | Con dominio (producción) |
|---|---|---|
| Comando | `docker compose up -d` | `docker compose --profile tls up -d` |
| Acceso | `http://IP:3000` | `https://dominio` |
| Cifrado | ❌ HTTP plano | ✅ TLS |

Sin dominio, Caddy no sirve: **Let's Encrypt no emite certificados para IPs**.
La app se expone con `APP_BIND_IP=0.0.0.0`, y conviene saber que la clave viaja
sin cifrar. Para pruebas es aceptable; para datos de pacientes, no.

---

## 2. Modelo de datos: documental, no relacional

Esta es la diferencia más importante respecto al plan original.

**No hay tablas por entidad.** Cada registro de dominio es una fila JSONB:

```sql
app_records (clinic_id, collection, record_id, data jsonb,
             created_by, updated_by, deleted_by,
             created_at, updated_at, deleted_at)
```

Una "colección" (`patients`, `payments`, `budgets`, …) es simplemente un valor de
la columna `collection`. Los singletons (`clinicConfig`, `rolePermissions`,
`odontograms`, `rates`) viven en `app_singletons (clinic_id, key, data jsonb)`.

### Por qué se mantuvo así

La app nació local-first con 32 colecciones en `localStorage`. Migrarla a tablas
tipadas habría exigido reescribir todo el dominio, los 37 componentes y los
cálculos. El modelo documental permitió centralizar en PostgreSQL sin tocar la
lógica de negocio, y sigue siendo válido: el volumen de una clínica es pequeño y
las consultas son "trae todo el workspace".

### Lo que sí es relacional

Donde la integridad importa, hay tablas de verdad:

| Tabla | Propósito |
|---|---|
| `users` | Credenciales con hash scrypt, rol, `clinic_id`, `password_changed_at` |
| `revoked_tokens` | Revocación de sesión persistente (sobrevive reinicios) |
| `login_attempts` | Límite de intentos por cuenta e IP, con backoff |
| `folio_counters` | Correlativos que solo avanzan (`GREATEST`) |
| `file_objects` | Metadatos de binarios (`created_by`, checksum, clave en el storage) |
| `audit_log` | Historial: quién creó/editó/borró/cobró, con `user_id`, `entity`, `entity_id` |
| `intake_tokens` | Tokens del kiosco QR, con `created_by` real |
| `schema_migrations` | Checksum de cada migración aplicada |

Índices únicos parciales sobre `data->>'…'` garantizan idempotencia estructural
en `charges` (`key`), `payments` (`idempotencyKey`, `treatmentRefId`,
`receiptNumber`) y `seniatInvoices` (`invoiceNumber`, `controlNumber`).

---

## 3. Dinero: ledger idempotente

`patients.balance` **no** es un campo editable: se deriva de
`Σ charges − Σ payments` (`src/utils/patientBalances.ts`).

Consecuencia: dos dispositivos que cobran a la vez no se pisan, porque no
escriben un saldo — insertan movimientos. Los índices únicos impiden el doble
cobro incluso con doble clic simultáneo.

Folios: el cliente los reserva y el servidor hace merge monotónico
(`GREATEST`), de modo que un folio nunca retrocede aunque se borre el último
documento.

---

## 4. Seguridad implementada

| Medida | Dónde | Estado |
|---|---|---|
| Hash scrypt (`N=16384, r=8, p=1`, salt 16 B) | `authServer.ts` | ✅ |
| Tokens HMAC-SHA256 con `jti`/`exp` | `authServer.ts` | ✅ |
| Revocación persistente de sesión | `revoked_tokens` | ✅ |
| Límite de intentos: 5/cuenta y 20/IP por 15 min, backoff 15→30→60 min | `loginThrottle.ts` | ✅ |
| Política de claves: 12+ chars, 3 clases, diccionario y nombres | `authServer.ts` | ✅ |
| Cambio de clave propio, con revocación de sesiones vía `password_changed_at` | `server.ts` | ✅ |
| Autorización de escritura por rol en el servidor | `permissions.ts` | ✅ |
| Aislamiento por clínica desde la sesión, nunca desde un header | `requireAuth` | ✅ |
| Auditoría por registro (crear/editar/borrar/cobrar) | `audit_log` | ✅ |
| Cabeceras de seguridad + HSTS en producción | `server.ts` | ✅ |
| Bucket privado + URLs firmadas re-firmadas en cada carga | `fileUrls.ts` | ✅ |

**Modelo de permisos:** la matriz de 10 permisos × 3 roles se valida en el
**servidor** antes de aceptar una escritura (`src/server/permissions.ts`). Lista
blanca cerrada: una colección no mapeada se **deniega**. La administradora queda
exenta para no poder autobloquearse.

**Kiosco QR:** endpoint público con token que **solo inserta** una ficha
pendiente; nunca lee datos clínicos. Escritura de sistema exenta de la política
de permisos.

---

## 5. Despliegue

Resumen; el detalle paso a paso está en [`vps.md`](./vps.md).

1. VPS Ubuntu LTS, 2 vCPU / 4 GB / 80 GB.
2. SSH con clave, `PermitRootLogin no`, UFW (22/80/443), `fail2ban`,
   actualizaciones automáticas.
3. `git clone` en `/opt/ortodoncia`, `.env` con permisos `600`.
4. `docker compose up -d --build`.
5. `docker compose exec app npx tsx scripts/seed.ts`.
6. Crear la administradora desde la pantalla inicial.

### Requisitos del entorno que no son obvios

- **`tsx` debe estar en `dependencies`**, no en `devDependencies`: la imagen
  instala con `--omit=dev` y el `CMD` es `npx tsx server.ts`. Ya está corregido.
- **`scripts/` debe copiarse a la imagen** para que `db:seed` y `db:migrate`
  funcionen. Ya está en el `Dockerfile`.
- **`POSTGRES_PASSWORD` debe ser alfanumérica**: se interpola dentro de
  `DATABASE_URL` y caracteres como `@`, `:`, `/` o `#` rompen la URI.
- **`DATABASE_URL` y `S3_ENDPOINT` usan nombres de servicio** (`postgres`,
  `storage`), no `localhost`.
- **`ADMIN_PASSCODE` vacío** en producción salvo acceso de emergencia deseado:
  definirlo bloquea la creación del admin inicial desde la UI.

---

## 6. Operación

| Tarea | Comando |
|---|---|
| Estado | `docker compose ps` |
| Logs | `docker compose logs -f app` |
| Salud | `curl -s localhost:3000/api/health` |
| Respaldo | `./scripts/backup.sh` |
| Restauración | `./scripts/restore.sh backups/<fecha>.tar.gz` |
| Actualizar | `git pull && docker compose build app && docker compose up -d app` |

**Migraciones:** se aplican al arrancar (`AUTO_MIGRATE=true`) y fallan rápido.
Nunca se edita una migración ya aplicada: el runner compara checksums y aborta.

**Respaldos:** `pg_dump` + espejo del bucket en un `.tar.gz`. Deben salir del
servidor (S3 externo, NAS). La **restauración se prueba mensualmente** y se
documenta; un respaldo sin probar no es un respaldo.

---

## 7. Límites conocidos

Honestidad sobre lo que el sistema **no** hace hoy:

1. **Sin modo offline.** Si falla la red, el cliente reintenta 5 veces y avisa;
   el cambio queda solo en memoria. No hay caché ni cola persistida.
2. **Sin MFA.** Un usuario y una clave, nada más.
3. **Sin recuperación de clave sin sesión.** Si alguien la olvida, la
   administradora debe resetearla (y ese reset cierra sus sesiones).
4. **Un solo servidor = punto único de fallo.** Backups + runbook son la
   mitigación, no redundancia.
5. **`pendingCheckoutItems`** (cola hacia Caja) vive solo en memoria React.
6. **El respaldo JSON de la UI** exporta 5 de 32 colecciones; para respaldo real
   usar `scripts/backup.sh`.
7. **`audit_log` crece sin política de retención.** Revisar tamaño
   periódicamente.
8. **`clinics`** existe pero no se consulta: el multi-sede está preparado en el
   esquema (`clinic_id` en todo), no en la UI.

---

## 8. Riesgos y mitigación

| Riesgo | Severidad | Mitigación |
|---|---|---|
| Servidor sin mantenimiento | Alta | `unattended-upgrades`, alerta de disco, revisión mensual |
| Backup no probado | Alta | Restauración de prueba mensual documentada |
| Caída del único VPS | Media | Backups fuera del servidor + runbook de recuperación |
| Fuga de `.env` | Media | `chmod 600`, fuera de git, rotación documentada |
| Disco lleno por imágenes | Baja | Alerta al 80 %, monitoreo del volumen storage |
| Migración fallida en despliegue | Baja | Falla rápido y no arranca; logs claros; checksum impide editar |

---

## 9. Costes

| Ítem | Aproximado |
|---|---|
| VPS 4 GB / 2 vCPU / 80 GB | $12–24/mes |
| Storage externo para backups | $1–5/mes |
| Dominio | ~$12/año |

El coste real es el **tiempo de administración**. Si nadie va a mantener el
servidor con disciplina, esta opción es peor que un servicio gestionado aunque
sea más potente: el riesgo aquí es operativo, no técnico.

---

## 10. Verificación de un despliegue correcto

**Infraestructura**
1. `docker compose ps`: postgres y storage en `healthy`.
2. `https://dominio` con candado válido.
3. Logs con `[mode] datos: PostgreSQL · archivos: s3`.

**Seguridad**
1. Login correcto funciona; 5 fallos seguidos devuelven 429.
2. Una clave de menos de 12 caracteres se rechaza al crearla.
3. Un doctor recibe error del **servidor** al intentar escribir `payments`.
4. Cambiar la clave cierra las demás sesiones y mantiene la actual.
5. `Configuración → Auditoría` muestra quién hizo cada cambio.

**Datos**
1. Subir una imagen clínica, recargar y seguir viéndola (prueba el storage).
2. El saldo de un paciente coincide con `Σ cargos − Σ pagos`.
3. Borrar un pago: el siguiente folio no se repite.

**Continuidad**
1. Restaurar un backup en un entorno limpio.
2. Reiniciar el host: todo vuelve arriba solo (`restart: unless-stopped`).

---

## 11. Documentos relacionados

| Archivo | Contenido |
|---|---|
| [`vps.md`](./vps.md) | Guía de despliegue paso a paso |
| [`docs/RUNBOOK.md`](./docs/RUNBOOK.md) | Operación: respaldo, restauración, rotación de secretos, diagnóstico |
| [`arquitectura.md`](./arquitectura.md) | Detalle técnico del código |
| [`auditoria.md`](./auditoria.md) | Hallazgos de seguridad originales |
| [`planSupabase.md`](./planSupabase.md) | Alternativa gestionada (no implementada) |
