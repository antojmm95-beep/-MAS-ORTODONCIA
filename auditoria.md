# Auditoría Técnica — `+ ORTODONCIA` (DentalCloud Pro)

**Fecha:** 1 de diciembre de 2026
**Rama auditada:** `dev` · commit `d125acd` ("Add files via upload")
**Alcance:** seguridad, integridad financiera, privacidad de datos, calidad de código, operación y cumplimiento.
**Método:** revisión estática del código fuente (`server.ts`, `src/context/DentalContext.tsx`, `src/utils/*`, `src/components/*`, configuración), verificación de archivos expuestos y búsqueda de patrones de riesgo.

> **Limitación de la auditoría:** el repositorio **no tiene `node_modules` instalado**, por lo que **no fue posible ejecutar** `tsc --noEmit` (typecheck), `vite build` ni los 96 casos de prueba de `src/utils/*.test.ts`. Las conclusiones sobre funcionamiento se basan en lectura de código, no en ejecución. Los puntos marcados como *"requiere verificación"* no pudieron confirmarse en runtime.

---

## 1. Veredicto general

| Área | Nota | Estado |
|---|---|---|
| Funcionalidad / alcance | 9/10 | Muy completo para una clínica odontológica |
| Seguridad del backend (auth) | 7/10 | Bien construido en lo que hace, pero incompleto |
| Autorización / control de acceso | 3/10 | Solo protege usuarios; los datos no tienen autorización |
| Integridad financiera | 3/10 | **Doble facturación confirmada** |
| Privacidad / protección de datos | 1/10 | **PII real de 776 pacientes en el repositorio** |
| Persistencia / confiabilidad | 2/10 | Todo en `localStorage`, sin respaldo ni multiusuario |
| Calidad y mantenibilidad | 5/10 | Lógica pura testeada, pero un "god context" de ~2.900 líneas |
| Operación / despliegue | 4/10 | Sin `.gitignore`, sin CI, sin headers de seguridad |

**Conclusión en una frase:** el producto es funcionalmente ambicioso y su capa de autenticación está bien ejecutada, pero **no está listo para uso clínico real**: pierde datos al limpiar el navegador, duplica deuda de pacientes, no cumple requisitos de privacidad de historias clínicas y expone información personal identificable en el control de versiones.

---

## 2. Hallazgos por severidad

### 🔴 CRÍTICO

#### C-1. Doble facturación del paciente al "Aceptar y Facturar"

**Evidencia:**
- `src/components/BudgetView.tsx:296-310` — `handleAcceptAndBill()` llama `updateBudgetStatus(budgetId, 'aprobado')` y además añade `addPendingCheckoutItem` por cada ítem facturable.
- `src/context/DentalContext.tsx:1560-1571` — al pasar a `'aprobado'`, suma **el total completo del presupuesto** a `balance` y `totalBilled` del paciente.
- `src/context/DentalContext.tsx:1473-1482` — al finalizar **cada ítem** (`updateBudgetItem` con `status:'finalizado'`), **vuelve a sumar** `computedTotal` a `balance` y `totalBilled`.
- `src/context/DentalContext.tsx:1465-1471` — y además vuelve a crear un `addPendingCheckoutItem` del mismo tratamiento.

**Impacto:** un presupuesto de $1.000 aprobado y luego finalizado ítem por ítem deja al paciente con **$2.000 de deuda**. En Cuentas por Cobrar aparecen **ítems duplicados**. Es un error contable directo sobre dinero real del negocio.

**Recomendación:** definir una única fuente de verdad para el cargo (`budget.total` al aprobar **o** el cargo por ítem al finalizar, nunca ambos). Añadir un flag `billedAt`/`charged:boolean` por ítem y por presupuesto, y un test de regresión que verifique `balance` tras el ciclo completo.

---

#### C-2. Doble descuento de saldo entre pago manual y factura SENIAT

**Evidencia:**
- `DentalContext.tsx:1588-1596` — `recordPayment()` resta `amount` del `balance`.
- `DentalContext.tsx:1931-1940` — `emitFacturaSeniat()` resta `subtotalUsd` del `balance` **y además** crea automáticamente un `PaymentReceipt` en la caja (`:1943-1956`).

**Impacto:** si el mismo cobro se registra como pago y luego se emite la factura fiscal del mismo monto, el saldo se descuenta **dos veces**. El paciente queda con deuda de menos o saldo cero incorrecto, y el libro de caja registra ingresos que no corresponden.

**Recomendación:** que la factura SENIAT sea el único punto que descuenta saldo cuando se emite desde Multi-Pagos, y que los recibos manuales no puedan aplicarse a tratamientos ya facturados.

---

#### C-3. Datos personales reales de pacientes en el repositorio (PII)

**Evidencia:**
- `src/data/coronaPatientsSeed.ts` — 25.845 líneas con **776 registros reales**: nombre completo, **cédula**, teléfono, email, edad, grupo sanguíneo, historial y fecha de ingreso. Ejemplo visible en las primeras líneas del archivo.
- No existe `.gitignore`; el archivo está en el árbol de trabajo y en el historial de git.

**Impacto:** exposición de datos de salud y datos personales identificables de personas reales. En Venezuela, la Ley de Infogobierno, la LOPNNA y los deberes de secreto médico profesional convierten esto en un problema legal serio. Cualquiera con acceso al repositorio (o a su historial) tiene el listado completo de pacientes con su historial clínico básico.

**Recomendación inmediata:**
1. Sacar el seed del repositorio y cargarlo solo vía importación local autorizada.
2. Purgar el archivo del historial de git (`git filter-repo`) — no basta con borrarlo en un commit nuevo.
3. Notificar a la clínica y evaluar el deber de comunicación si el repo fue compartido.

---

#### C-4. Persistencia clínica exclusivamente en `localStorage`

**Evidencia:** `src/context/DentalContext.tsx:726-860` — un `useEffect` por colección escribe el JSON completo en `localStorage` (prefijo `dentalcloud_`); no existe ninguna API de datos en `server.ts` (solo `/api/auth/*` y `/api/users`).

**Impacto:**
- **Pérdida total de datos** si el usuario limpia el navegador, cambia de equipo, usa modo incógnito o el navegador aplica `QuotaExceededError` (muy probable con imágenes en base64).
- **No hay multiusuario real**: recepción y doctor trabajan sobre copias distintas.
- **No hay respaldo automático** ni auditoría de accesos.
- **No hay cifrado en reposo** de historias clínicas.

**Recomendación:** migrar a un backend de datos (Postgres + API autenticada) antes de operar con pacientes reales. Mientras tanto, desactivar el uso clínico y exigir exportación JSON manual diaria.

---

#### C-5. `SESSION_SECRET` efímero invalida sesiones y debilita la firma

**Evidencia:** `server.ts:28` — `const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');`

**Impacto:** sin `SESSION_SECRET` definido, cada reinicio genera un secreto nuevo → **todos los tokens emitidos dejan de ser válidos** y todos los usuarios se desconectan. Además, `revokedTokenJtis` (`server.ts:31`) vive en memoria: al reiniciar, los tokens revocados vuelven a ser aceptados.

**Recomendación:** exigir `SESSION_SECRET` en arranque (fallar si falta en producción), persistir la lista de revocación o eliminar el estado en memoria usando tokens rotativos con refresh.

---

#### C-6. Sin protección contra fuerza bruta en el login

**Evidencia:** `server.ts:141-171` — `/api/auth/login` no tiene rate limit, bloqueo por intentos, ni retardo progresivo.

**Impacto:** un atacante puede probar contraseñas ilimitadamente. Con política de mínimo 6 caracteres (`authServer.ts:58`), un ataque de diccionario es viable.

**Recomendación:** `express-rate-limit` por IP + usuario, bloqueo temporal tras N fallos, registro de intentos y contraseña mínima de 10-12 caracteres.

---

### 🟠 ALTO

#### A-1. Autorización solo en el servidor para usuarios; los datos no tienen control de acceso

**Evidencia:** `requireAuth`/`requireAdmin` solo protegen `/api/users` (`server.ts:184-260`). El control de roles en el cliente (`Sidebar.tsx:94-99`, `App.tsx:58`) es cosmético: el "rol" se determina en el navegador y cualquier usuario puede manipular su estado. Como los datos están en `localStorage`, **cualquier persona con acceso físico al navegador ve todas las historias clínicas**, incluido un usuario `doctor` o `secretaria`.

**Impacto:** un/a secretaria puede leer y modificar datos financieros y clínicos sin restricción real. No hay separación efectiva de funciones.

**Recomendación:** mover la autorización al backend junto con los datos; tratar los roles del cliente solo como UX.

---

#### A-2. IDs generados con `Date.now()` → colisiones

**Evidencia:** `DentalContext.tsx:952` (`pat-${Date.now()}`), `:2443` (import masivo en bucle), `:1578` (`pay-${Date.now()}`), `:1922`, `:1968`.

**Impacto:** en importaciones masivas o doble clic rápido, dos registros comparten ID. En React esto provoca actualizaciones cruzadas; en facturación puede sobrescribir un pago. `addSecuenciaTratamiento` (`:1775`) ya añade un sufijo aleatorio, lo que demuestra que el problema se conocía.

**Recomendación:** usar `crypto.randomUUID()` en todos los identificadores.

---

#### A-3. Folios correlativos derivados de `array.length` → duplicados tras borrar

**Evidencia:** `receiptNumber = \`REC-2026-0${payments.length + 200}\`` (`:1579`), `folio = \`CI-2026-00${consents.length + 25}\`` (`:1671`), `FACT-${seniatInvoices.length + 4290}` (`:1912`), `REC-2026-00${prescriptions.length + 40}` (`:1634`).

**Impacto:** al eliminar un registro el contador retrocede y el siguiente folio **repite** uno existente. En documentos fiscales (factura SENIAT, recibo, consentimiento) esto es un defecto legal.

**Recomendación:** contador persistente monotónico por tipo de documento, inmutable y con huecos permitidos.

---

#### A-4. Facturación SENIAT simulada presentada como fiscal

**Evidencia:** `DentalContext.tsx:1911-1927` — número de factura y control inventados, `digitalSignatureHash` basado en `Math.random()`, QR generado hacia `api.qrserver.com`, RIF fijo `J-31298456-0` hardcodeado.

**Impacto:** los documentos **aparentan** ser facturas fiscales pero no están registrados ante el SENIAT ni tienen firma digital válida. Usarlos como comprobante fiscal puede constituir una irregularidad tributaria.

**Recomendación:** renombrar a "comprobante interno / pre-factura", o integrar la imprenta digital autorizada.

---

#### A-5. Fuga de PII a un tercero mediante el QR de factura

**Evidencia:** `DentalContext.tsx:1917-1918` — el QR se construye enviando el contenido (RIF, número, control, montos, fecha) en la URL a `api.qrserver.com`, es decir, el dato sale del sistema a un servicio externo.

**Impacto:** datos de facturación de pacientes a un tercero no contratado; mismo patrón en `ClinicalHistoryView.tsx` y `FichasIngresoView.tsx`. Es una transferencia de datos no declarada.

**Recomendación:** generar los QR localmente (p. ej. `qrcode` en cliente) sin llamadas externas.

---

#### A-6. `.data/users.json` sin `.gitignore`

**Evidencia:** no existe `.gitignore`; `authServer.ts:484-491` escribe `.data/users.json` con hashes de contraseña y sales (modo `0o600` en disco, pero sin exclusión de git).

**Impacto:** riesgo de commitear hashes y sales; con contraseñas de 6 caracteres y política débil, un hash filtrado es atacable offline.

**Recomendación:** crear `.gitignore` con `.data/`, `.env*`, `dist/`, `node_modules/` y verificar el historial.

---

#### A-7. Ausencia de validación en backend de la mayoría de campos de usuario

Si bien `authServer.ts` valida usuario/clave/rol, la actualización (`updateManagedUserRecord`) acepta `doctorId`/`doctorName` arbitrarios sin comprobar que el doctor exista, y no hay límite de intentos ni verificación de que el `actingUserId` tenga permiso real sobre el objetivo (solo `requireAdmin`).

**Recomendación:** validar referencias de dominio y registrar auditoría de cambios de usuarios (quién cambió qué y cuándo).

---

### 🟡 MEDIO

#### M-1. `recordPayment` oculta pagos en exceso
`balance: Math.max(0, p.balance - paymentData.amount)` (`:1592`) recorta a cero sin registrar el excedente como saldo a favor. Un pago de $500 sobre una deuda de $300 pierde $200 silenciosamente.

#### M-2. Cálculo de totales con coma flotante
`subtotal`/`total` se calculan con `reduce` sobre `number` (`:1427-1429`) sin redondeo por ítem ni aritmética decimal. Con muchos ítems aparecen diferencias de centavos en cierres de caja. Se recomienda aritmética en centavos enteros o `decimal.js`.

#### M-3. `tsconfig` sin modo estricto
`tsconfig.json` no define `strict`, `noUncheckedIndexedAccess` ni `exactOptionalPropertyTypes`; hay 12 usos de `: any`. El tipado de dominio (870 líneas) da falsa sensación de seguridad.

#### M-4. Tests existentes pero no ejecutables en CI
Hay **96 casos** en 8 archivos `*.test.ts` con `node:test`, pero **no existe script `npm test`** ni configuración de CI. Toda la lógica financiera testeada puede romperse sin que nadie lo detecte.

#### M-5. Sin headers de seguridad ni endurecimiento HTTP
`server.ts` solo hace `app.disable('x-powered-by')`. No hay `helmet`, CSP, `X-Frame-Options`, `Referrer-Policy` ni `Permissions-Policy`. Sin HTTPS forzado. Riesgo de clickjacking sobre la app clínica.

#### M-6. Modo kiosco QR sin autenticación
`parseQrIntakeRoute` (`src/utils/qrIntakeMode.ts`) expone el formulario con solo visitar `?ficha=`/`/historia-qr`. Además el *handoff* `?ingreso_qr=<payload>` transporta datos del paciente en la URL. **Requiere verificación:** no se pudo confirmar si el payload está firmado/expira; si no lo está, un enlace podría inyectar pacientes forjados.

#### M-7. Imágenes y firmas en base64 dentro de `localStorage`
`ClinicalImagesView.tsx` y las firmas por canvas guardan dataURL en el mismo JSON. `safeStorageSet` (`DentalContext.tsx:141-177`) captura `QuotaExceededError` **silenciosamente**: el usuario cree haber guardado y el dato se pierde sin aviso.

#### M-8. Lógica de negocio duplicada entre vistas y contexto
`handleAcceptAndBill` reimplementa parcialmente lo que ya hace `updateBudgetStatus`. Esa duplicación es la causa raíz de C-1 y la fuente de futuras inconsistencias.

#### M-9. Fechas y RIF hardcodeados
Años `'2026'` fijos en folios (`:1579`, `:1634`, `:1671`, `:1606`), RIF de la clínica hardcodeado en el QR (`:1917`). En 2027 los folios quedan inconsistentes.

#### M-10. Dependencias declaradas sin uso
`@google/genai`, `three`, `@types/three`, `motion` en `dependencies` pero sin importar en ningún archivo: peso de instalación y superficie de ataque gratuitos.

---

### 🟢 BAJO

- `PatientPortalView.tsx` implementado pero no enrutado (código muerto que se mantiene y puede desactualizarse).
- Duplicación de paletas y estilos inline extensos en lugar de componentes de UI reutilizables.
- Mensajes de error del backend correctos y sin filtrar detalles internos (bien).
- `readUserStoreFile` devuelve `[]` ante cualquier error (incluye JSON corrupto) → un archivo dañado se interpreta como "sin usuarios" y puede permitir re-bootstrap. *Requiere verificación.*

---

## 3. Lo que está bien hecho (para no perderlo en una reescritura)

1. **Hashing de contraseñas correcto:** `scrypt` con `N=16384, r=8, p=1`, salt de 16 bytes y comparación con `crypto.timingSafeEqual` (`authServer.ts:71-99`). No hay contraseñas en texto plano.
2. **Tokens firmados con HMAC-SHA256** y comparación en tiempo constante (`authServer.ts:147-181`), con `jti` y `exp`.
3. **Token solo en memoria React**, nunca en `localStorage`/`sessionStorage` (`DentalContext.tsx:462`) — decisión acertada frente a XSS.
4. **Sin XSS por HTML crudo:** cero usos de `dangerouslySetInnerHTML`, `innerHTML`, `eval` o `new Function` en todo `src/`.
5. **Reglas de integridad de usuarios** bien pensadas: no eliminar/suspender la única administradora activa, no borrarse a sí mismo (`authServer.ts:364-375`, `438-458`).
6. **Mutex de escritura** (`withStoreLock`, `server.ts:33-41`) para evitar corromper el JSON de usuarios.
7. **Validación robusta de importación** de pacientes (`patientImportParser.ts`), con rechazo de basura ("X", "SIN-CI", emails falsos) y deduplicación por cédula.
8. **PDFs generados en el cliente** sin enviar datos a servidores externos (salvo los QR de C-5/A-5).
9. **Lógica pura separada en `src/utils/`** con 96 casos de prueba — buena base para blindar los arreglos financieros.
10. **`sanitizePublicUser`** evita exponer `salt`/`passwordHash` en las respuestas.

---

## 4. Plan de acción priorizado

### Antes de tocar la app (1–2 días)
1. **Rotar y purgar:** sacar `coronaPatientsSeed.ts` del repo y del historial (`git filter-repo`); informar a la clínica (C-3).
2. **Crear `.gitignore`** y verificar que `.data/`, `.env*`, `dist/` no estén versionados (A-6).
3. **Corregir C-1 y C-2** con un flag de cargo único por ítem y una regla "un concepto se cobra una vez", acompañado de tests sobre `balance` (C-1, C-2).
4. **Definir `SESSION_SECRET`** obligatorio en producción (C-5).

### Antes de operar con pacientes reales (1–3 semanas)
5. Migrar la persistencia a backend con API autenticada (C-4, A-1) — es el cambio estructural que desbloquea todo lo demás (multiusuario, respaldo, auditoría, RBAC real).
6. Rate limit + bloqueo de login + política de contraseñas (C-6).
7. IDs con UUID y folios con contador persistente (A-2, A-3).
8. QR generados localmente; renombrar la "factura SENIAT" mientras no sea real (A-4, A-5).
9. `helmet` + CSP + HTTPS (M-5).

### Endurecimiento continuo
10. Activar `strict` en TypeScript y eliminar `any`.
11. Script `npm test` + CI que ejecute los 96 casos y el typecheck.
12. Aritmética decimal en dinero y pruebas de cierre de caja (M-2).
13. Eliminar dependencias sin uso y código muerto (M-10, `PatientPortalView`).
14. Extraer el "god context" en dominios (`usePatients`, `useBilling`, `useAgenda`) para evitar nuevas duplicaciones como M-8.

---

## 5. Conclusiones

1. **El sistema está muy por encima de un prototipo en ambición funcional**, pero su arquitectura de datos lo sitúa en la categoría de "demostración local", no de software clínico. Mientras los datos vivan en `localStorage`, cualquier afirmación de multiusuario, respaldo o trazabilidad es falsa.

2. **La seguridad de autenticación está bien resuelta; la autorización y el acceso a los datos, no.** El código demuestra criterio (scrypt, HMAC en tiempo constante, token en memoria, cero `innerHTML`), pero toda esa disciplina se neutraliza porque los datos sensibles están en el navegador y los roles se deciden en el cliente.

3. **Hay dos defectos de dinero que deben frenar su uso comercial hoy:** el doble cargo al aceptar y finalizar presupuestos (C-1) y el doble descuento de saldo entre pago manual y factura (C-2). Son reproducible con el uso normal de la aplicación, no casos límite.

4. **El hallazgo más urgente no es técnico sino legal:** el repositorio contiene datos identificables de 776 pacientes con su historial. Debe tratarse como un incidente de datos, no como una tarea de mantenimiento.

5. **La base para arreglarlo existe.** La lógica pura está separada y testeada, los textos de error son cuidadosos, y las reglas de negocio están bien documentadas en el código. Con backend de datos, autorización real, corrección de la contabilidad y un CI que ejecute los tests existentes, este producto puede pasar de demo a herramienta clínica seria sin reescribirse desde cero.

**Recomendación final:** no desplegar con pacientes reales hasta resolver C-1 a C-6. Priorizar C-3 (PII) y C-1/C-2 (dinero) esta misma semana; el resto del plan puede ejecutarse por iteraciones sin bloquear la operación actual.

---

*Auditoría basada en revisión estática del código. Sin `node_modules` no se ejecutaron `tsc`, `vite build` ni la suite de tests; los puntos marcados "requiere verificación" deben confirmarse en un entorno instalado antes de cerrar el informe.*
