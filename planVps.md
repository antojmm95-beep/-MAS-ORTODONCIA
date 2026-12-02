# Plan de Producción — Opción B: **VPS + Docker + Postgres**

**Objetivo:** el mismo resultado — doctores, secretaría y administración sobre datos compartidos desde cualquier navegador — pero con **infraestructura propia y control total**.

**Modelo de despliegue:** servidor único (VPS) con Docker Compose: app Node + Postgres + Caddy (HTTPS). El backend sigue existiendo y se convierte en la **única** puerta de acceso a los datos.

**Documento hermano:** `planSupabase.md` (misma arquitectura de datos, backend gestionado).

---

## 1. Arquitectura propuesta

```
                    Internet (HTTPS)
                           │
              ┌────────────▼─────────────┐
              │  Caddy (TLS automático)  │  reverse proxy
              └────────────┬─────────────┘
                           │
              ┌────────────▼─────────────────────┐
              │  app  (Node 22 + Fastify)        │  SPA + /api/*
              │  auth · autorización · RPC datos │
              └────────────┬─────────────────────┘
                           │ red interna Docker
              ┌────────────▼─────────────┐
              │  postgres:15             │
              │  datos clínicos + ledger │
              └────────────┬─────────────┘
                           │
              ┌────────────▼─────────────┐
              │  volumen persistente     │
              │  + pg_dump a externo     │
              └──────────────────────────┘
```

**Diferencia clave frente a Supabase:** aquí **conservamos `server.ts`** (reescrito sobre Fastify y Postgres) y **`src/utils/authServer.ts` sigue siendo útil** → los hashes `scrypt` existentes **se reutilizan tal cual**: **los usuarios no se recrean**.

---

## 2. Por qué esta opción (y qué cuesta)

### Ventajas reales
1. **Cero fricción de usuarios:** `authServer.ts` ya usa `scrypt` con salt y `timingSafeEqual`. Se importa `.data/users.json` a la tabla `users` y las contraseñas **siguen funcionando**.
2. **Control total del dato:** el Postgres es tuyo; sin proveedor intermedio ni egress.
3. **Portabilidad:** `pg_dump` y a otro servidor. Sin dependencia de plataforma.
4. **Coste fijo y bajo.**

### Coste a cambio
1. **Alguien administra el servidor:** parches de seguridad, actualizaciones de Postgres, certificados, monitoreo, backups **verificados**.
2. **La seguridad de la red es tu responsabilidad:** firewall, SSH con claves, sin puertos expuestos.
3. **Un solo servidor = punto único de fallo.** Requiere plan de recuperación probado.

> **Advertencia honesta:** si nadie va a mantener el servidor con disciplina, esta opción es *peor* que Supabase aunque sea más potente. El riesgo aquí no es técnico sino operativo.

---

## 3. Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + Vite 8 + Tailwind 4 (sin cambios) |
| Backend | **Node 22 + Fastify** (migrado desde Express) |
| Acceso a datos | **`pg` (node-postgres)** + `Kysely` o `Drizzle` para queries tipadas |
| Migraciones | `node-pg-migrate` o `drizzle-kit` en `migrations/` |
| Base de datos | **Postgres 15** en contenedor con volumen |
| TLS / proxy | **Caddy 2** (certificados automáticos) |
| Contenedores | **Docker + Docker Compose** |
| Backups | `pg_dump` diario a storage externo + WAL archiving |
| Monitoreo | Uptime Kuma + alertas; logs con rotación |

**Elección de framework:** Fastify en lugar de Express por *schema validation* nativa (cierra la ausencia de validación de entrada), mejor rendimiento y plugins de rate-limit/helmet de primera clase.

---

## 4. Modelo de datos — **el mismo ledger inmutable**

Idéntico a la opción Supabase, porque el problema de doble facturación es independiente de la infraestructura.

```sql
create table charges (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id),
  patient_id   uuid not null references patients(id) on delete restrict,
  source_type  text not null check (source_type in ('budget_item','invoice','manual')),
  source_id    text not null,
  amount_cents bigint not null check (amount_cents > 0),
  created_by   uuid references users(id),
  created_at   timestamptz not null default now(),
  unique (clinic_id, source_type, source_id)   -- idempotencia estructural
);

create table payments (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id),
  patient_id   uuid not null references patients(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  method       payment_method not null,
  currency     text not null default 'USD',
  charge_id    uuid references charges(id),
  folio        text not null unique,
  cashier_id   uuid references users(id),
  created_at   timestamptz not null default now()
);

create view patient_balances as
select p.id as patient_id, p.clinic_id,
       coalesce((select sum(amount_cents) from charges  c where c.patient_id=p.id),0)
     - coalesce((select sum(amount_cents) from payments y where y.patient_id=p.id),0) as balance_cents
from patients p;
```

**Reglas invariables:**
- `patients` **no tiene** columna `balance`. El saldo siempre se lee de `patient_balances`.
- Dinero en **`bigint` centavos**.
- Folios por `sequence` de Postgres.
- IDs con `gen_random_uuid()`.

### 4.1 Transacciones de dinero en el servidor

Toda mutación financiera ocurre en **una transacción** con `SELECT ... FOR UPDATE` cuando hace falta, dentro de `src/server/services/*.ts`:

```ts
export async function finalizeBudgetItem(db: Db, ctx: AuthCtx, budgetId: string, itemId: string) {
  return db.transaction(async (trx) => {
    const item = await trx.selectFrom('budget_items')
      .selectAll().where('id','=',itemId).where('budget_id','=',budgetId)
      .where('clinic_id','=',ctx.clinicId).executeTakeFirstOrThrow();

    await trx.insertInto('charges').values({
      clinic_id: ctx.clinicId, patient_id: item.patient_id,
      source_type: 'budget_item', source_id: item.id,
      amount_cents: item.total_cents, created_by: ctx.userId
    }).onConflict(oc => oc.columns(['clinic_id','source_type','source_id']).doNothing()).execute();

    await trx.insertInto('secuencia_tratamientos').values({ /* ... */ }).execute();
    return { ok: true };
  });
}
```

`emit_fiscal_receipt` **no vuelve a descontar saldo** si ya existe el cargo; el pago se registra una sola vez.

### 4.2 Mapeo de las 32 colecciones actuales

Igual que la opción Supabase (tablas `patients`, `appointments`, `budgets`, `budget_items`, `charges`, `payments`, `installment_plans`, `fiscal_receipts`, `odontograms`, `tooth_conditions`, `secuencia_tratamientos`, `clinical_images`, `prescriptions`, `vademecum`, `consents`, `custom_consent_templates`, `wa_reminders`, `intake_*`, `catalog_items`, `equipment`, `descartables`, `procedure_templates`, `liquidations`, `evolutions`, `expenses`, `cash_closings`, `exchange_rates`, `audit_log`). Se descartan las claves de flags (`*_seed_v*`, `*_purge_*`) y de UI (`_dark`, `_brand_*`).

**Archivos:** los binarios ya no van en base64 a la fila: se guardan en el **volumen del servidor** (`/data/uploads/...`) y se sirven por endpoint autenticado.

---

## 5. Seguridad

### 5.1 Reaprovechar lo que ya está bien

`src/utils/authServer.ts` se conserva casi intacto:
- `scrypt` con `N=16384, r=8, p=1`, salt 16 B, `timingSafeEqual` → **válido**.
- Tokens HMAC-SHA256 con `jti`/`exp` → **válido**.

Cambios necesarios:
1. **`SESSION_SECRET` obligatorio** desde `.env` (falla el arranque si falta) — cierra C-5.
2. **Revocación persistente:** mover `revokedTokenJtis` de memoria a tabla `revoked_tokens` (con `exp` para limpieza) — los reinicios ya no resucitan sesiones.
3. **Importar** `.data/users.json` → tabla `users` con los mismos `salt`/`password_hash`.

### 5.2 Autorización en middleware (no en el cliente)

```ts
// src/server/plugins/auth.ts
export const requirePermission = (perm: string) => async (req, reply) => {
  const user = await loadUser(req.ctx.userId);
  if (!user.active) return reply.code(401).send({ error: 'Sesión no válida' });
  const perms = await getRolePermissions(user.clinicId, user.role);
  if (!perms[perm]) return reply.code(403).send({ error: 'Permiso insuficiente' });
};
```

**Regla dura:** toda query de negocio filtra `clinic_id` **y** verifica permiso. Ninguna ruta devuelve datos sin pasar por aquí. Esto reemplaza la RLS de Supabase y cierra A-1.

### 5.3 Endurecimiento

| Medida | Implementación |
|---|---|
| Rate limit login | `@fastify/rate-limit` por IP+usuario, bloqueo tras N fallos |
| Cabeceras | `@fastify/helmet`: CSP, HSTS, `X-Frame-Options`, `Referrer-Policy` |
| Validación de entrada | JSON Schema de Fastify en **todas** las rutas |
| CORS | lista blanca del dominio propio |
| Firewall | UFW: solo 22 (SSH), 80, 443 |
| SSH | solo claves, `PermitRootLogin no`, `fail2ban` |
| Secretos | `.env` en modo `600` fuera de git |
| Contenedores | usuario no-root, imágenes fijadas por digest |
| Backups | cifrados antes de subir a storage externo |

### 5.4 Kiosco QR

`app` expone `POST /api/public/intake/:token` sin sesión, **solo insert**, con token de un solo uso y validación de vigencia. Ningún endpoint público de lectura.

---

## 6. Plan por fases

### FASE 0 — Detener la hemorragia (inmediato, sin servidor)

1. **Purgar PII (C-3):** sacar `coronaPatientsSeed.ts` del árbol **y del historial**, comunicar a la clínica.
2. **`.gitignore`**: `.data/`, `.env*`, `dist/`, `node_modules/`, `backups/`.
3. **Corregir C-1/C-2** interinamente.
4. **CI mínimo**: tests + `tsc --noEmit`.

### FASE 1 — Servidor y núcleo clínico

1. **Aprovisionar VPS** (4 GB RAM / 2 vCPU / 80 GB SSD; Hetzner o DigitalOcean), Ubuntu LTS.
2. Endurecer: SSH claves, UFW, `fail2ban`, usuario no-root, actualizaciones automáticas.
3. `docker-compose.yml`: `app`, `postgres`, `caddy`; red interna; volúmenes persistentes.
4. `Caddyfile`: dominio → app, TLS automático.
5. **Migraciones** `migrations/0001..0006`:
   - `0001_clinic_users.sql` — `clinics`, `users`, `role_permissions`, `revoked_tokens`.
   - `0002_core.sql` — `patients`, `doctors`, `appointments`, `blocked_slots`.
   - `0003_finance_ledger.sql` — `charges`, `payments`, `patient_balances`, secuencias.
   - `0004_budgets.sql` — `budgets`, `budget_items`.
   - `0005_remaining.sql` — resto de tablas.
   - `0006_audit.sql` — `audit_log` + triggers.
6. Backend:
   - Migrar `server.ts` a Fastify con plugins (`auth`, `db`, `errors`, `rate-limit`).
   - `src/server/routes/*` por recurso, con JSON Schema.
   - `src/server/services/*` con toda la lógica de dinero transaccional.
7. Frontend:
   - `src/data/api/*.ts` — cliente HTTP tipado.
   - **Mantener la API pública de `DentalContext`** y reimplementar su interior. Los 37 componentes no se reescriben.
   - `localStorageImporter` solo administradora con dry-run.
8. **Importar usuarios** de `.data/users.json` (sin tocar contraseñas).

**Terminado cuando:** dos navegadores con dos usuarios ven los mismos pacientes y citas; el saldo coincide con `patient_balances`; una secretaria recibe 403 en rutas financieras.

### FASE 2 — Resto de módulos

Mismo orden que la opción Supabase: gastos/liquidaciones/cuotas → odontogramas/secuencia/evoluciones → récipes/consentimientos → imágenes (volumen + endpoint) → kiosco → catálogo/costeo → recordatorios/fiscales/cierres/tasas.

**Regla:** al migrar cada colección se elimina su `useEffect` de `localStorage`. Termina cuando `grep dentalcloud_ src` devuelve cero salvo el importador.

### FASE 3 — Operación y continuidad

1. **Backups automáticos:** `pg_dump` diario cifrado → storage externo; retención 30 días; **prueba de restauración mensual documentada**.
2. **Monitoreo:** Uptime Kuma, alertas por caída y por disco >80%.
3. **Logs:** rotación y centralización mínima.
4. **Runbook** escrito: reinicio, restauración, rotación de secretos, actualización de Postgres.
5. QR generado localmente; eliminar `@google/genai`, `three`, `motion`.
6. Entorno de *staging* en el mismo VPS (compose distinto) o segundo VPS pequeño.

---

## 7. Archivos

**Nuevos**
```
docker-compose.yml · Caddyfile · Dockerfile
migrations/0001..0006_*.sql
scripts/backup.sh · scripts/restore.sh
src/server/{app.ts,plugins/*,routes/*,services/*}
src/data/api/{patients,appointments,budgets,payments,...}.ts
src/data/localStorageImporter.ts
.env.example · .gitignore · .github/workflows/ci.yml
docs/RUNBOOK.md
```

**Modificados**
```
package.json                    +fastify @fastify/* pg kysely  -express
server.ts                       reescrito sobre Fastify (mantiene el rol, cambia el framework)
src/utils/authServer.ts         scrypt/tokens se conservan; revocación persistente
src/context/DentalContext.tsx   interior → API HTTP (misma API pública)
src/components/LoginScreen.tsx  → /api/auth/login
src/types/dental.ts             tipos DB
```

**Eliminados**
```
src/data/coronaPatientsSeed.ts
```

---

## 8. Riesgos

| Riesgo | Severidad | Mitigación |
|---|---|---|
| **Servidor sin mantenimiento** (parches, discos llenos) | 🔴 Alta | Actualizaciones automáticas, alertas de disco, revisión mensual |
| **Backups no probados** | 🔴 Alta | Restauración de prueba obligatoria mensual, documentada en el runbook |
| **Un solo servidor = caída total** | 🟠 Media | Backups + runbook de recuperación; opcional segundo VPS |
| **Autorización olvidada en una ruta** | 🟠 Media | Plugin `requirePermission` obligatorio; test por ruta; revisión de PRs |
| **Fuga de secretos** (`.env`) | 🟠 Media | `.gitignore`, permisos `600`, rotación documentada |
| **Crecimiento de disco por imágenes** | 🟡 Baja | Cuota por clínica, compresión, alerta de disco |
| **Migración de Postgres mayor** | 🟡 Baja | Fijar versión; probar `pg_upgrade` en staging |

---

## 9. Costes

| Ítem | Aproximado |
|---|---|
| VPS 4 GB / 2 vCPU / 80 GB | $12–24/mes |
| Storage externo para backups | $1–5/mes |
| Dominio | ~$12/año |
| Monitoreo | $0 (Uptime Kuma propio) |

**Coste real:** además del dinero, **tiempo de administración** (estimado: unas pocas horas al mes si está bien montado; mucho más si no lo está).

---

## 10. Verificación

**Autorización (crítico)**
1. Con cada rol, llamar a `GET /api/patients`, `/api/payments`, `/api/expenses`: solo lo permitido.
2. `PUT` prohibido → `403` del servidor, no del cliente.

**Dinero (crítico)**
1. Presupuesto $1.000 → aprobar → finalizar 2 ítems.
2. **Un** cargo por ítem; `balance_cents = 100000`.
3. Pago $400 → saldo $600; recibo fiscal del mismo concepto → saldo **sigue** $600.
4. Borrar un pago: el siguiente folio no se repite.
5. Reiniciar el contenedor `app`: las sesiones revocadas siguen revocadas (tabla `revoked_tokens`).

**Operación**
1. `docker compose up -d` desde cero en un VPS limpio, siguiendo el runbook.
2. Restauración real de un `pg_dump` en contenedor limpio.
3. HTTPS válido y renovación de certificado comprobada.
4. Reinicio del host completo → todo vuelve arriba solo (`restart: unless-stopped`).

---

## 11. Cuándo elegir esta opción

**Sí, si:** hay alguien capaz de administrar un servidor Linux con disciplina; se quiere control total del dato y portabilidad; importa **no recrear usuarios** (los hashes scrypt se reutilizan); o hay requisitos de residencia del dato.

**No, si:** nadie va a mantener el servidor, o se quiere evitar el riesgo de punto único de fallo sin presupuesto para redundancia.

---

## 12. Comparativa rápida con Supabase

| Criterio | VPS + Docker | Supabase |
|---|---|---|
| Esfuerzo inicial | Alto (infra + backend) | Medio (solo esquema + RLS) |
| Mantenimiento continuo | **Alto** (tú) | **Bajo** (proveedor) |
| Usuarios existentes | **Se conservan** (scrypt) | **Se recrean** |
| Control del dato | **Total** | Limitado al proveedor |
| Backups | **Tu responsabilidad** | PITR incluido |
| Seguridad | Middleware propio | **RLS en la BD** |
| Coste | **Fijo y bajo** | Variable, algo mayor |
| Punto único de fallo | **Sí** (1 servidor) | No (gestionado) |
| Portabilidad | **Total** | Alta (Postgres estándar) |

**Recomendación:** si hay perfil técnico con tiempo para operar, **VPS** da mejor relación control/coste y evita la recreación de cuentas. Si no lo hay, Supabase reduce el riesgo operativo a cambio de dinero y de repetir el alta de usuarios.
