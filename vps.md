# Despliegue en VPS — paso a paso

Guía para dejar **+ Ortodoncia** funcionando en un VPS, con PostgreSQL y
almacenamiento S3 compatible (RustFS) en contenedores. Cubre **dos escenarios**:
pruebas sin dominio (HTTP) y producción con dominio (HTTPS). Todo verificado
contra el código real del repositorio.

Arquitectura con dominio:

```
Internet ──HTTPS(443)──> Caddy ──> app (Node 22) ──> postgres:16
                                       │
                                       └──────────> storage (RustFS, S3)
```

Sin dominio se omite Caddy y se entra directo a `app` por HTTP.

**PostgreSQL es la única fuente de verdad.** El navegador solo guarda el tema
oscuro. Los binarios (radiografías, firmas, STL) viven en el bucket privado de
RustFS, en el volumen `storage_data`.

---

## 0. Antes de empezar: qué necesitas

**Dos escenarios válidos.** Elige el tuyo antes de seguir.

| | Sin dominio (pruebas) | Con dominio (producción) |
|---|---|---|
| Acceso | `http://IP_DEL_VPS:3000` | `https://clinica.tudominio.com` |
| HTTPS | ❌ No (HTTP plano) | ✅ Caddy + Let's Encrypt |
| Servicios | `postgres`, `storage`, `app` | + `caddy` (perfil `tls`) |
| Válido para | probar, uso interno con red confiable | uso real con datos de pacientes |

> **Advertencia importante.** Sin HTTPS, la clave viaja **en claro** por la red.
> Cualquiera entre el navegador y el servidor puede leerla. Es aceptable para
> pruebas; **no** para datos clínicos reales. Si vas a usarlo con pacientes,
> consigue un dominio (cuesta ~$12/año) — cuesta menos que un incidente.

| Cosa | Detalle |
|---|---|
| VPS | 2 vCPU / 4 GB RAM / 80 GB SSD, Ubuntu 24.04 LTS |
| Dominio | opcional en pruebas; registro **A** apuntando al VPS en producción |
| Acceso | SSH con clave (no contraseña) |

Las imágenes son lo que más disco consume; 80 GB dan para bastante, pero
monitorízalo.

> **No uses `docker-compose.dev.yml` en producción.** Publica los puertos de
> PostgreSQL y del almacenamiento en `127.0.0.1`; en el VPS no hace falta.

---

## 1. Estado del repositorio (ya corregido)

Tres cosas impedían el despliegue. **Ya están aplicadas en el código**; se
documentan aquí para que sepas qué mirar si algo falla, y para que no las
deshagas.

### 1.1 `tsx` está en `dependencies` ✅

El `Dockerfile` de producción instala con `npm ci --omit=dev` y el `CMD` es
`npx tsx server.ts`. Con `tsx` en `devDependencies`, la imagen no lo tendría y
`npx` intentaría descargarlo de internet en el arranque.

Verificado construyendo la imagen: `npx --no-install tsx --version` responde
dentro del contenedor sin acceso a red.

### 1.2 `scripts/` se copia a la imagen ✅

`npm run db:seed` y `npm run db:migrate` viven en `scripts/`, y el `Dockerfile`
ahora lo copia en ambas etapas (build y runtime). Sin esto, la siembra inicial
fallaba con "module not found".

### 1.3 Caddy está habilitado (bajo perfil `tls`) ✅

El servicio `caddy` está listo en `docker-compose.yml`, pero bajo el perfil
`tls`, porque **Let's Encrypt no emite certificados para direcciones IP**: sin
dominio no puede funcionar. Con dominio:

```bash
docker compose --profile tls up -d
```

Sin dominio, simplemente no se levanta y la app se sirve en
`APP_BIND_IP:APP_PORT`. Es el **único** servicio que publica puertos al
exterior (80/443) cuando está activo.

Verifica antes de subir:

```bash
docker compose config > /dev/null && echo "compose OK"
```

---

## 2. Preparar el servidor

```bash
ssh root@TU_IP
```

### 2.1 Usuario sin privilegios y SSH con clave

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
# pega aquí tu clave pública:
nano /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
chmod 600 /home/deploy/.ssh/authorized_keys
```

**Comprueba que puedes entrar** con `ssh deploy@TU_IP` en otra terminal *antes*
de cerrar la sesión de root.

### 2.2 Endurecer SSH

```bash
nano /etc/ssh/sshd_config
```

```
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
```

```bash
systemctl restart ssh
```

### 2.3 Firewall — solo lo necesario

```bash
apt update && apt install -y ufw fail2ban
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
# SOLO si estás en pruebas sin dominio (HTTP directo a la app):
ufw allow 3000/tcp
ufw --force enable
ufw status
```

> **Si tienes dominio, no abras el 3000.** Con Caddy, la app escucha en
> `127.0.0.1` y el único acceso es por 80/443 con HTTPS.
>
> **PostgreSQL (5432) y RustFS (9000/9001) no se abren nunca.** Solo son
> accesibles entre contenedores de la red interna de Docker.

### 2.4 Actualizaciones automáticas de seguridad

```bash
apt install -y unattended-upgrades
dpkg-reconfigure --priority=low unattended-upgrades
```

### 2.5 Docker

```bash
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy
```

Sal y vuelve a entrar para que el grupo surta efecto, y verifica:

```bash
docker compose version
```

---

## 3. Traer el proyecto y configurar secretos

```bash
sudo mkdir -p /opt/ortodoncia
sudo chown deploy:deploy /opt/ortodoncia
git clone TU_REPO /opt/ortodoncia
cd /opt/ortodoncia
git checkout main
```

### 3.1 Crear `.env`

```bash
cp .env.example .env
chmod 600 .env
```

Genera el secreto de sesión:

```bash
openssl rand -hex 32
```

Edita `.env` (`nano .env`) y fija **estos valores obligatorios**:

```env
SESSION_SECRET=<el resultado del comando anterior>

POSTGRES_DB=mas_ortodoncia
POSTGRES_USER=mas_app
POSTGRES_PASSWORD=<clave larga>
DATABASE_URL=postgres://mas_app:<la_misma_clave>@postgres:5432/mas_ortodoncia

S3_BUCKET=mas-ortodoncia
S3_ACCESS_KEY_ID=<clave de acceso>
S3_SECRET_ACCESS_KEY=<clave secreta>

# --- Solo escenario CON dominio ---
DOMAIN=clinica.tudominio.com

# --- Solo escenario SIN dominio (pruebas) ---
# Descomenta estas dos y deja APP_BIND_IP comentado:
# APP_BIND_IP=0.0.0.0
# APP_PORT=3000
```

Reglas prácticas:

- **`POSTGRES_PASSWORD`: usa solo letras y números.** Se interpola dentro de
  `DATABASE_URL`; caracteres como `@`, `:`, `/` o `#` rompen la URL y la app no
  conecta.
- `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` son las credenciales del **root de
  RustFS**. Use cadenas largas y aleatorias; `openssl rand -base64 24` sirve.
- `DATABASE_URL` y `S3_ENDPOINT` usan los **nombres de servicio** (`postgres`,
  `storage`), no `localhost`: son contenedores distintos.
- `ADMIN_PASSCODE` déjalo vacío salvo que quieras un acceso de emergencia con
  usuario `administradora` y esa clave. Ojo: si lo defines, **bloquea la
  creación del admin inicial** desde la pantalla de primer arranque.
- `APP_BIND_IP` por defecto es `127.0.0.1` (solo accesible desde el servidor,
  correcto con Caddy). Para entrar por IP sin dominio hay que ponerlo en
  `0.0.0.0`.
- No cambies `PORT` ni `UPLOAD_DIR`.

---

## 4. Primer arranque

**Con dominio (HTTPS):**

```bash
docker compose --profile tls up -d --build
```

**Sin dominio (pruebas, HTTP):**

```bash
docker compose up -d --build
```

La diferencia es el perfil: sin `--profile tls`, Caddy no arranca y la app se
sirve directamente en `APP_BIND_IP:APP_PORT`. La primera vez tarda varios
minutos (compila Vite e instala dependencias).

Sigue los logs hasta ver el mensaje de modo:

```bash
docker compose logs -f app
```

Debes ver:

```
[migrate] Aplicada 001_init.sql
...
[db] PostgreSQL conectado y esquema verificado.
[storage] MinIO/S3 conectado (http://storage:9000/mas-ortodoncia)
+ Ortodoncia server listening on http://0.0.0.0:3000
[mode] datos: PostgreSQL · archivos: s3
```

`Ctrl+C` para salir de los logs (no detiene el contenedor).

Verifica los servicios:

```bash
docker compose ps
```

`postgres` y `storage` deben decir `healthy`.

---

## 5. Sembrar los catálogos base

Solo la primera vez. Llena tabulador, vademécum, insumos, equipos, plantillas y
la configuración inicial de la clínica:

```bash
docker compose exec app npx tsx scripts/seed.ts
```

Es idempotente: repetirlo no duplica nada.

---

## 6. Crear la cuenta de administradora

Abre `https://clinica.tudominio.com`.

- La primera pantalla detecta que no hay usuarios y muestra **Configuración
  Inicial · Cuenta Administradora**.
- Rellena nombre, usuario y clave.

La clave debe cumplir la política: **mínimo 12 caracteres**, al menos tres de
(minúsculas, mayúsculas, números, símbolos), y **no** puede empezar por palabras
comunes (`Clinica…`, `Password…`, `Ortodoncia…`) ni contener el usuario ni el
nombre de la persona.

Ejemplo válido: `SenderoFavorito2026#`

> Si te pide login en lugar de la pantalla inicial, revisa que `ADMIN_PASSCODE`
> esté vacío y reinicia: `docker compose up -d app`.

---

## 7. Verificar que todo funciona

```bash
curl -s http://127.0.0.1:3000/api/health
```

Debe responder algo como:

```json
{"ok":true,"storage":"s3","database":{"enabled":true,"ok":true}}
```

Y en el navegador:

1. Abre `http://IP_DEL_VPS:3000` (sin dominio) o `https://tu-dominio` (con Caddy).
2. Login con la administradora → no debe decir "Sin conexión al servidor".
3. Crear un paciente de prueba.
4. Subir una imagen clínica y **recargar**: debe seguir visible (prueba el
   almacenamiento y las URLs firmadas).
5. `Configuración → Auditoría`: debe registrar el alta con tu usuario.
6. Crear un usuario `doctor`, entrar con él: ve la historia pero no la caja.

Si todo eso pasa, el despliegue está correcto.

### Si estás en pruebas sin dominio

Esto funciona, pero ten claro el perímetro:

- **La clave viaja sin cifrar.** Cualquiera en la red (wifi compartida, proveedor,
  proxy) puede leerla. No uses claves que reutilices en otro sitio.
- **Cualquiera que conozca la IP ve la pantalla de login.** El sistema pide
  credenciales, pero la superficie está expuesta a internet.
- **No cargues datos de pacientes reales.** Para pruebas con datos inventados,
  perfecto. Para uso real, consigue un dominio y levanta Caddy.
- **Alternativa más segura sin dominio:** no abras el 3000 en el firewall y
  entra por túnel SSH:

  ```bash
  ssh -L 3000:127.0.0.1:3000 deploy@IP_DEL_VPS
  ```

  y abre `http://localhost:3000` en tu equipo. El tráfico va cifrado por SSH y
  el puerto queda cerrado al exterior. Es la forma recomendada de probar.

---

## 8. Respaldos automáticos

El script ya existe: `pg_dump` + los objetos del volumen de almacenamiento en un
`.tar.gz`.

```bash
chmod +x scripts/backup.sh scripts/restore.sh
mkdir -p backups
./scripts/backup.sh
ls -lh backups/
```

Programa el respaldo diario a las 02:00:

```bash
crontab -e
```

```
0 2 * * * cd /opt/ortodoncia && BACKUP_RETENTION_DAYS=30 ./scripts/backup.sh >> /var/log/ortodoncia-backup.log 2>&1
```

**Crítico:** el `.tar.gz` debe salir del servidor. Si el VPS se pierde, un
backup local no sirve. Cópialo fuera:

```bash
scp deploy@TU_IP:/opt/ortodoncia/backups/$(date +%Y%m%d)*.tar.gz ./
```

**Prueba la restauración una vez al mes**, no solo el respaldo:

```bash
docker compose stop app
./scripts/restore.sh backups/20260101-020000.tar.gz
docker compose up -d app
```

Tras restaurar comprueba: login funcionando, un paciente con su radiografía
visible y el saldo coincidiendo.

Si no pruebas la restauración, no tienes respaldo: tienes la esperanza de tenerlo.

---

## 9. Actualizar la aplicación

```bash
cd /opt/ortodoncia
git pull
docker compose build app
docker compose up -d app
```

Las migraciones nuevas se aplican solas al arrancar (`AUTO_MIGRATE=true`).

Si una migración falla, el contenedor **no arranca** (falla rápido, por diseño):

```bash
docker compose logs app
```

> Nunca edites una migración ya aplicada: el runner guarda un checksum y se
> niega a continuar. Crea un archivo nuevo en `migrations/`.

---

## 10. Operación del día a día

```bash
docker compose ps                 # estado
docker compose logs -f app        # ver en vivo
docker compose restart app        # reiniciar solo la app
docker compose down               # parar todo (los datos persisten)
docker compose up -d              # levantar de nuevo
```

Los datos **no se pierden** con `docker compose down`: PostgreSQL y MinIO viven
en volúmenes de Docker (`postgres_data`, `minio_data`, `app_data`).

Disco:

```bash
df -h
docker system df
```

### pgAdmin (administración visual de PostgreSQL)

Está bajo el perfil `tools`, así que **no arranca con `docker compose up -d`**.
Se levanta a propósito, solo cuando lo necesitas:

```bash
docker compose --profile tools up -d pgadmin
```

Escucha **únicamente en `127.0.0.1:5050`**, no en internet. Para abrirlo desde tu
máquina, usa un túnel SSH:

```bash
ssh -L 5050:127.0.0.1:5050 deploy@TU_IP
```

Y visita `http://localhost:5050`. Entra con `PGADMIN_EMAIL` y `PGADMIN_PASSWORD`
del `.env`.

**Para registrar el servidor** (una sola vez): *Add New Server* →

| Campo | Valor |
|---|---|
| Name | `Ortodoncia` |
| Host | `postgres` |
| Port | `5432` |
| Database | `mas_ortodoncia` |
| Username | `mas_app` |
| Password | el `POSTGRES_PASSWORD` del `.env` |

El host es `postgres`, no `localhost`: pgAdmin y PostgreSQL son contenedores
distintos en la red interna.

Cuando termines:

```bash
docker compose --profile tools stop pgadmin
```

> **Nunca publiques el puerto 5050 en el firewall.** pgAdmin tiene acceso total
> a la base de datos; expuesto a internet es una brecha grave. El túnel SSH es
> la forma correcta.

---

## 11. Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `pull access denied for minio/mc` | MinIO retiró sus imágenes de Docker Hub | Ya resuelto: el compose usa `rustfs/rustfs` |
| El navegador no carga el dominio | DNS sin propagar o 443 cerrado | `dig clinica.tudominio.com`, `ufw status` |
| No carga por IP:3000 | `APP_BIND_IP` sigue en `127.0.0.1` | Poner `APP_BIND_IP=0.0.0.0` y `docker compose up -d app` |
| Caddy no obtiene certificado | Sin dominio real, o 80/443 bloqueados | Sin dominio no uses Caddy; con dominio revisa DNS |
| `SESSION_SECRET es obligatorio en producción` | Falta en `.env` | Añadirlo y `docker compose up -d app` |
| `connect ECONNREFUSED` hacia postgres | `DATABASE_URL` con `localhost` o clave con caracteres especiales | Usar `postgres:5432` y clave alfanumérica |
| "Sin conexión al servidor" | `app` caída o migración fallida | `docker compose ps`, `docker compose logs app` |
| Imágenes dan 404 | Bucket vacío o nombre distinto | Revisar `S3_BUCKET`; `docker compose logs storage` |
| `storage` no llega a `healthy` | RustFS no arrancó | `docker compose logs storage` |
| `npx tsx: not found` | La imagen se construyó antes de la corrección | `docker compose build app --no-cache` |
| `Cannot find module scripts/seed.ts` | Imagen antigua sin `scripts/` | `docker compose build app --no-cache` |
| Login responde 429 | Demasiados intentos fallidos | Esperar; el bloqueo escala 15→30→60 min |

Detalle de migraciones:

```bash
docker compose exec postgres psql -U mas_app -d mas_ortodoncia \
  -c "SELECT version, applied_at FROM schema_migrations ORDER BY version;"
```

---

## 12. Checklist final

**Común**

- [ ] SSH solo con clave, root deshabilitado
- [ ] UFW activo (22 + 80/443 con dominio, o 3000 solo en pruebas)
- [ ] `tsx` en `dependencies` y lock regenerado (ya en el repo)
- [ ] `scripts/` copiado en el Dockerfile (ya en el repo)
- [ ] `.env` con permisos `600`, secretos reales y clave de Postgres alfanumérica
- [ ] `docker compose ps` muestra postgres/storage sanos
- [ ] Logs con `[mode] datos: PostgreSQL · archivos: s3`
- [ ] `scripts/seed.ts` ejecutado
- [ ] Administradora creada desde la pantalla inicial
- [ ] Imagen clínica subida y visible tras recargar
- [ ] Auditoría registrando cambios con el usuario real
- [ ] Respaldo manual probado y copiado fuera del servidor
- [ ] Cron de respaldo diario configurado
- [ ] Restauración probada al menos una vez

**Con dominio (producción)**

- [ ] Registro DNS A apuntando al VPS
- [ ] Caddy levantado con `--profile tls`
- [ ] HTTPS con candado válido
- [ ] Puerto 3000 **cerrado** en el firewall

**Sin dominio (pruebas)**

- [ ] `APP_BIND_IP=0.0.0.0` y acceso por `http://IP:3000`
- [ ] Consciente de que la clave viaja sin cifrar
- [ ] Sin datos de pacientes reales
- [ ] Plan para pasar a dominio + HTTPS antes del uso real
