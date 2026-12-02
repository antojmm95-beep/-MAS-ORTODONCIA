# Plan de Producción — Opción A: **Supabase**

**Objetivo:** que doctores, secretaría y administración trabajen sobre los *mismos* datos desde cualquier navegador con internet, con permisos reales, contabilidad correcta y sin pérdida de información.

**Modelo de despliegue:** Backend gestionado (BaaS). **No hay servidor de aplicaciones**: el navegador habla directo con Supabase por HTTPS. La seguridad vive en la base de datos (RLS), no en Express.

**Documento hermano:** `planVps.md` (misma arquitectura de datos, distinta infraestructura).

---

## 1. Arquitectura propuesta

```
┌──────────────────────────────────┐
│  Navegador (SPA React + Vite)    │  build estático
│  supabase-js + JWT del usuario   │
└──────────────┬───────────────────┘
               │ HTTPS · anon key + JWT
┌──────────────▼─────────────────────────────────┐
│  SUPABASE (región sa-east-1 / us-east-1)       │
│  ├─ Auth       sesiones, refresh, rate-limit   │
│  ├─ Postgres   32 colecciones → tablas + RLS   │
│  ├─ Storage    imágenes y firmas (signed URLs) │
│  └─ RPC        operaciones de dinero atómicas  │
└────────────────────────────────────────────────┘
```

**Qué desaparece del repositorio:** `server.ts`, `src/utils/authServer.ts`, `dotenv`, `express`, `@types/express`, `.data/users.json`.

**Qué resuelve de la auditoría:**

| Hallazgo | Cómo lo resuelve Supabase |
|---|---|
| C-1/C-2 doble facturación | Ledger en Postgres con `UNIQUE` (ver §3) |
| C-4 datos solo en `localStorage` | Postgres central, fuente única |
| C-5 `SESSION_SECRET` efímero | Auth gestionada con refresh tokens |
| C-6 login sin rate limit | Rate limiting nativo de Supabase Auth |
| A-1 autorización cosmética | **RLS**: el rol se evalúa en cada query, en servidor |
| A-2/A-3 IDs y folios | `gen_random_uuid()` + secuencias Postgres |
| A-5 PII a `qrserver.com` | QR local + Storage con URLs firmadas |
| A-6 `.data/users.json` | Usuarios en `auth.users` + `profiles` |
| M-7 imágenes base64 / cuota | Bucket Storage con políticas |

---

## 2. Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + Vite 8 + Tailwind 4 (sin cambios) |
| Cliente datos | `@supabase/supabase-js` |
| Auth | Supabase Auth (email/password con email sintético) |
| Base de datos | Postgres 15 gestionado + extensiones `pgcrypto` |
| Archivos | Supabase Storage (buckets privados) |
| Hosting frontend | Vercel o Cloudflare Pages (estático) |
| CI/CD | GitHub Actions: tests + typecheck + migraciones |

**Decisión de autenticación:** Supabase opera con email. El usuario seguirá escribiendo *usuario y clave*; el cliente traduce `usuario` → `usuario@masortodoncia.internal` (dominio no enrutable). El `username` real vive en `profiles.user_name`.

> ⚠ **Los hashes `scrypt` actuales NO son importables** a Supabase Auth (usa bcrypt/argon2). Las cuentas se recrean y se fuerza **cambio de clave en el primer ingreso**. Esto es el principal coste de fricción de esta opción frente al VPS.

---

## 3. Modelo de datos — el núcleo: **ledger inmutable**

La corrección estructural más importante: **eliminar `patients.balance` como dato mutable** y derivarlo de tablas de solo-inserción. Así el doble cargo es imposible *por diseño*, no por disciplina del programador.

```sql
-- Cargo (deuda). El UNIQUE hace idempotente el "aceptar y facturar".
create table charges (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id),
  patient_id   uuid not null references patients(id) on delete restrict,
  source_type  text not null check (source_type in ('budget_item','invoice','manual')),
  source_id    text not null,
  amount_cents bigint not null check (amount_cents > 0),
  description  text,
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  unique (clinic_id, source_type, source_id)   -- ← idempotencia estructural
);

-- Pago
create table payments (
  id           uuid primary key default gen_random_uuid(),
  clinic_id    uuid not null references clinics(id),
  patient_id   uuid not null references patients(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  method       payment_method not null,
  currency     text not null default 'USD',
  charge_id    uuid references charges(id),
  reference    text,
  concept      text,
  folio        text not null unique,
  cashier_id   uuid references auth.users(id),
  created_at   timestamptz not null default now()
);

-- Saldo derivado (nunca editable a mano)
create view patient_balances with (security_invoker = true) as
select p.id as patient_id, p.clinic_id,
       coalesce((select sum(amount_cents) from charges  c where c.patient_id = p.id),0)
     - coalesce((select sum(amount_cents) from payments y where y.patient_id = p.id),0) as balance_cents
from patients p;
```

**Consecuencias:**
- Aunque el UI ejecute "aceptar y facturar" dos veces, `on conflict do nothing` deja **un solo cargo**.
- Dinero en **centavos `bigint`** → fin del error de coma flotante (M-2).
- Folios por `sequence` → sin duplicados al borrar registros (A-3).

### 3.1 Operaciones de dinero solo por RPC

Ningún camino de dinero usa `insert` suelto desde el cliente. Todo pasa por funciones `security definer` que validan permiso **dentro** de la transacción:

- `finalize_budget_item(budget_id, item_id)` → inserta `charges` (idempotente) + secuencia de tratamiento.
- `record_payment(patient_id, amount_cents, method, ...)` → inserta `payments` + folio.
- `emit_fiscal_receipt(...)` → inserta recibo **y** su pago, **sin volver a descontar saldo** (el cargo ya existe).
- `generate_installments(...)`, `close_cash_period(...)`.

Así la lógica financiera queda en un único lugar auditable y los 37 componentes solo invocan la RPC.

### 3.2 Mapeo de las 32 colecciones actuales

| Tabla | Clave `localStorage` origen |
|---|---|
| `clinics` | `dentalcloud_clinic_config` |
| `profiles`, `role_permissions` | usuarios + `_role_permissions` |
| `doctors` | `_doctors` |
| `patients` (sin `balance`) | `_patients` |
| `appointments`, `blocked_slots` | `_appointments`, `_blocked_slots` |
| `budgets`, `budget_items` | `_budgets` (items deja de ser JSON embebido) |
| `charges`, `payments` | `_payments` + nuevo ledger |
| `installment_plans`, `installments` | `_installment_plans` |
| `fiscal_receipts` (ex `seniat_invoices`) | `_seniat_invoices` |
| `cash_closings`, `expenses` | `_cash_closings`, `_expenses` |
| `odontograms`, `tooth_conditions`, `odontogram_controls` | `_odontograms`, `_odontogram_controls` |
| `secuencia_tratamientos` | `_secuencias` |
| `clinical_images` (metadatos) | `_images` |
| `prescriptions`, `vademecum` | `_prescriptions`, `_vademecum` |
| `consents`, `custom_consent_templates` | `_consents`, `_custom_consent_templates` |
| `wa_reminders` | `_wa_reminders` |
| `intake_templates`, `intake_submissions`, `intake_links` | `_intake_*` |
| `catalog_items` | `_catalog_items` |
| `equipment`, `descartables`, `procedure_templates` | `_equipment`, `_descartables`, `_procedure_templates` |
| `liquidations`, `evolutions` | `_liquidations`, `_evolutions` |
| `exchange_rates` | `_rate`, `_rates_multi`, `_rate_history` |
| `audit_log` | *(nuevo)* |

*Se descartan las claves de flags de migración (`*_seed_v*`, `*_purge_*`, `*_reset_v*`) y las de UI (`_dark`, `_brand_*`), que pasan a preferencias locales o configuración de clínica.*

---

## 4. Seguridad y autorización

### 4.1 RLS como perímetro

Con la *anon key* pública por diseño, **toda la seguridad es RLS**. Regla: cada tabla tiene `enable row level security` y políticas explícitas; nunca `using (true)`.

```sql
create function has_permission(perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    join role_permissions rp on rp.role = p.role
    where p.user_id = auth.uid()
      and p.active
      and rp.clinic_id = p.clinic_id
      and (rp.permissions ->> perm)::boolean
  );
$$;
```

Las 10 capacidades de la matriz pasan a ser **reales** (cierra el hallazgo de permisos decorativos), aplicadas dentro de las políticas.

### 4.2 Reglas de acceso por rol

| Recurso | administradora | doctor | secretaria |
|---|---|---|---|
| Pacientes | CRUD | leer/editar clínicos | CRUD demográfico |
| Pagos / gastos | CRUD | leer | crear/leer |
| Configuración y usuarios | CRUD | — | — |
| Consentimientos / récipes | CRUD | CRUD | leer |

### 4.3 Kiosco QR anónimo (sin sesión)

El rol `anon` **no** tiene acceso a ninguna tabla. Solo puede ejecutar una RPC:

```sql
create function submit_intake(p_token text, p_payload jsonb) returns json
language plpgsql security definer ...
-- valida token vigente y de un solo uso → inserta intake_submissions
```

Así el formulario público puede *insertar* y nunca *leer*.

### 4.4 Storage

- `clinical-images` → `clinic_id/patient_id/<uuid>.jpg`
- `signatures` → `clinic_id/<uuid>.png`
- Buckets **privados**; acceso mediante URL firmada de corta duración.

---

## 5. Plan por fases

### FASE 0 — Detener la hemorragia (no depende de Supabase)

1. **Purgar PII (C-3):** sacar `src/data/coronaPatientsSeed.ts` del árbol **y del historial** (`git filter-repo`), comunicar a la clínica.
2. **`.gitignore`** con `.data/`, `.env*`, `dist/`, `node_modules/`.
3. **Corregir C-1/C-2** de forma interina mientras se migra.
4. **CI mínimo:** `tsx --test src/utils/*.test.ts` + `tsc --noEmit`.

**Terminado cuando:** no hay PII en el repo y hay un test que demuestra un solo cargo tras aprobar→finalizar.

### FASE 1 — Fundación Supabase (núcleo clínico)

1. Proyecto Supabase (plan Pro) en `sa-east-1` o `us-east-1`.
2. Migraciones versionadas en `supabase/migrations/`:
   - `0001_extensions_and_clinic.sql` — `pgcrypto`, `clinics`, `profiles`, `role_permissions`, `has_permission()`.
   - `0002_core.sql` — `patients`, `doctors`, `appointments`, `blocked_slots`.
   - `0003_finance_ledger.sql` — `charges`, `payments`, `patient_balances`, secuencias, RPC de dinero.
   - `0004_budgets.sql` — `budgets`, `budget_items`, `finalize_budget_item()`.
   - `0005_rls.sql` — políticas por tabla.
   - `0006_audit.sql` — `audit_log` + triggers.
   - `0007_storage.sql` — buckets y políticas.
3. Frontend:
   - `src/lib/supabase.ts` — cliente único.
   - `src/data/repositories/*.ts` — CRUD tipado por dominio.
   - **Mantener la API pública de `DentalContext`** (las ~140 acciones) y reimplementar su interior contra repositorios. **Los 37 componentes no se reescriben.**
   - `LoginScreen.tsx` / `Header.tsx` → `supabase.auth.signInWithPassword` / `signOut`.
   - `src/data/localStorageImporter.ts` — importador **solo administradora**, idempotente, con dry-run y reporte de conflictos.

**Terminado cuando:** dos navegadores con dos usuarios ven el mismo paciente y la misma cita; el saldo coincide con `patient_balances`; RLS bloquea a la secretaria donde debe.

### FASE 2 — Resto de módulos (orden por criticidad)

1. `expenses`, `liquidations`, `installment_plans`.
2. `odontograms`, `secuencia_tratamientos`, `evolutions`.
3. `prescriptions`, `consents`, plantillas personalizadas.
4. `clinical_images` (metadatos + Storage).
5. `intake_*` (kiosco vía RPC).
6. `catalog_items`, `equipment`, `descartables`, `procedure_templates`.
7. `wa_reminders`, `fiscal_receipts`, `cash_closings`, `exchange_rates`.

**Regla:** al migrar cada colección se **elimina su `useEffect` de `localStorage`**. Ningún módulo migrado vuelve a escribir en el navegador.

**Terminado cuando:** `grep dentalcloud_ src` devuelve cero salvo el importador.

### FASE 3 — Cierre y despliegue

1. Retirar `server.ts` y dependencias de Express/dotenv.
2. Hosting estático en Vercel/Cloudflare Pages con dominio propio y HTTPS.
3. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (pública por diseño). **`service_role` nunca en el cliente.**
4. QR generado localmente (`qrcode`) para cerrar A-5.
5. Backups: PITR + export semanal externo.
6. Observabilidad: Sentry + logs Postgres.
7. Higiene: eliminar `@google/genai`, `three`, `motion`; resolver `PatientPortalView`.

---

## 6. Archivos

**Nuevos**
```
supabase/migrations/0001..0007_*.sql
supabase/seed/catalog_items.sql
src/lib/supabase.ts
src/data/repositories/{patients,appointments,budgets,payments,doctors,clinicConfig,expenses,...}.ts
src/data/localStorageImporter.ts
.env.example  ·  .gitignore  ·  .github/workflows/ci.yml
```

**Modificados**
```
package.json                    +@supabase/supabase-js +test  -express -dotenv -three -motion -genai
src/context/DentalContext.tsx   interior → repositorios (misma API pública)
src/components/LoginScreen.tsx  supabase.auth
src/components/Header.tsx       signOut
src/types/dental.ts             tipos Row/Insert/Update
README.md                       setup, migraciones, despliegue
```

**Eliminados (fase 3)**
```
server.ts · src/utils/authServer.ts (+ test) · src/data/coronaPatientsSeed.ts
```

---

## 7. Riesgos

| Riesgo | Severidad | Mitigación |
|---|---|---|
| **RLS mal escrita filtra datos** (anon key pública) | 🔴 Alta | Tests de RLS por rol en CI; nunca `using(true)`; probar con 3 usuarios reales |
| `service_role` se filtra al bundle | 🔴 Alta | Solo `VITE_*` públicas; revisar build; prohibir la key en cliente |
| Recreación de cuentas (hashes scrypt incompatibles) | 🟠 Media | Comunicar a usuarios; forzar cambio de clave; ventana de soporte |
| Doble fuente de verdad durante migración | 🟠 Media | Fases cortas por colección; borrar `useEffect` al migrar |
| Importación inicial pierde datos | 🟠 Media | Dry-run con conteo aceptados/rechazados; dedup por cédula |
| Egress / coste variable | 🟡 Baja | Firmar URLs cortas; comprimir imágenes antes de subir |
| Dependencia de proveedor | 🟡 Baja | SQL estándar + migraciones en repo → exportable a Postgres propio |

---

## 8. Costes

| Ítem | Aproximado |
|---|---|
| Supabase Pro (Postgres + Auth + Storage + PITR) | ~$25/mes |
| Hosting estático | $0–20/mes |
| Dominio | ~$12/año |
| Sentry (free tier inicial) | $0 |

*Free tier posible para arrancar, pero **sin PITR** → no recomendable con datos clínicos reales.*

---

## 9. Verificación

**RLS (crítico)**
1. Crear administradora, doctor y secretaria.
2. Con cada rol, `select * from patients / payments / expenses` desde consola: solo lo permitido.
3. Intentar un `update` prohibido desde el cliente: el servidor debe rechazarlo.

**Dinero (crítico)**
1. Presupuesto $1.000 → aprobar → finalizar sus 2 ítems.
2. Verificar **un** cargo por ítem y `balance_cents = 100000`.
3. Pago de $400 → saldo $600. Emitir recibo del mismo concepto → saldo **sigue** $600.
4. Borrar un pago: el siguiente folio **no** se repite.

**Multiusuario:** dos navegadores, cita creada en uno aparece en el otro; logout revoca acceso.

**Operación:** `npm run build` limpio, `tsc --noEmit` limpio, restauración de backup de prueba, y kiosco `?ficha=<token>` funciona sin sesión y solo inserta.

---

## 10. Cuándo elegir esta opción

**Sí, si:** no hay un perfil técnico que administre servidores; se prioriza cero mantenimiento, backups/PITR incluidos y auth gestionada; el equipo es pequeño y el producto debe salir pronto.

**No, si:** se exige control total del dato on-premise, se quiere evitar dependencia de proveedor, o se prefiere no recrear las cuentas de usuario existentes (→ ver `planVps.md`).

**Veredicto:** para una clínica con equipo reducido y sin administrador de sistemas, **es la opción con menor riesgo operativo**. Su coste real no es dinero sino aceptar RLS como perímetro de seguridad y repetir el alta de usuarios.
