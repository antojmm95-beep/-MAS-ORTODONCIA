# Arquitectura del Sistema — `+ ORTODONCIA` (DentalCloud Pro)

> Documento técnico de arquitectura. Describe el stack, la organización del código, el modelo de datos, la persistencia, el backend, las integraciones externas y los patrones de diseño utilizados.
>
> Última revisión del código: rama `dev` · commit `d125acd`.

---

## 1. Resumen ejecutivo

`+ ORTODONCIA` es una **aplicación web de gestión odontológica** construida como **SPA (Single Page Application)** con React 19, empaquetada por Vite 8 y servida por un **servidor Express 4** escrito en TypeScript (ejecutado con `tsx`). Cubre historia clínica, agenda, odontodiagrama, presupuestos, pagos/facturación fiscal venezolana, consentimientos, récipes, reportes financieros y auto-registro de pacientes vía QR.

La característica arquitectónica más importante: **el sistema es centralizado**. Los datos clínicos y financieros viven en **PostgreSQL** (fuente única de verdad) y los binarios (radiografías, firmas, audios, STL) en **MinIO/S3** con URLs firmadas. El navegador solo conserva preferencias de interfaz y se mantiene sincronizado en vivo por SSE.

> Actualización de esta revisión: se migró de "local-first con `localStorage`" a "PostgreSQL central + MinIO". Ver `docs/RUNBOOK.md` para la operación y `planVps.md` para el diseño de infraestructura.

| Dimensión | Decisión de arquitectura |
|---|---|
| Tipo de aplicación | SPA React (un solo `index.html`, un solo `#root`) |
| Enrutamiento | **Sin router**: navegación por estado (`currentTab`) + query params para deep-links |
| Estado global | **Un único Context** (`DentalContext`) con ~140 acciones |
| Backend | Express: auth/usuarios + workspace de datos + archivos + kiosco público |
| Persistencia de negocio | **PostgreSQL** (`app_records` JSONB + índices únicos de idempotencia) |
| Persistencia de auth | **PostgreSQL** (`users`, `revoked_tokens`); hashes scrypt heredados se importan |
| Binarios | **MinIO/S3** (bucket privado, URLs firmadas HMAC) |
| Navegador | Solo preferencias de UI (`dentalcloud_dark`, tema); **sin datos clínicos** |
| Multi-usuario real | **Sí** (SSE + ledger idempotente en la base) |
| Clínica / multi-sede | `clinic_id` tomado de la **sesión**, no de un header del cliente |

---

## 2. Stack tecnológico

### 2.1 Runtime y scripts (`package.json`)

- **Nombre interno:** `react-example` · versión `0.0.0` · `"type": "module"` (ESM puro) · `private: true`.
- Gestor de paquetes: hay `bun.lock` (se instala/ejecuta con **Bun**), aunque los scripts están escritos para npm.

| Script | Comando | Propósito |
|---|---|---|
| `dev` | `tsx server.ts` | Arranca Express + Vite en middleware mode (HMR) |
| `build` | `vite build` | Genera bundle de producción en `dist/` |
| `start` | `node server.ts` | Producción: sirve `dist/` (requiere `NODE_ENV=production`) |
| `preview` | `vite preview` | Previsualiza el build |
| `clean` | `rm -rf dist server.js` | Limpieza de artefactos |
| `lint` | `tsc --noEmit` | Type-check sin emisión |

### 2.2 Dependencias de runtime

| Librería | Versión | Uso real en el proyecto |
|---|---|---|
| `react` / `react-dom` | ^19.0.1 | UI. Sin router. |
| `express` | ^4.21.2 | Servidor API auth + estáticos/Serve del SPA |
| `vite` | ^8.3.0 | Bundler y dev server |
| `@vitejs/plugin-react` | ^6.1.1 | Plugin React (Fast Refresh) |
| `@tailwindcss/vite` + `tailwindcss` | ^4.3.3 | Tailwind v4 vía plugin (sin `tailwind.config.js`; tema en CSS) |
| `lucide-react` | ^0.546.0 | Iconografía en todas las vistas |
| `jspdf` | ^4.2.1 | Generación de PDFs (récipes, presupuestos, consentimientos, cierres, gastos) |
| `pdfjs-dist` | ^6.5.438 | Extracción de texto de PDFs para importar pacientes |
| `xlsx` | ^0.18.5 | Import/export Excel/CSV de pacientes |
| `dotenv` | ^17.2.3 | Variables de entorno en `server.ts` |
| `@google/genai` | ^2.4.0 | **Declarado, sin importar** (residuo de plantilla AI Studio) |
| `three` + `@types/three` | ^0.187.0 | **Declarado, sin importar** (visor 3D no implementado) |
| `motion` | ^12.23.24 | **Declarado, sin uso** (animaciones son clases Tailwind) |

### 2.3 DevDependencies

`typescript ^7.0.2`, `tsx ^4.21.0`, `esbuild ^0.25.0`, `autoprefixer ^10.4.21`, `@types/node ^22.14.0`, `@types/react(-dom) ^19.3.0`, `@types/express ^4.17.21`.

### 2.4 Configuración TypeScript (`tsconfig.json`)

- `target: ES2022`, `module: ESNext`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`.
- `noEmit: true`, `isolatedModules`, `moduleDetection: "force"`, `allowImportingTsExtensions`, `allowJs`, `skipLibCheck`.
- Alias de path: **`@/*` → `./*`** (raíz del proyecto, **no** `src/`).
- `types: ["vite/client"]`, `experimentalDecorators`, `useDefineForClassFields: false`, `exclude: ["dist"]`.
- **No hay `strict: true`** → tipado laxo pese a tener contratos de dominio completos.

### 2.5 Configuración Vite (`vite.config.ts`)

- Plugins: `react()` y `tailwindcss()`.
- Alias `@` → `path.resolve(__dirname, '.')` (coherente con `tsconfig`).
- `server.hmr` se desactiva si `DISABLE_HMR === 'true'` (y `watch: null`) para reducir CPU durante edición asistida por agentes.
- `build.outputDir` por defecto: `dist/`.

### 2.6 Shell HTML (`index.html`)

- `lang="es"`, `<html class="light">`, título "DentalCloud Pro - Gestión Odontológica".
- Google Fonts: **Playfair Display** (display), **Plus Jakarta Sans** (sans), **JetBrains Mono** (mono).
- Punto de montaje: `<div id="root">` + `<script type="module" src="/src/main.tsx">`.
- `body` con utilidades Tailwind inline para fondo claro (`#FDF8FA`) / oscuro (`#150E14`).

---

## 3. Estructura de directorios

```
- MAS-ORTODONCIA/
├── index.html                    # Shell HTML de la SPA
├── server.ts                     # Servidor Express (API auth/usuarios + Vite/estáticos)
├── vite.config.ts                # Bundler + Tailwind + alias @
├── tsconfig.json                 # TS ES2022, noEmit, paths @/*
├── package.json / bun.lock       # Dependencias y scripts
├── metadata.json                 # Metadatos AI Studio (heredado)
├── README.md                     # Guía AI Studio (desactualizada)
├── public/
│   └── assets/aistudio/          # PDFs, MP4 y capturas de demostración
├── .data/
│   └── users.json                # Store de usuarios (generado en runtime, mode 0600)
└── src/
    ├── main.tsx                  # Entry React (createRoot)
    ├── App.tsx                   # Shell: gate de auth/kiosco, layout, switch de tabs, modales globales
    ├── index.css                 # Tailwind v4 + @theme + CSS vars + utilidades de impresión
    ├── components/               # 37 archivos .tsx (vistas + componentes de soporte + modales)
    ├── context/
    │   └── DentalContext.tsx     # ÚNICO store global (~2.900 líneas)
    ├── data/
    │   ├── mockData.ts           # Catálogos/semillas (tratamientos, vademécum, defaults)
    │   └── coronaPatientsSeed.ts # Padrón real migrado (~25.800 líneas, usado en tests)
    ├── types/
    │   └── dental.ts             # Contratos de dominio (~870 líneas, 80+ interfaces)
    └── utils/                    # 26 archivos .ts — lógica pura, cálculos, PDFs, parsers + tests
```

### Convenciones de organización

- **No hay `pages/` ni `hooks/`**: cada pantalla es un `*View.tsx` dentro de `components/`.
- La lógica de negocio vive **fuera de los componentes**, en `src/utils/*` (funciones puras y testeables).
- Un **único Context global** en lugar de Redux/Zustand/Jotai.
- Tema declarado con **`@theme`** en CSS (Tailwind v4 CSS-first), sin `tailwind.config.js`.

---

## 4. Arquitectura del frontend

### 4.1 Punto de entrada y shell

- `src/main.tsx`: `createRoot(document.getElementById('root')!).render(<App />)` + `import './index.css'`.
- `src/App.tsx` (~266 líneas) envuelve todo en `<DentalProvider>` y renderiza `DentalAppMain`, que decide en **cascada** el modo de render:
  1. **Modo kiosco / QR** → `QrPatientIntakeShell` (si `qrRoute.isQrIntakeLocked || isPatientKioskLocked`). Detectado desde la URL con `parseQrIntakeRoute()` (`src/utils/qrIntakeMode.ts`).
  2. **Login** → `LoginScreen` (si `!currentUser`; incluye modo *first-run* si el sistema no está inicializado).
  3. **App completa** → `Header` + `Sidebar` + `<main>` con la vista activa + toasts + modales globales.

### 4.2 "Rutas" (tabs)

No hay router. La navegación es un `switch` sobre `currentTab: NavTab`, tipado en `DentalContext.tsx`:

`inicio · agenda · pacientes · fichas_ingreso · doctores · odontograma · presupuestos · secuencia_ttos · imagenes · pagos · multi_pagos · cuotas · tabulador · administracion · rendimiento · reportes · recipes · consentimientos · whatsapp · configuracion`

El menú lateral (`Sidebar.tsx`) agrupa esas 20 pestañas en **6 grupos**:

| Grupo | Pestañas |
|---|---|
| Principal | Tablero de Inicio, Agendas & Salas |
| Contactos & Ingreso | Historia Clínica, Fichas de Ingreso (QR) |
| Clínica y Archivos | Odontodiagrama, Secuencia de Ttos, Archivos Digitales, Récipes Médicos, Consentimiento |
| Caja y Presupuestos | Presupuestos & Fases, Gestión de Cuotas, Multi-Pagos SENIAT, Cajas y Recibos, Tabulador & Tasa |
| Marketing & Personal | WhatsApp & Campañas, Doctores & Liquidación, Rendimiento & Costos, Reportes & Balance |
| Administración | Gastos & Contabilidad, Configuración & Roles |

Las pestañas con **ámbito de paciente** (`PATIENT_SCOPED_TABS`: `pacientes, odontograma, presupuestos, secuencia_ttos, imagenes, recipes, consentimientos`) muestran `<PatientBanner />` con los datos del paciente activo.

### 4.3 Componentes (`src/components/`, 37 archivos)

**Vistas principales**

| Archivo | ~Líneas | Propósito |
|---|---|---|
| `ClinicalHistoryView.tsx` | 1.888 | Historia clínica, alta/edición de pacientes, importación Excel/CSV/PDF |
| `ConsentView.tsx` | 2.013 | Consentimientos informados + firma del paciente |
| `PaymentsView.tsx` | 1.689 | Cajas, recibos, cierres de caja |
| `BudgetView.tsx` | 1.401 | Presupuestos por fases |
| `RendimientoView.tsx` | 1.341 | Costeo hora-sillón, descartables, depreciación |
| `DoctoresView.tsx` | 1.263 | Doctores, usuarios y liquidaciones |
| `AgendaView.tsx` | 1.105 | Agenda semanal/mensual, salas, bloqueos, dispatch de recordatorios |
| `SpecialtySubHistories.tsx` | 1.546 | Sub-historias de ortodoncia / endodoncia / cirugía e implantes |
| `SecuenciaTratamientosView.tsx` | 944 | Secuencia de tratamientos + grabación de audio |
| `RecipesView.tsx` | 933 | Récipes médicos + firma del doctor |
| `ConfiguracionView.tsx` | 873 | Configuración de clínica, roles, importación y respaldos |
| `HomeDashboardView.tsx` | 794 | Tablero de inicio, KPIs, tasas |
| `CuotasTabuladorView.tsx` | 778 | Cuotas/financiamiento + tabulador editable |
| `MultiPagosView.tsx` | 768 | Multi-pagos y facturación SENIAT |
| `OdontogramView.tsx` | 766 | Odontodiagrama FDI por superficies/piezas |
| `FichasIngresoView.tsx` | 752 | Plantillas de fichas + QR de auto-registro |
| `ClinicalImagesView.tsx` | 719 | Fotos/radiografías (webcam/canvas → dataURL) |
| `AdministracionView.tsx` | 717 | Gastos y contabilidad |
| `ReportsView.tsx` | 713 | 7 modelos de reporte y balance |
| `WhatsAppCenter.tsx` | 682 | Segmentación de contactos y campañas WhatsApp |

**Componentes de soporte**: `Header`, `Sidebar`, `PatientBanner`, `LoginScreen`, `QrPatientIntakeShell`, `PatientSearchModal`, `EmptyPatientState`, `ClinicLogoMark`, `OdontogramTooth`.

**Modales**: `NewPatientModal`, `NewAppointmentModal`, `AgendaDispatchModal`, `RecipeDocumentModal`, `PresupuestoDocumentModal`, `CashClosingPdfModal`, `ExpenseReceiptModal`.

> Nota: `PatientPortalView.tsx` existe pero **no está enrutado** en `App.tsx` (código huérfano).

### 4.4 Estado global — `DentalContext.tsx`

**Patrón:** Context + `useState` por colección (sin reducer, sin librería externa).

- Cada colección se **hidrata de forma lazy** con `safeParseJson(key, fallback)` y se **persiste** con un `useEffect` por colección (write-through a `localStorage`).
- Bloques de estado:
  - **Auth:** `authToken`, `currentUser`, `authStatus`, `managedUsers`. El token **vive solo en memoria React** (nunca en storage).
  - **UI/Navegación:** `currentRole`, `currentTab`, `isDarkMode`, `isPatientKioskLocked`, `toastMessage`.
  - **Divisas:** `rates` (`usdBcv`, `eurBcv`, `binanceUsdt`), `exchangeRate`, `rateHistory`, `isSyncingRates`.
  - **Dominio (~30 colecciones):** `patients`, `appointments`, `budgets`, `payments`, `evolutions`, `prescriptions`, `consents`, `customConsentTemplates`, `waReminders`, `odontograms`, `odontogramControls`, `secuenciaTratamientos`, `clinicalImages`, `doctors`, `activeDoctor`, `seniatInvoices`, `expenses`, `equipment`, `descartables`, `procedureTemplates`, `installmentPlans`, `catalogItems`, `vademecumItems`, `intakeTemplates`, `intakeSubmissions`, `blockedSlots`, `liquidations`, `clinicConfig`, `rolePermissions`, `cashClosings`, `pendingCheckoutItems`.
- El contrato expone **~140 acciones** (`addPatient`, `recordPayment`, `setToothSurface`, `registerCashClosing`, `createInstallmentPlan`, `emitFacturaSeniat`, `generateLiquidation`, `updateRolePermission`, …).
- Consumo vía hook `useDental()`, que lanza error si se usa fuera del provider.

**Helpers tolerantes a fallos** (`safeStorageGet/Set/Remove`, `safeParseJson`) capturan `SecurityError` y `QuotaExceededError` (WebViews de escáner QR, cuota llena por imágenes base64).

### 4.5 Estilos y tematización

- **Tailwind CSS v4** (CSS-first): `src/index.css` define `@import "tailwindcss"`, `@custom-variant dark`, y un bloque `@theme` que reemplaza la paleta `sky`/`slate` por tonos rosa-cuarzo/malva.
- **Tema dinámico** (`src/utils/themePalette.ts`): 7 presets (`rosa_pastel`, `lavanda_suave`, `menta_clinica`, `zafiro_dental`, `coral_durazno`, `champan_dorado`, `salvia_esmeralda`) + color HEX personalizado. `buildThemeCssVariables()` calcula escalas HSL y contraste WCAG AA (`ensureAccessibleAccentHex`), y `applyThemeToDocument()` inyecta CSS custom properties en `document.documentElement`.
- **Dark mode** por clase en `<html>` (persistido en `dentalcloud_dark`).
- Utilidades `@media print` (`.print-area`, `.no-print`) para documentos legales imprimibles.

---

## 5. Arquitectura del backend — `server.ts`

Servidor **Express 4** en TypeScript, ejecutado con `tsx` (sin compilar). Configuración:

```ts
PORT            = process.env.PORT || 3000
SESSION_SECRET  = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex')  // efímero si no se define
ADMIN_PASSCODE  = process.env.ADMIN_PASSCODE || ''
usersFilePath   = resolveSafeUserStorePath(process.cwd())   // <cwd>/.data/users.json
```

### 5.1 Middlewares y guardas

- `app.disable('x-powered-by')`, `express.json({ limit: '1mb' })`.
- `extractBearerToken(req)` — lee `Authorization: Bearer <token>`.
- `requireAuth` — valida el token firmado (`verifySignedSessionToken`), comprueba revocación (`revokedTokenJtis`) y resuelve el usuario desde el store (o crea un `env-admin` virtual si `ADMIN_PASSCODE` está configurado).
- `requireAdmin` — restringe a rol `administradora`.
- `withStoreLock` — mutex por promesa encadenada que serializa lectura-modificación-escritura del JSON de usuarios.

### 5.2 Endpoints (todos bajo `/api`)

| Método | Ruta | Guarda | Función |
|---|---|---|---|
| GET | `/api/auth/status` | — | `{ initialized, envPasscodeConfigured }` |
| POST | `/api/auth/bootstrap` | — | Crea la primera administradora (falla si ya existen usuarios o hay `ADMIN_PASSCODE`) → `201 {token, user}` |
| POST | `/api/auth/login` | — | `{username,password}` → `{token, user}`; actualiza `lastLoginAt` |
| POST | `/api/auth/logout` | `requireAuth` | Revoca el `jti` del token |
| GET | `/api/auth/me` | `requireAuth` | `{user}` |
| GET | `/api/users` | `requireAuth` + `requireAdmin` | Lista saneada de usuarios |
| POST | `/api/users` | `requireAuth` + `requireAdmin` | Crear usuario |
| PUT | `/api/users/:id` | `requireAuth` + `requireAdmin` | Actualizar usuario |
| DELETE | `/api/users/:id` | `requireAuth` + `requireAdmin` | Eliminar usuario |
| GET | `/api/workspace` | `requireAuth` | Snapshot completo del workspace (con URLs firmadas) |
| POST | `/api/workspace/sync` | `requireAuth` | Sincronización por diffs (upserts/bajas/singletons/folios) |
| GET | `/api/workspace/events` | `requireAuth` | SSE con las colecciones modificadas por otros navegadores |
| GET | `/api/workspace/folios` | `requireAuth` | Contadores de folios |
| POST | `/api/files` | `requireAuth` | Subida de binario (raw o JSON) a MinIO/S3 |
| GET | `/api/files/:id` | firma o `requireAuth` | Descarga con URL firmada o sesión |
| DELETE | `/api/files/:id` | `requireAuth` | Baja lógica de un archivo |
| POST | `/api/tokens` | `requireAuth` | Crear token de ficha pública (kiosco) |
| GET | `/api/public/intake/:token` | token | Plantilla + marca (sin datos clínicos) |
| POST | `/api/public/intake/:token` | token | **Solo inserta** una ficha pendiente |
| GET | `/api/health` | — | Estado de PostgreSQL y almacenamiento |

**Alcance de clínica:** `clinic_id` se toma de la **sesión autenticada** (`req.authClinicId`), no del header `X-Clinic-Id`, que solo queda como respaldo de desarrollo.

### 5.3 Montaje del frontend

- **Dev:** importa `vite` dinámicamente y usa `createViteServer({ server: { middlewareMode: true }, appType: 'spa' })` → `app.use(vite.middlewares)`. Un solo proceso sirve API + SPA con HMR.
- **Producción:** `express.static(dist)` + fallback `app.get('*')` → `dist/index.html`.
- Escucha en `0.0.0.0:PORT`.

### 5.4 Autenticación server-side — `src/utils/authServer.ts` (~449 líneas)

- Hash de contraseñas con **`crypto.scrypt`** (`N=16384, r=8, p=1`, keylen 64) + salt aleatorio de 16 bytes.
- Comparaciones en tiempo constante (`crypto.timingSafeEqual`).
- Sesión **stateless** tipo JWT propio: `base64url(payload).HMAC-SHA256(secret)`. Payload `{userId, username, role, fullName, doctorId?, doctorName?, jti, iat, exp}`; **TTL 12 h**.
- Validaciones: usuario 3–48 chars (`[a-zA-Z0-9._-]`), clave 6–128, rol `administradora|doctor|secretaria`.
- Reglas de integridad: no eliminar/suspender la última administradora activa; no borrar el usuario con sesión activa.
- Persistencia: `resolveSafeUserStorePath` fuerza `<cwd>/.data/users.json` (valida prefijo contra traversal) y escribe con `mode 0o600`.
- Sanitización de salida (`sanitizePublicUser`): nunca expone `salt`/`passwordHash`.

> **Importante:** el backend **solo** gestiona el padrón de usuarios. Los datos clínicos y financieros **no tienen API**.

---

## 6. Modelo de datos y persistencia

El sistema tiene **dos almacenes independientes**:

> Nota: "dos almacenes" ahora significa PostgreSQL (datos) y MinIO (binarios). La autenticación comparte el mismo PostgreSQL.

### 6.1 Datos de negocio → PostgreSQL (fuente de verdad)

- Cada entidad es una fila de `app_records (clinic_id, collection, record_id, data jsonb)`.
- Índices únicos parciales hacen **estructuralmente imposible** el doble registro de `charges`, pagos (por `idempotencyKey`, `treatmentRefId` y `receiptNumber`) y facturas.
- Singletons (configuración, permisos, odontogramas, tasas) viven en `app_singletons`.
- Los folios son monotonónicos en `folio_counters` (nunca retroceden al borrar).
- El cliente sincroniza por diffs vía `POST /api/workspace/sync` y recibe cambios ajenos por `GET /api/workspace/events` (SSE).

**Saldo derivado:** `patients.balance` dejó de ser un campo mutable. Se calcula como `Σ cargos − Σ pagos` (`src/utils/patientBalances.ts`), de modo que dos dispositivos que cobran a la vez no se pisan.

### 6.2 Usuarios/credenciales → PostgreSQL

- Tabla `users` con los hashes **scrypt** heredados (importados una vez desde `.data/users.json`, sin recrear contraseñas).
- Sesiones HMAC con `jti`; revocación persistente en `revoked_tokens` (sobrevive reinicios).
- `clinic_id` forma parte del registro y de la sesión.

### 6.3 Binarios → MinIO/S3

- Bucket privado; la base solo guarda metadatos en `file_objects`.
- El navegador recibe URLs firmadas (`?expires=&sig=`), re-firmadas en cada carga del workspace.
- Las firmas se materializan como data URL **solo al generar un PDF**, nunca en el estado persistido.
- Al borrar un registro se marcan sus archivos como eliminados (sin objetos huérfanos servibles).

### 6.4 Kiosco QR anónimo

- `POST /api/tokens` (con sesión) crea un enlace con token de vigencia limitada.
- `GET /api/public/intake/:token` devuelve solo la plantilla y la marca.
- `POST /api/public/intake/:token` **solo inserta** una ficha pendiente; nunca lee datos clínicos.

### 6.5 Principales entidades de dominio (`src/types/dental.ts`)

| Entidad | Campos clave |
|---|---|
| `Patient` | `id, historyNumber, firstName, lastName, cedula, birthDate, age, gender, phones, email, address, allergies[], systemicConditions[], balance, totalBilled, patientInactive, notificationsBlocked, deceasedDate, assignedDoctor…` |
| `Appointment` | `patientId, date, time, durationMinutes, box, dentistName, status, notes, waReminderSent, waConfirmed, googleCalendarSync…` |
| `Budget` / `BudgetItem` | `folio, patientId, items[], subtotal, discountTotal, total, status, paymentPlan, customPhases[]` |
| `PaymentReceipt` | `folio, patientId, date, amount, currency, method, reference, concept, cashier` |
| `ToothCondition` | `number, wholeStatus, surfaces{V,L,M,D,O}, notes, treatmentName, cost, statusSequence, implantCadCam{…}` |
| `InformedConsent` | `folio, procedureType, content, risks[], customClauses[], doctor, patientSignature, isSigned, consentDecision…` |
| `MedicalPrescription` | `folio, patientId, medications[], generalIndications, signed, signatureDataUrl` |
| `InstallmentPlan` / `Installment` | `totalUsd, downPaymentUsd, installmentsCount, installments[]` |
| `FacturaElectronicaSeniat` | `invoiceNumber, controlNumber, subtotalUsd, igtfAmountUsd, totalUsd, hashFirma, qrData` |
| `ClinicExpense` | `category, provider, concept, invoiceNumber, controlNumberSeniat, amountUsd, method, paid, monthCorrelation` |
| `CashClosingRecord` | `period, incomesUsd, expensesUsd, expectedCashUsd, countedCashUsd, cashDifferenceUsd` |
| `DoctorLiquidation` | `doctorName, from, to, grossUsd, commissionPct, payoutUsd, clinicShareUsd` |
| `Doctor` | `name, specialty, cov, mpps, rif, commissionPct, box, active` |
| `IntakeFormTemplate` / `IntakeSubmission` | Plantillas de ficha QR y envíos (`status: pendiente_revision / paciente_creado`) |

---

## 7. Flujo de arranque

1. `bun run dev` / `npm run dev` → `tsx server.ts`.
2. `server.ts` carga `dotenv/config`, resuelve config y arranca Express.
3. En dev monta **Vite en middleware mode** → cualquier `GET /` sirve `index.html`.
4. `index.html` carga fuentes y `<script type="module" src="/src/main.tsx">`.
5. `src/main.tsx` → `createRoot(#root).render(<App/>)` + `import './index.css'`.
6. `DentalProvider` al montar:
   - hidrata cada colección desde `localStorage`;
   - ejecuta `refreshAuthStatus()` → `GET /api/auth/status`;
   - lanza `syncExchangeRatesNow()` + `setInterval` cada **3 min** si `rates.autoSyncEnabled` (timeout 4.5 s).
7. `DentalAppMain` decide: **kiosco QR** → **LoginScreen** → **app completa** (`currentTab='inicio'`).

---

## 8. Integraciones externas

| Servicio | Dónde | Tipo |
|---|---|---|
| **DólarAPI VE** (`ve.dolarapi.com/v1/dolares` y `/v1/euros`) | `DentalContext.tsx` | `fetch` real con `AbortController` (4.5 s); auto-sync cada 3 min |
| **Binance USDT** | `MultiCurrencyRates.binanceUsdt` | Valor manual/derivado (sin endpoint) |
| **WhatsApp** (`wa.me/<tel>?text=`) | agenda, campañas, recibos, récipes, cumpleaños | Deep-link (no API oficial) |
| **Google Calendar** (`calendar.google.com/render?action=TEMPLATE…`) | `syncAppointmentWithGoogleCalendar` | Deep-link "añadir a calendario" (sin OAuth) |
| **QR Server API** (`api.qrserver.com`) | fichas de ingreso, handoff, facturas | Generación de imágenes QR |
| **Unsplash** | fotos placeholder | Imágenes de ejemplo |
| **Google Fonts** | `index.html` | Tipografías |
| **Correo** (`mailto:` con BCC) | dispatch de agenda, presupuestos | No SMTP/API |
| **SENIAT (Venezuela)** | `emitFacturaSeniat`, IGTF 3%, números de control | **Simulado localmente** (sin endpoint fiscal real) |
| **Gemini / `@google/genai`** | — | **Sin uso** (residuo de plantilla) |

Variables de entorno realmente leídas: `PORT`, `SESSION_SECRET`, `ADMIN_PASSCODE`, `NODE_ENV`, `DISABLE_HMR`. **No hay `.env` en el repo** — debe crearse.

---

## 9. Patrones de diseño y convenciones

### Arquitectura y estado
- **Single-Context Store** ("god context"): un `DentalContext` con ~140 acciones; sin librería de estado externa.
- **SPA sin router**: navegación por `currentTab` + render condicional; deep-links como query params (`?ficha`, `?historia_qr`, `?ingreso_qr`).
- **Lazy hydration** + **write-through persistence** (`useEffect` por colección, sin debounce).
- **Backend mínimo / local-first**: solo auth es real; el resto del dominio es local.

### Patrones React
- Componentes **funcionales + `React.FC`**, props tipadas por `interface ...Props`, export nombrado (`export const XView`).
- **Modales controlados por props** (`isOpen`, `onClose`), elevados a `App.tsx` (globales) o a la vista.
- **Modales "inline"** sin portal (`<div className="fixed inset-0 z-50 ...">`).
- Toast único global (`toastMessage` + `showToast`).
- Firma manuscrita con **`<canvas>` + PointerEvents** → `toDataURL('image/png')`.

### Lógica de negocio
- **Utilidades puras** en `src/utils/` (cálculos, formateo, parsers, generación de PDFs) separadas de la UI.
- **Tests con `node:test`** (sin Jest/Vitest): 8 archivos `.test.ts` en `src/utils/` (`authServer`, `dentalCalc`, `agendaDispatch`, `rendimientoCalc`, `doctorManagement`, `specialtyHistory`, `customConsents`, `themePalette`), 93 casos. Se ejecutan con `node --test` / `tsx --test` (no hay script npm dedicado).
- **Validación defensiva** centralizada en `patientImportParser.ts`.
- **PDF builders** en `src/utils/*PdfExport.ts` + `*Document.ts`: cada documento separa *doc builder* (`buildXxxPdfDoc → {doc, filename}`) de *export* (`exportXxxPdf`), permitiendo testear en Node sin navegador.

### Convenciones de nombrado
- Dominio **en español** (`Paciente`, `Presupuesto`, `Cuota`, `Cierre`, `Consentimiento`, `Liquidacion`) mezclado con inglés en infraestructura (`View`, `Modal`, `Provider`, `Input`).
- IDs con prefijo semántico + timestamp (`pat-`, `bud-`, `rate-`, `usr-`, `tpl-`, `desc-`, `exp-`, `eq-`, `blk-`, `close-`).
- Folios con padding numérico (`padStart(7,'0')`).

---

## 10. Archivos clave (tabla resumen)

| Ruta | ~Líneas | Propósito |
|---|---|---|
| `index.html` | 21 | Shell SPA, fuentes, `#root` |
| `server.ts` | 282 | Express: API auth/usuarios + Vite middleware / `dist` |
| `src/main.tsx` | 4 | `createRoot` + CSS |
| `src/App.tsx` | 266 | Shell, gate auth/kiosco, switch de 20 tabs, modales globales |
| `src/context/DentalContext.tsx` | 2.923 | Estado global, persistencia localStorage, tasas, cliente de auth |
| `src/types/dental.ts` | 870 | Contratos de dominio (80+ interfaces) |
| `src/data/mockData.ts` | 694 | Semillas: catálogo, vademécum, defaults, matriz de permisos |
| `src/data/coronaPatientsSeed.ts` | 25.845 | Padrón real de pacientes migrado |
| `src/index.css` | 101 | Tailwind v4, `@theme`, CSS vars, print |
| `src/utils/authServer.ts` | 449 | scrypt, tokens HMAC, validaciones, CRUD usuarios, store JSON |
| `src/utils/dentalCalc.ts` | 770 | Cálculos de presupuesto/cuotas/tasas, WhatsApp, ICS |
| `src/utils/themePalette.ts` | ~330 | Presets de color, HSL/contraste WCAG, inyección de CSS vars |
| `src/utils/patientImportParser.ts` | ~620 | Parsers Excel/CSV/PDF + validadores |
| `src/utils/agendaDispatch.ts` | ~700 | Filtrado/agrupación de citas, payloads de email, slots |
| `src/utils/rendimientoCalc.ts` | ~300 | Costos de descartables, depreciación, honorarios/utilidad |
| `src/utils/specialtyHistory.ts` | 253 | Sub-historias inmutables orto/endo/cirugía |
| `src/utils/consentDocument.ts` | ~450 | Plantillas legales de consentimiento |
| `src/utils/qrIntakeMode.ts` | ~200 | Detección de kiosco, URLs QR y handoff |
| `src/utils/clinicBranding.ts` | ~100 | Marca, logo → dataURL, logo en PDF |
| `src/utils/*PdfExport.ts` + `*Document.ts` | 300–430 c/u | Generación de PDFs con `jspdf` |

---

## 11. Decisiones, limitaciones y deuda técnica

Resueltas en la migración a PostgreSQL/MinIO:

- ✅ **Backend de datos central**: PostgreSQL es fuente única; multi-dispositivo con SSE; respaldos vía `scripts/backup.sh`.
- ✅ **Imágenes y firmas fuera del navegador**: MinIO/S3 con URLs firmadas; el navegador no guarda datos clínicos.
- ✅ **PII fuera del repositorio**: `coronaPatientsSeed.ts` eliminado; los tests usan un fixture anonimizado.
- ✅ **`.gitignore`** presente (`.data/`, `.env*`, `backups/`).
- ✅ **Folios monotónicos** en `folio_counters`; **doble cobro imposible** por índices únicos.
- ✅ **Rate-limit de login** y revocación de sesiones persistente.

Pendiente:

1. **Dependencias sin uso**: `@google/genai`, `three`, `motion` pueden eliminarse.
2. **Visor 3D STL/CAD-CAM no implementado** pese a existir `ClinicalImage.stlDataBase64`.
3. **`PatientPortalView` huérfano**: implementado pero no enrutado en `App.tsx`.
4. **Matriz de permisos casi decorativa**: solo `configurar_clinica` se aplica en la UI; las otras capacidades se editan pero no bloquean en el servidor.
5. **Sin tests de UI** (no hay Testing Library/Playwright); sí hay pruebas de lógica y de integridad de datos (`node:test`).
6. **`tsconfig` sin `strict`/`noUncheckedIndexedAccess`** → menor seguridad de tipos.
7. **`README.md` y `metadata.json`** siguen siendo los de la plantilla AI Studio (Gemini) y no describen la app real.

---

*Documento generado a partir del análisis del código fuente en la rama `dev`.*
