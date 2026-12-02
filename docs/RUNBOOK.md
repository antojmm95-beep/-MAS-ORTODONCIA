# Runbook — `+ Ortodoncia` en producción

Operación del despliegue **PostgreSQL centralizado + RustFS (S3 compatible)**. La app es un
contenedor Node que sirve el SPA y la API; los datos clínicos y financieros
viven en PostgreSQL y los binarios (radiografías, firmas, audios, STL) en RustFS.

---

## 1. Arquitectura en una vista

```
Navegador ──HTTPS──> Caddy ──> app (Node 22) ──> postgres:16
                                     │
                                     └──────────> storage (RustFS, S3)
```

- **Fuente única de verdad:** PostgreSQL. El navegador solo guarda preferencias
  de interfaz (tema, modo oscuro).
- **Binarios:** bucket **privado** de RustFS; el navegador recibe URLs firmadas de
  corta duración y el servidor las re-firma en cada carga.
- **Fichero QR (kiosco):** endpoint público con token; **solo inserta**, nunca lee.

---

## 2. Primer despliegue

```bash
cp .env.example .env
# Edite .env y fije, como mínimo:
#   SESSION_SECRET   -> openssl rand -hex 32
#   POSTGRES_PASSWORD
#   S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY
#   DOMAIN (si usa Caddy)

docker compose up -d --build
docker compose logs -f app      # verifique "[migrate] ..." y "[storage] conectado"
```

En el primer arranque:

1. Se aplican las migraciones de `migrations/` (tabla `schema_migrations`).
2. La propia app crea el bucket privado en RustFS al arrancar.
3. Si existe `.data/users.json`, se importa a la tabla `users` **conservando los
   hashes scrypt**: las claves actuales siguen funcionando.
4. Sembrar catálogos base (una sola vez):

```bash
docker compose exec app npx tsx scripts/seed.ts
```

> `AUTO_MIGRATE=false` + `npm run db:migrate` es la alternativa si prefiere
> migrar en un paso de despliegue separado.

---

## 3. Guardar los datos existentes del navegador

Los datos que vivían en `localStorage` **no se migran solos**. La administradora
debe hacerlo desde **Configuración → Depuración & Respaldos → Migrar datos
heredados**:

1. **Detectar datos heredados** (muestra el conteo por colección).
2. **Simular importación** (dry-run; no escribe nada).
3. **Importar a PostgreSQL** (sube binarios a MinIO y limpia el navegador).

Es idempotente: repetirla no duplica registros.

---

## 4. Respaldo y restauración

```bash
./scripts/backup.sh                 # pg_dump + espejo del bucket -> backups/<fecha>.tar.gz
```

Copie el `.tar.gz` **fuera del servidor** (S3 externo, NAS). Verifique el
`.sha256` tras cada copia.

Restauración (probar **mensualmente** y documentar la fecha):

```bash
docker compose stop app
./scripts/restore.sh backups/20260101-020000.tar.gz
docker compose up -d app
```

Compruebe tras restaurar: login funcionando, un paciente con su radiografía
visible y el saldo coincidiendo con el ledger.

---

## 5. Rotación de secretos

| Secreto | Efecto al rotarlo | Procedimiento |
|---|---|---|
| `SESSION_SECRET` | Invalida todas las sesiones | Reemplazar en `.env` → `docker compose up -d app` |
| `POSTGRES_PASSWORD` | La app pierde acceso a la BD | `ALTER USER` en Postgres, actualizar `.env`, reiniciar |
| `S3_ACCESS_KEY_ID/SECRET` | La app pierde acceso al bucket | Crear credencial nueva en MinIO, actualizar `.env`, reiniciar |

`DEV`/`staging`: use un `.env` distinto y **otro bucket** para no mezclar datos.

---

## 6. Verificaciones de salud

```bash
curl -s localhost:3000/api/health    # {"ok":true,"storage":"s3","database":{"ok":true}}
docker compose ps                    # postgres/storage/app en "running (healthy)"
```

- **Disco:** alerte al 80 %. El consumo principal son las imágenes de MinIO.
- **Backups:** si `backups/` crece sin control, revise `BACKUP_RETENTION_DAYS`.

### pgAdmin (opcional, bajo demanda)

No arranca con `docker compose up -d`: está en el perfil `tools`.

```bash
docker compose --profile tools up -d pgadmin    # levantar
docker compose --profile tools stop pgadmin     # apagar al terminar
```

Escucha solo en `127.0.0.1:5050`. En el VPS, acceda por túnel SSH
(`ssh -L 5050:127.0.0.1:5050 deploy@TU_IP`) y abra `http://localhost:5050`.
Credenciales: `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` del `.env`; al registrar el
servidor use host `postgres`, puerto `5432`, base `mas_ortodoncia` y usuario
`mas_app`.

**Nunca abra el puerto 5050 en el firewall.** Tiene acceso total a la base.

---

## 7. Actualización de la aplicación

```bash
git pull
docker compose build app
docker compose up -d app       # las migraciones nuevas se aplican al arrancar
```

Si una migración falla, el contenedor no arranca (`AUTO_MIGRATE` lanza y aborta).
Lea `docker compose logs app`, corrija y reintente. Nunca edite una migración ya
aplicada: el runner detecta el checksum cambiado y se detiene — cree una nueva.

---

## 8. Diagnóstico rápido

| Síntoma | Causa probable | Acción |
|---|---|---|
| `Sin conexión al servidor` en la app | `app` caída o `DATABASE_URL` mal | `docker compose logs app`, `docker compose ps` |
| Las imágenes dan 404 | URL firmada expirada o bucket distinto | Recargar (se re-firma); revisar `S3_BUCKET` |
| `SESSION_SECRET es obligatorio en producción` | Falta en `.env` con `NODE_ENV=production` | Añadirlo y reiniciar |
| La importación heredada no envía nada | Sin sesión de administradora o servidor no `ready` | Iniciar sesión y comprobar `/api/health` |
| Saldo no cuadra | Cargos/pagos duplicados en datos antiguos | Revisar `charges` y `payments`; el índice único impide nuevos duplicados |

---

## 9. Multi-sede (futuro)

Cada usuario tiene `clinic_id` y todos sus datos se aíslan por esa columna
(cabecera de sesión, no del cliente). Para una segunda sede basta crear otra fila
en `clinics` y asignar `clinic_id` a sus usuarios.
