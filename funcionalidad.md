# Funcionalidades del Sistema — `+ ORTODONCIA` (DentalCloud Pro)

> Documento funcional. Describe **qué hace el sistema**: módulos, operaciones, datos que maneja, cómo interactúa el usuario y reglas de negocio.
>
> Última revisión del código: rama `dev` · commit `d125acd`.

---

## Índice

1. [Panorama general](#1-panorama-general)
2. [Autenticación, usuarios y roles](#2-autenticación-usuarios-y-roles)
3. [Tablero de Inicio](#3-tablero-de-inicio)
4. [Agenda & Salas](#4-agenda--salas)
5. [Historia Clínica](#5-historia-clínica)
6. [Odontodiagrama](#6-odontodiagrama)
7. [Presupuestos & Fases](#7-presupuestos--fases)
8. [Secuencia de Tratamientos](#8-secuencia-de-tratamientos)
9. [Archivos Digitales (imágenes clínicas)](#9-archivos-digitales-imágenes-clínicas)
10. [Récipes Médicos](#10-récipes-médicos)
11. [Consentimientos Informados](#11-consentimientos-informados)
12. [Cajas y Recibos](#12-cajas-y-recibos)
13. [Multi-Pagos SENIAT](#13-multi-pagos-seniat)
14. [Gestión de Cuotas y Tabulador](#14-gestión-de-cuotas-y-tabulador)
15. [Reportes & Balance](#15-reportes--balance)
16. [WhatsApp & Campañas](#16-whatsapp--campañas)
17. [Doctores & Liquidación](#17-doctores--liquidación)
18. [Rendimiento & Costos](#18-rendimiento--costos)
19. [Gastos & Contabilidad](#19-gastos--contabilidad)
20. [Fichas de Ingreso QR](#20-fichas-de-ingreso-qr)
21. [Configuración & Roles](#21-configuración--roles)
22. [Importación de pacientes](#22-importación-de-pacientes)
23. [Reglas de negocio transversales](#23-reglas-de-negocio-transversales)
24. [Funcionalidades no implementadas (presentes en capturas)](#24-funcionalidades-no-implementadas-presentes-en-capturas)

---

## 1. Panorama general

El sistema se organiza en **20 secciones** accesibles desde el menú lateral, agrupadas en 6 bloques:

| Grupo | Secciones |
|---|---|
| Principal | Tablero de Inicio · Agendas & Salas |
| Contactos & Ingreso | Historia Clínica · Fichas de Ingreso (QR) |
| Clínica y Archivos | Odontodiagrama · Secuencia de Ttos · Archivos Digitales · Récipes Médicos · Consentimiento |
| Caja y Presupuestos | Presupuestos & Fases · Gestión de Cuotas · Multi-Pagos SENIAT · Cajas y Recibos · Tabulador & Tasa |
| Marketing & Personal | WhatsApp & Campañas · Doctores & Liquidación · Rendimiento & Costos · Reportes & Balance |
| Administración | Gastos & Contabilidad · Configuración & Roles |

Las secciones con **ámbito de paciente** (Historia Clínica, Odontodiagrama, Presupuestos, Secuencia, Archivos, Récipes, Consentimientos) muestran un **banner del paciente activo** con edad, cédula, teléfono, saldo ($/Bs), alertas de alergias/condiciones sistémicas y accesos rápidos (WhatsApp, PDF, imprimir).

Además de la app normal, el sistema tiene **2 modos especiales disparados por URL**:
- **Modo kiosco QR** (`?ficha=`, `?historia_qr=`, `?modo=historia_qr`, `/historia-qr`, `/ficha-qr`): bloquea toda la app y muestra solo el formulario de auto-registro del paciente.
- **Handoff** (`?ingreso_qr=<token>`): enlace que la recepción pega/abre para dar de alta al paciente que llenó la ficha desde su celular.

---

## 2. Autenticación, usuarios y roles

**Archivos:** `server.ts`, `src/utils/authServer.ts`, `src/utils/authRoles.ts`, `LoginScreen.tsx`, `DoctoresView.tsx`, `ConfiguracionView.tsx`

### Operaciones

| Operación | Endpoint / acción | Regla |
|---|---|---|
| Leer estado | `GET /api/auth/status` | `{initialized, envPasscodeConfigured}` → decide primer arranque |
| Crear admin inicial | `POST /api/auth/bootstrap` | Solo si no hay usuarios y no hay `ADMIN_PASSCODE`; crea la **Administradora** |
| Iniciar sesión | `POST /api/auth/login` | Valida usuario+clave; actualiza `lastLoginAt` |
| Cerrar sesión | `POST /api/auth/logout` | Revoca el `jti` del token |
| Leer sesión | `GET /api/auth/me` · `GET /api/users` | `requireAuth` / `requireAdmin` |
| Crear usuario | `POST /api/users` | Solo `administradora` |
| Actualizar usuario | `PUT /api/users/:id` | Solo `administradora` (rol, clave, doctorId, activo) |
| Eliminar usuario | `DELETE /api/users/:id` | Solo `administradora` |

### Datos
`AppUserPublic`: `id, username, fullName, role ('administradora'|'doctor'|'secretaria'), doctorId?, doctorName?, active, createdAt, updatedAt, lastLoginAt`.
Interno añade: `salt`, `passwordHash`, `normalizedUsername`.

### Reglas de negocio
- **Usuario:** 3–48 caracteres, solo `a-zA-Z0-9._-`. **Clave:** 6–128 caracteres.
- Contraseñas con hash `scrypt`; comparación en tiempo constante.
- Token firmado con **TTL de 12 h**; el token se guarda **solo en memoria React** (nunca en storage del navegador).
- Escritura del store protegida con mutex (evita corrupción por escrituras concurrentes).
- Mapeo de rol app → rol de UI: `administradora→admin`, `doctor→doctor`, `secretaria→recepcion`.
- No se puede eliminar/suspender la última administradora activa ni borrar el usuario con sesión activa.
- **Gap:** no hay rate-limiting ni bloqueo por intentos fallidos.

### Matriz de permisos
`RolePermissionMatrix`: 10 capacidades × 4 roles, editable desde Configuración. **Solo `configurar_clinica` se aplica realmente** en la UI; las otras 9 casillas se editan pero no bloquean nada.

---

## 3. Tablero de Inicio

**Archivo:** `src/components/HomeDashboardView.tsx` (~794 líneas)

### Operaciones

1. **Franja de tasas multi-divisa en vivo** — Dólar BCV / Euro BCV / Binance USDT. Clic en una tasa → edición inline; botón `Sync` / `Auto-Sync ON`.
2. **7 menús desplegables** — `Mantenimiento`, `Plantillas`, `Procesos Masivos`, `Administrativo`, `Laboratorios`, `Auditoría`, `Parámetros` — que navegan y emiten eventos (`CustomEvent`) para abrir sub-pestañas concretas de otras vistas.
3. **Grid de lanzadores** (13–14 accesos): Buscar Paciente, Historia, Agenda, Doctores, Cajas, Laboratorios, Multi-Pagos, Cuotas, Tabulador, Gastos, Rendimiento, Reportes, WhatsApp, Configuración — con badges dinámicos (nº pacientes activos, nº citas hoy, nº doctores).
4. **4 tarjetas de estado:** Pacientes Activos, Agenda del Día (+confirmadas), Cumpleaños Hoy, Conversor Rápido Bs (USD/EUR/Binance).
5. **Modales de cumpleaños:** lista de cumpleañeros + tarjeta digital institucional ("20% OFF en limpieza") con botón de WhatsApp prearmado.

### Reglas de negocio
- `activePatientsCount` excluye pacientes inactivos.
- `birthdayPatients` excluye inactivos/fallecidos y compara mes+día de nacimiento.
- El reloj se refresca cada segundo.

---

## 4. Agenda & Salas

**Archivos:** `AgendaView.tsx` (~1.105), `AgendaDispatchModal.tsx` (~899), `NewAppointmentModal.tsx`, `src/utils/agendaDispatch.ts`

### Operaciones

| Operación | Detalle |
|---|---|
| **Crear cita** | `NewAppointmentModal`: paciente, fecha, hora, duración (30/45/60/90 min), odontólogo, motivo, notas, checkbox Google Calendar → `addAppointment` |
| **Cambiar estado** | 3 vías: `<select>` en listado, **clic derecho → menú contextual**, o botón "Atendido" |
| **Filtrar** | Por doctor (ALL + cada doctor numerado `001…00N`) y por estado |
| **6 modos de vista** | Semanal (grid 22 franjas × 7 días), Listado paginado (20/pág), Por Profesional, Mes (calendario), Bloqueos, Google Cal Doctor |
| **Bloqueos horarios** | Crear/eliminar: fecha, hora inicio/fin, caja (`TODOS` o específica), motivo → `addBlockedSlot` / `removeBlockedSlot` |
| **Exportar ICS** | `.ICS` por doctor (`generateDoctorICSContent`) → Blob `text/calendar` |
| **Integraciones** | Google Calendar (deep-link), WhatsApp recordatorio (`wa.me`) |
| **Dispatch masivo** | "Enviar Agenda a Doctores" y "Envío Masivo a Pacientes": multi-selección de fechas, exclusión de citas, cola WhatsApp + `mailto:` agrupado, marcado de enviados |
| **Agendar desde otra vista** | Desde Secuencia de Tratamientos o Presupuestos se puede crear la próxima cita |

### Datos
`Appointment`: `patientId/Name/Phone, date, time, durationMinutes, box, dentistName, treatmentType, status, notes, arrivedAt, waReminderSent, waConfirmed, googleCalendarEventId, googleCalendarSync`.
`BlockedSlot`: `date, startTime, endTime, box, doctorName, reason`.

### Estados y colores
`agendada` (sky), `confirmada` (blue), `no_confirmo` (naranja), `reprogramado` (ámbar), `atendido` (esmeralda), `cancelado_paciente` (rosa), `cancelada` (gris). Leyenda visible en la cabecera.

### Reglas de negocio
- Al agendar se **encola automáticamente un recordatorio WhatsApp `recordatorio_24h`** (con plantilla interpolada) **solo si** `autoRemindersEnabled` **y** el paciente es notificable.
- Cambiar a `confirmada` ⇒ `waConfirmed=true`; `no_confirmo`/canceladas ⇒ `waConfirmed=false`.
- Estados legacy `en_sala`/`en_atencion` se migran a `confirmada` al hidratar.
- El emparejamiento doctor↔cita es tolerante: coincidencia exacta normalizada → inclusión → último token único.
- `getAppointmentsForWeekSlot` normaliza minutos a bloques de 30.
- Si no hay pacientes registrados, el modal de cita muestra estado vacío con CTA a Historia Clínica.

---

## 5. Historia Clínica

**Archivos:** `ClinicalHistoryView.tsx` (~1.888), `SpecialtySubHistories.tsx` (~1.546), `PatientBanner.tsx`, `NewPatientModal.tsx`, `PatientSearchModal.tsx`, `EmptyPatientState.tsx`

### Sub-pestañas internas

| Sub-pestaña | Operaciones |
|---|---|
| **1. Datos Personales** | Editar: nombre, cédula, ocupación, nacimiento, edad, género, nacionalidad, email, teléfonos, RIF autogenerado, dirección, redes sociales, convenio, médico asignado, motivo de consulta (7 opciones), foto (cámara web `getUserMedia` / subida / fallback Unsplash), ID/Historia |
| **2. Anamnesis & Alergias** | Toggle multi-select de alergias (Penicilina, Lidocaína, Látex, AINES, Sulfas, Yodo) + texto libre; condiciones sistémicas (HTA, DM, Cardiopatía, Asma, Hipotiroidismo, Coagulopatía) + libres; medicación habitual |
| **3. Facturación & Emergencia** | Razón social, RIF, dirección fiscal, contacto de emergencia (nombre/tel/parentesco) + **panel de Estado de Cuenta** con alerta roja si hay saldo |
| **4. Secuencia de Ttos** | Tabla (Fecha+Hora / Odontólogo / Tratamientos vinculados) + alta manual |
| **5. Sub-Historia Ortodoncia** | Historial ortodóncico inmutable |
| **6. Sub-Historia Endodoncia** | Historial endodóntico inmutable |
| **7. Sub-Historia Cirugía e Implantes** | Historial quirúrgico e implantes |
| **8. Importar (Excel/PDF)** | Ver §22 |

### Operaciones CRUD

- **Crear:** `NewPatientModal` (nombre, cédula, teléfono, edad, género, grupo sanguíneo, email, profesión, contacto de emergencia, alergias y condiciones) → `addPatient`. Autoasigna `historyNumber` (máx+1) e `id=pat-{ts}`.
- **Leer:** selector rápido de paciente (badges `[FALLECIDO]`, `[INACTIVO]`, `⚠️[DEUDA]`) y `PatientSearchModal` con **8 campos de búsqueda** (Nombre, Apellido, Cédula, Correo, Nro. Hist., Telf. Celular, Telf. Hab., Nro. RH), inclusión de inactivos, paginación 20.
- **Actualizar:** `updatePatient` (normaliza `historyNumber`/`migrationHistory` a solo dígitos).
- **Desactivar:** `deactivatePatient(id, reason, date)` — `fallecimiento` | `traslado` | `inactivo`; marca `notificationsBlocked`, guarda `deceasedDate` y **purga recordatorios WhatsApp pendientes**.
- **Reactivar:** `reactivatePatient` limpia todos los flags.
- **Borrado masivo:** `clearAllPatients` (borra pacientes + 14 colecciones derivadas) y `cleanInvalidPatients` (elimina registros con "X"/datos incompletos y renumera).

### Reglas de negocio
- **RIF autogenerado:** si la cédula empieza con V/E/J/P → `XXXX-0`; si no → `V-XXXX-0`.
- Alergia/condición "NO APLICA"/"NINGUNA" se considera vacía.
- El banner del paciente muestra alertas rojas/ámbar de alergias y condiciones, botón WhatsApp (deshabilitado si las notificaciones están bloqueadas) y menú PDF/Imprimir (Ficha+Historia+Evoluciones / Odontodiagrama / Estado de Cuenta).
- **No existe eliminación individual** de paciente: solo inactivación o borrado masivo global.

---

## 6. Odontodiagrama

**Archivos:** `OdontogramView.tsx` (~766), `OdontogramTooth.tsx` (~253), `DentalContext` (acciones de odontograma)

### Operaciones

| Operación | Detalle |
|---|---|
| **Por superficie** | `setToothSurface` → V/L/M/D/O por pieza |
| **Pieza completa** | `setToothWholeStatus`: sano, caries, ausente, obturado, extracción indicada, implante, necesidad de implante, endodoncia, corona |
| **Lote multi-diente** | `setMultipleTeethWholeStatus` con modo "Selección Múltiple" ("Aplicar a N piezas" / "Limpiar") |
| **Limpiar** | `clearTooth` |
| **Secuencia de estado** | `pendiente → en_tratamiento → finalizado (Cobro)` |
| **Nuevo control** | `addOdontogramControl`: fecha, responsable, observación → actualiza `lastControlDate` |
| **Leer** | Tabla "Últimos Controles" (orden descendente) + herramienta activa |
| **Triggers automáticos** | Caries → añade "Restauración Resina Superficie X Pz N" ($45); necesidad de implante → "Colocación de Implante Pieza N" ($450); endodoncia → "Tratamiento Endodóntico Pieza N" ($120) al presupuesto activo |
| **Navegar / Imprimir** | "Ver Secuencia de Ttos", Imprimir, "Modificar" |

### Datos
`ToothCondition`: `number, wholeStatus?, surfaces{V,L,M,D,O}, notes?, treatmentName?, cost?, statusSequence?, implantCadCam{brand,diameter,length,torque,material,shade,laboratory}`.
`OdontogramControlEntry`: `id, patientId, date, doctorName, notes`.

### Reglas de negocio
- **Dentición doble FDI:** permanente (18–11, 21–28, 48–41, 31–38) + decidua (55–51, 61–65, 85–81, 71–75).
- Colores estrictos: caries rojo, ausente/obturado/corona/implante azul, extracción "✕" roja, endodoncia raya vertical roja, necesidad de implante tornillo rojo.
- La orientación de superficies depende de arcada y lado (en el lado derecho se invierte M↔D).
- **Protección contra doble contabilidad:** al pasar a `finalizado` se crea **una sola vez** la entrada de secuencia + el ítem de cobro + se incrementan `balance` y `totalBilled`; si ya estaba finalizado, avisa por toast y no duplica.
- El presupuesto destino es el primero con `status !== 'aprobado'`; si no existe, se crea un borrador (`PRE-2026-00N`).

---

## 7. Presupuestos & Fases

**Archivos:** `BudgetView.tsx` (~1.401), `PresupuestoDocumentModal.tsx` (~673), `budgetDocument.ts`, `budgetPdfExport.ts`

### Operaciones

| Operación | Detalle |
|---|---|
| **Leer** | Dos sub-páginas: **Lista** (filtro todos/pendiente/tratamiento/finalizado) y **Detalle del plan** |
| **Crear plan** | `handleCreateNewPlan` (vacío) o `handleAddTreatment` (primer ítem crea el presupuesto) |
| **Añadir ítem** | Área/Especialidad (13 áreas clínicas + tabulador), tratamiento del catálogo, **fase**, piezas (multi-select FDI), cuadrante, cantidad, precio, descuento %, doctor |
| **Editar ítem** | Edición inline de precio/descuento |
| **Cambiar estado de ítem** | `pendiente → en_curso → finalizado/realizado` |
| **Cambiar estado del presupuesto** | `updateBudgetStatus` |
| **Editar notas/fases** | Notas del plan, fases personalizadas |
| **Eliminar** | `deleteBudget` con confirmación de 2 pasos |
| **Presupuesto por voz** | Web Speech → parsea "pieza 16" y "45 dólares" + diccionario de tratamientos (resina $45, profilaxis $45, endodoncia $120, corona $280, exodoncia $45, blanqueamiento $150, control ortodoncia $35) |
| **Imprimir / PDF** | 3 modos: `preview` / `whatsapp` / `email`; PDF con logo, tabla, firmas y moneda USD / Bs / ambas |
| **Plan de cuotas** | Modal de financiamiento (inicial sugerido = **30%** del total, 3 cuotas, fecha inicio) |
| **Aprobar y facturar** | `handleAcceptAndBill` → `aprobado` + envía ítems no finalizados a **Cuentas por Cobrar** y salta a `multi_pagos` |

### Datos
`Budget`: `id, folio, patientId/Name, date, validUntil, doctorName, doctorColegiado, doctorMpps, items[], subtotal, discountTotal, tax, total, status, notes, paymentPlan, currentPhase, customPhases[]`.
`BudgetItem`: `id, toothNumber?, teeth?, surface?, treatmentId?, code?, name, category, area?, phase?, quadrant?, quantity, price, discount, total, doctor?, status?`.

### Reglas de negocio
- **Totales:** `subtotal = Σ(precio×cantidad)`, `discountTotal = Σ(precio×cantidad×descuento/100)`, `total = subtotal − discountTotal`, redondeo a 2 decimales.
- **Fases:** `fase_inicial`, `fase_quirurgica`, `fase_funcional_ortodoncia`, `fase_protesica`, `fase_mantenimiento` (+ personalizadas).
- **Al finalizar un ítem** se dispara automáticamente: (1) entrada en **Secuencia de Tratamientos** con nota clínica autogenerada, (2) ítem en **Cuentas por Cobrar / Caja**, (3) incremento de `balance` y `totalBilled` del paciente.
- `updateBudgetStatus('finalizado')` finaliza todos los ítems y suma los no finalizados al saldo; `aprobado`/`tratamiento` suma el total **una sola vez** (guarda contra doble conteo).
- Vigencia por defecto: **30 días**.
- Folios: `addBudget` usa `String(budgets.length + 9047).padStart(7,'0')`; el auto-creado desde odontograma usa `PRE-2026-00N` (inconsistencia menor).

---

## 8. Secuencia de Tratamientos

**Archivo:** `SecuenciaTratamientosView.tsx` (~944)

### Operaciones

| Operación | Detalle |
|---|---|
| **Crear manual** | "+ Secuencia de Tratamiento Personalizada": fecha, hora, doctor, procedimiento, pieza, notas, presupuesto vinculado |
| **Crear por voz** | `MediaRecorder` + `SpeechRecognition`; guarda `audioDuration`, `transcript`, `audioRecordingUrl` |
| **Crear automática** | Desde Presupuesto u Odontograma (`isAutomated: true`) |
| **Leer** | Tabla (Fecha y Hora / Odontólogo / Tratamientos realizados / Audio-Nota) |
| **Editar** | Edición inline |
| **Eliminar** | Con confirmación |
| **Reproducir** | Audio grabado (o síntesis de voz si no hay archivo) |
| **Agendar** | Crea la próxima cita con nota de seguimiento |

### Datos
`SecuenciaTratamiento`: `id, patientId, date, time, toothNumber?, procedure, notes, doctorName, audioDuration?, transcript?, audioRecordingUrl?, isAutomated?, linkedBudgetId?`.

### Reglas de negocio
- `extractToothNumberFromTranscript` valida números FDI (11–18, 21–28, 31–38, 41–48, 51–55, 61–65, 71–75, 81–85).
- La nota se construye como `[Grabación en Consulta (mm:ss)]: <transcript>`.
- Distintivo visual `Auto-Plan` (verde) vs `Personalizado` (índigo).

---

## 9. Archivos Digitales (imágenes clínicas)

**Archivo:** `ClinicalImagesView.tsx` (~719)

| Operación | Detalle |
|---|---|
| **Subir** | Archivo, captura de webcam (`getUserMedia` → canvas → dataURL JPEG) o **simulación de subida móvil vía QR** |
| **Metadatos** | Título, fecha de toma, tipo (7 categorías), pieza FDI opcional, hallazgo radiológico |
| **Leer / filtrar** | Galería por 5 tabs (Todos / Tomografía / Radiografía / Foto clínica / Documento) |
| **Lightbox** | Zoom 0.75–3×, **invertir contraste**, rotar 90° |
| **Comparar** | Modo **Antes vs Después** lado a lado |
| **Eliminar** | `deleteClinicalImage` |

### Datos
`ClinicalImage`: `id, patientId, title, category(7), date, url(dataURL), stlDataBase64?, notes?, toothNumber?`.

### Reglas de negocio
- Las imágenes se guardan como dataURL en `localStorage` (riesgo de cuota).
- El QR de "subida móvil" es una **simulación** (inserta una URL de ejemplo, no sube archivos reales).

---

## 10. Récipes Médicos

**Archivos:** `RecipesView.tsx` (~933), `RecipeDocumentModal.tsx` (~660), `recipePdfExport.ts`

| Operación | Detalle |
|---|---|
| **Crear récipe** | Editor con **vademécum** precargado (autocompleta dosis/frecuencia/duración) |
| **Añadir medicamento al vademécum** | Upsert persistente por nombre |
| **Líneas de medicamento** | Nombre, presentación, dosis, frecuencia, duración, instrucciones |
| **Quitar línea/medicamento** | Con confirmación |
| **Firmar** | Canvas (mouse + touch) del doctor |
| **Leer** | Selector de récipes del paciente + récipe activo en formato oficial |
| **PDF** | Encabezado con logo, datos del facultativo (COV/MPPS/RIF), caja de paciente con **alerta roja de alergias**, sección `Rp.`, indicaciones, firma + sello |
| **Enviar** | Modal WhatsApp (texto formateado) o Email (asunto + cuerpo) |

### Datos
`MedicalPrescription`: `id, folio, patientId/Name/Cedula/Age, date, doctorName/Specialty/Colegiado/Mpps, medications[], generalIndications, signed, signatureDataUrl`.

### Reglas de negocio
- Folio `REC-2026-00{prescriptions.length+40}`.
- `resolveRecipeMpps` hace fallback doctor → doctor activo → `'MPPS-98412'`.
- No se puede guardar sin medicamentos ni doctor.

---

## 11. Consentimientos Informados

**Archivos:** `ConsentView.tsx` (~2.013), `consentDocument.ts`, `consentPdfExport.ts`

### Operaciones

| Operación | Detalle |
|---|---|
| **Plantillas integradas** | 7: exodoncia, terceros molares, implantes, endodoncia, ortodoncia, blanqueamiento, operatoria |
| **Crear plantilla personalizada** | Nombre de botón, grupo (cirugía/general/personalizado), badge, título, subtítulo, texto legal, riesgos dinámicos, defaults |
| **Editar contenido** | Override sobre la plantilla activa + "Restaurar original" |
| **Cláusulas adicionales** | `customClauses[]` + notas específicas |
| **Firmar** | Canvas del paciente → **obligatoria** para guardar |
| **Guardar / actualizar** | Folio `CI-2026-00{consents.length+25}` o actualización con `updatedAt` |
| **Eliminar** | Consentimiento del historial o plantilla personalizada (con confirmación) |
| **PDF / Imprimir** | Descarga PDF + `window.print()` |

### Datos (los más ricos del sistema)
`InformedConsent`: folio, paciente, `procedureType`, título, subtítulo, badge, contenido, `risks[]`, `frequentRisks[]`, `possibleComplications[]`, `additionalNotes`, `customClauses[]`, `customTemplateId`, doctor (nombre/COV/MPPS), `signedDate`, `patientSignature`, `isSigned`, `diagnosis`, `proposedTreatment`, `alternativeTreatments`, `expectedBenefits`, `consentDecision` (`consiento`|`no_consiento`), `representativeName`, `witnessName`, `anesthesiaModality`, `imagingStudies{panoramica,periapical,cbctTac}`, `prosthodontistName`, `implantIdentification`.

### Reglas de negocio
- **3 layouts de PDF condicionales:** `terceros_molares` (10 secciones numeradas con checkboxes de anestesia/estudios), `implantes` (3 fases + cláusulas + datos de prótesis e implantes) y el formato clásico `[X] DOY MI CONSENTIMIENTO / [ ] NO CONSIENTO`.
- Al cambiar de procedimiento se **limpia la firma** y se resetean los riesgos.
- Los banners de "Alerta Médica" inyectan alergias/condiciones reales del paciente.

---

## 12. Cajas y Recibos

**Archivos:** `PaymentsView.tsx` (~1.689), `CashClosingPdfModal.tsx` (~393), `cashClosingPdfExport.ts`

### 4 secciones

**A) Recibos y Cobros**
- **Crear pago:** fecha, monto, moneda, **método (9 opciones)**, referencia autogenerada `REF-######`, concepto, cajero.
- Opciones avanzadas: `[VALE/ABONO]` parcial, **acreditar a Saldo a Favor**, incluir gasto de laboratorio inline.
- **Leer:** listado paginado + modal de recibo + saldo del paciente + detalle de pago.
- **Enviar por WhatsApp:** mensaje con folio, monto ($ y Bs), método y saldo deudor.
- **Checkout:** los ítems de Cuentas por Cobrar pendientes abren el modal prellenado y se eliminan al cobrar.

**B) Gastos de Laboratorio** — Crear (proveedor, trabajo, paciente, monto, fecha, factura, método) → se guarda como `ClinicExpense{category:'laboratorio'}`; búsqueda y paginación.

**C) Cierre de Caja**
- **Calcular** `computeCashClosingSummary` por período **diario / semanal (lun–dom) / mensual**.
- KPIs: Ingresos ($ y Bs), Egresos + Lab, Gasto Lab, Saldo Neto.
- **Registrar cierre:** efectivo contado, diferencia de arqueo, cajero, notas → folio `CIE-2026-00N`.
- **PDF:** 4 KPI boxes, arqueo, desglose por 9 formas de pago con % de participación, 3 tablas de detalle y 2 firmas.

**D) Historial de Cierres** — Listado paginado + PDF de cada cierre.

### Reglas de negocio
- `recordPayment` **siempre** reduce el saldo: `balance = max(0, balance − amount)` (nunca negativo).
- `expectedCashUsd` = solo pagos con método `efectivo`; `cashDifferenceUsd = contado − esperado`.
- La semana empieza en lunes (domingo = −6).
- El laboratorio se separa de "egresos operativos" para el desglose contable.

---

## 13. Multi-Pagos SENIAT

**Archivo:** `MultiPagosView.tsx` (~768)

| Operación | Detalle |
|---|---|
| **Leer** | Tabla "Tratamientos x Pagar" (fecha, tratamiento, doctor, monto, pagado, saldo $ y Bs, factura seguros) con checkbox de selección |
| **Registrar pagos** | Dos grillas: **6 métodos en Bolívares** (Efectivo, TDC, Cheque, Transferencia, TDD, Pago Móvil) y **6 en Divisas** (Efectivo, TDC, Cheque, Transferencia, TDD, Zelle) — monto + banco + referencia por fila |
| **Toggle SIN IGTF** | Desactiva el tributo; botón `handleApplyAnticipos` autocompleta el saldo en efectivo divisas |
| **Emitir factura** | `emitFacturaSeniat`: numeración, hash de firma digital, QR SENIAT |
| **Leer factura** | Vista con QR y desglose de pagos Bs/divisas |
| **Enviar** | Factura completa por WhatsApp |

### Reglas fiscales (críticas)
- **Servicios odontológicos EXENTOS de IVA** (Art. 18 Num. 4 Ley IVA) → `ivaRate: 0`, todo va a `exemptAmount`.
- **IGTF 3%** aplicado **solo sobre el monto pagado en divisas**, salvo "SIN IGTF".
- `totalUsd = subtotalUsd + igtfAmountUsd`; `totalBs = subtotalBs + igtfAmountBs`.
- Numeración: `FACT-{len+4290 padStart 8}` / control `00-{len+3419 padStart 6}`; hash `SENIAT-RANDOM-TIMESTAMP`; QR vía `api.qrserver.com`.
- Al emitir: descuenta `subtotalUsd` del saldo del paciente **y** crea un `PaymentReceipt` (`REC-FACT-...`) en la caja.
- **Limitación:** la tabla de tratamientos por pagar está **hardcodeada** (3 ítems de ejemplo) y no se conecta a `pendingCheckoutItems`.

---

## 14. Gestión de Cuotas y Tabulador

**Archivo:** `CuotasTabuladorView.tsx` (~778) — dos secciones en un mismo componente.

### A) Gestión de Cuotas

| Operación | Detalle |
|---|---|
| **Leer KPIs** | Cartera Financiada, Cuotas Vencidas (mora), Saldo por Cobrar ($ + Bs); filtro todas/pendiente/vencida/pagada |
| **Crear plan** | Paciente, concepto, total, inicial, nº cuotas, fecha inicio |
| **Pagar cuota** | `payInstallmentAmount` — conciliación FIFO que distribuye el abono entre cuotas y devuelve `unappliedUsd` |
| **Pagar siguiente** | `handlePayNextCuota` — paga la siguiente cuota completa por Pago Móvil |
| **Recordatorio** | WhatsApp por cuota |

**Reglas:**
- `generateInstallmentSchedule`: `financiado = total − inicial`; cuota base `floor(financiado/n×100)/100` y el **residual se suma a la última cuota** (exactitud al centavo).
- Vencimiento mensual por `Date.UTC(mes+i, día)`; estado `vencida` si `dueDate < hoy`.
- La inicial (>0) genera automáticamente un `recordPayment` (`INI-#####`); cada abono genera su recibo (`CUOTA-#####`).
- El Sidebar muestra un badge rojo con el total de cuotas vencidas.

### B) Tabulador & Tasa

| Operación | Detalle |
|---|---|
| **Leer/editar tasas** | 3 tasas editables (USD BCV / EUR BCV / Binance) + Sync + toggle Auto-Sync + historial (últimas 20) |
| **Convertir** | Calculadora multi-moneda ⇄ Bs |
| **Leer catálogo** | Filtrable por área y búsqueda (código/nombre/área) |
| **Editar precio** | Inline (`updateCatalogItemPrice`, mínimo 1) |
| **Ajuste masivo** | `adjustCatalogPrices(±N%)`, mínimo 1 |
| **Crear procedimiento** | Área (o crear especialidad nueva), código autogenerado, nombre, fase sugerida, precio |

**Reglas:**
- `buildNewCatalogItem` autogenera código `maxCode+1 padStart 4` y nombre `"0001 - TARTRECTOMIA"`.
- Fase sugerida automática por área: CIRUGÍA→quirúrgica, ORTODONCIA→funcional, PRÓTESIS/ESTÉTICA→protésica, resto→inicial.
- Auto-sync cada **3 minutos** (timeout 4.5 s) contra `ve.dolarapi.com`; se desactiva en modo kiosco QR.

---

## 15. Reportes & Balance

**Archivo:** `ReportsView.tsx` (~713)

### 7 modelos de reporte
`trabajos_realizados`, `cuentas_cobrar`, `pagos_especialistas`, `balance_mensual`, `caja_chica`, `listado_pacientes`, `control_divisas`.

**Filtros:** período desde/hasta, doctor (TODOS + cada uno), paciente (texto), **canal de referencia** (Instagram/Referencia/Seguro/Directo), **convenio** (Particular/Plan Corporativo/Convenio Familiar) y moneda USD/Bs.

| Reporte | Contenido |
|---|---|
| **Trabajos realizados** | Consolida `budgets.items` finalizados/en curso + secuencias, con total producido |
| **Cuentas por cobrar** | Pacientes con saldo > 0 o ítems pendientes + botón de **cobro por WhatsApp** con mensaje formal |
| **Pagos a especialistas** | % comisión, nº tratamientos, producción bruta, pago doctor, margen clínica |
| **Balance mensual** | Barras Ingresos vs Egresos + utilidad neta |
| **Caja chica / Listado de pacientes / Control de divisas** | Detalle por período |

Paginación de 20/pág + "Imprimir Reporte".

---

## 16. WhatsApp & Campañas

**Archivo:** `WhatsAppCenter.tsx` (~682)

| Operación | Detalle |
|---|---|
| **Segmentar contactos** | Género, edad min/max, mes de cumpleaños, días sin visita, solo con deuda → lista de coincidencias en vivo |
| **Campaña masiva** | Plantilla con variables `{paciente}`, `{clinica}`, `{saldo}` → encola un `WhatsAppReminder` por paciente |
| **Mensaje individual** | 5 plantillas (`recordatorio_24h`, `confirmacion_inmediata`, `presupuesto`, `recipe_digital`, `postoperatorio`) |
| **Toggle recordatorios** | `autoRemindersEnabled` global |
| **Enviar** | `wa.me` y marca `status: 'enviado'` + `sentAt` |

### Reglas de negocio
- `filterContactsSegment` **excluye por defecto** pacientes no notificables (inactivos/fallecidos), salvo `includeInactive`; muestra contador de excluidos.
- Normalización de teléfono robusta: quita `00`, corrige `58 0 xxx`, añade código país, toma el primer número válido si hay varios separados por `/ , ; |`, exige ≥7 dígitos.

---

## 17. Doctores & Liquidación

**Archivo:** `DoctoresView.tsx` (~1.263)

| Operación | Detalle |
|---|---|
| **Crear doctor** | Nombre, especialidad, **COV**, **MPPS**, RIF, email, teléfono, **% comisión**, caja asignada, estado |
| **Crear usuario de acceso** | En el mismo formulario (solo Administradora): usuario + clave, validación ≥3 y ≥6 chars, rol `doctor` vinculado por `doctorId` |
| **Editar / eliminar** | Eliminar con confirmación inline |
| **Activar en sesión** | Cambia el `activeDoctor` global |
| **Gestionar usuarios** | Modal con rol (doctor/secretaria/administradora), vinculación a doctor, activo/inactivo, filtro por rol, prohibición de auto-eliminarse |
| **Ver citas** | Banner del doctor activo con "Ver Citas del Doctor" y "Liquidación N%" |
| **Liquidar honorarios** | Especialista, desde/hasta, recaudado bruto, nº procedimientos → `generateLiquidation` |
| **Imprimir** | Comprobante de liquidación imprimible |

### Reglas de negocio
- `calculateDoctorLiquidation`: `payout = recaudado × (comisión/100 clamp 0–100)`, `clinicShare = recaudado − payout`.
- Folio `liq-{ts}`, estado `liquidado`.
- Al eliminar el doctor activo se reasigna automáticamente (`deleteDoctorAndReassignActive`).
- MPPS vacío → `'MPPS-Pendiente'`.
- Solo la Administradora ve la gestión de usuarios; los demás ven un aviso explicativo.

---

## 18. Rendimiento & Costos

**Archivos:** `RendimientoView.tsx` (~1.341), `rendimientoCalc.ts`

### 3 tabs

**A) Costo Hora-Sillón**
- 4 gauges: Costo Operativo/min, Costo Hora-Sillón, Gastos Fijos + Depreciación, Capacidad Instalada (nº consultorios + horas/mes editables).
- Calculadora interactiva: duración en sillón (slider), costo de materiales, % honorarios, % utilidad → desglose (costo tiempo + insumos = punto de equilibrio; honorarios; utilidad; **precio final sugerido**).
- Fórmulas: `costoHoraClínica = (gastosFijos + depreciaciónMensual) / horasMes`; `costoHoraSillón = / nºSillones`; `/60` por minuto.

**B) Inventario Descartables + Plantillas**
- CRUD de insumos: código, nombre, marca, especificación, precio empaque, rendimiento/usos, stock → `costPerUse = precio / usos`.
- CRUD de plantillas clínicas (7 predefinidas: Resina Z350, Endodoncia Molar, Exodoncia Simple, Profilaxis Cavitron, Ortodoncia Metálica, Cirugía Tercer Molar, Implantes): duración, ítems con cantidades, % honorarios, % utilidad → costo y precio sugerido en vivo.

**C) Depreciación de Equipos**
- CRUD: nombre, categoría (7), precio de compra, fecha, vida útil en años → `depMensual = precio/(años×12)`, `depHora = depMensual/horasMes`.

### Reglas de negocio
- `calculateTreatmentFinancialBreakdown` **normaliza** honorarios+utilidad si suman >90% (los escala proporcionalmente a 90) para evitar precios infinitos.
- Todos los redondeos a 2 decimales.

---

## 19. Gastos & Contabilidad

**Archivos:** `AdministracionView.tsx` (~717), `ExpenseReceiptModal.tsx` (~532), `expenseReceiptPdfExport.ts`

| Operación | Detalle |
|---|---|
| **Leer libro de gastos** | Filtro por mes, categoría y búsqueda libre (proveedor/descripción/factura); paginación 20 |
| **Ver resumen contable** | 4 KPI (Total Gastos, Ingresos Caja, Balance Neto, Facturas SENIAT) + margen operativo % |
| **Crear gasto** | 12 categorías (laboratorio, alquiler, telefonía, servicios, contador, alcaldía, SENIAT, INCES, IVSS, FAOV, materiales, otros), proveedor, concepto, factura, control SENIAT, referencia, monto USD, método, estado pagado/pendiente |
| **Editar gasto** | Desde el modal de comprobante (C.I./RIF, nº comprobante, estado, observaciones, **firma del proveedor en canvas**) |
| **Eliminar gasto** | `deleteExpense` |
| **Exportar CSV** | `Libro_Correlacion_Gastos_MasOrtodoncia_{mes}.csv` para el contador |
| **Imprimir / PDF** | Comprobante de Egreso oficial: datos del proveedor, tabla de sustento, monto USD + equivalente Bs, declaración formal, 2 firmas + firma digital del receptor |

### Reglas de negocio
- Folio automático `CE-{año}-{seq padStart 4}`.
- Factura `FAC-####` y control `00-#####` autogenerados si se dejan vacíos.
- `monthCorrelation = YYYY-MM` para el cruce contable.
- `amountBs = usd × tasa`.

---

## 20. Fichas de Ingreso QR

**Archivos:** `FichasIngresoView.tsx` (~752), `QrPatientIntakeShell.tsx` (~699), `qrIntakeMode.ts`

| Operación | Detalle |
|---|---|
| **Ver enlace QR** | URL pública configurable + imagen QR generada + "Vista QR" |
| **Crear plantilla de ficha** | Constructor: sección, etiqueta, tipo (`checkbox`/`text`/`textarea`/`date`), opciones |
| **Modo Tablet en sala** | Formulario en vivo + **firma en canvas** → `submitIntakeForm` (`pendiente_revision`) |
| **Handoff desde celular** | Pegar enlace `?ingreso_qr=...` → `decodeQrPatientTransferPayload` → `registerPatientFromQrIntake` |
| **Alta de paciente desde ficha** | `createPatientFromIntake` (`status → paciente_creado`) con cálculo de edad, RIF y listas separadas por coma |
| **Leer bandeja** | "Formularios Completados" con badge Pendiente/Alta, miniatura de firma, "Imprimir Bandeja" |
| **Configurar URL** | `handleSavePublicQrBase` / restaurar a la URL actual |

### Modo kiosco (`QrPatientIntakeShell`)
Cuando la URL trae `?ficha=`/`?historia_qr=`//historia-qr`, **toda la app se bloquea** y solo se muestra el formulario del paciente (5 secciones + firma). Al enviar:
- upsert del paciente (coincidencia por `patientId` o por cédula normalizada);
- creación de `IntakeSubmission`;
- generación de **enlace handoff** + QR + resumen WhatsApp para recepción.

### Reglas de negocio
- `resolvePublicQrOrigin` detecta hosts `ais-dev-*` y sugiere `ais-pre-*`; marca `isLocalOnly` si es `localhost/127.0.0.1`.
- Validación de envío: nombre, cédula y teléfono obligatorios.
- Cédula en mayúsculas; nombre en mayúsculas.

---

## 21. Configuración & Roles

**Archivo:** `ConfiguracionView.tsx` (~873) — **solo accesible si `rolePermissions[rol].configurar_clinica`**

| Sub-sección | Operaciones |
|---|---|
| **Clínica & WhatsApp** | Editar nombre comercial, RIF, teléfono, código país WA, **IGTF %**, dirección, URL pública QR, logo (upload → dataURL), plantilla de recordatorio con **vista previa en vivo**, **paleta de color** (7 presets pastel + hex con validación de contraste WCAG) |
| **Roles y Permisos** | Editar matriz de 10 capacidades × 4 roles (checkboxes) |
| **Importar Pacientes** | Ver §22 |
| **Depuración & Respaldos** | **Depurar X / ID** (`cleanInvalidPatients`), **Borrar Todas las Historias** (confirmación de 2 pasos), **Exportar Pacientes CSV**, **Respaldo JSON Completo** (clinicConfig + patients + appointments + budgets + payments) |

---

## 22. Importación de pacientes

**Archivos:** `patientImportParser.ts`, `ClinicalHistoryView` (sub-tab Importar), `ConfiguracionView`

| Operación | Detalle |
|---|---|
| **Exportar plantilla** | Excel de 10 columnas (`ID · CEDULA · APELLIDO · NOMBRE · FECHA INGRESO · ULT. CITA · DOCTOR · MOTIVO · TELEFONO · EMAIL`) |
| **Cargar archivo** | `.xlsx/.xls/.csv` (`XLSX.read`) o `.pdf` (`pdfjs-dist` con parser por coordenadas) |
| **Previsualizar** | Preview paginado con nº válidos / descartados; permite eliminar filas antes de importar |
| **Importar** | `importPatientsFromSoftware` → alta masiva; devuelve el nº importado |

### Reglas de validación (muy estrictas)
- **Rechazo por "X":** token `x`, `xx`, `xxx`… o que contenga `xx`.
- **Tokens basura rechazados:** `na, n/a, nn, sd, s/d, sin, sinnombre, sinapellido, prueba, test, paciente, desconocido, anonimo, pendiente, vacio, null, undefined`.
- **Nombre:** al menos 2 palabras alfabéticas de ≥2 letras; no puede empezar con "paciente".
- **Cédula:** `^(?:[VEJP]-?)?[\d.-]{5,14}$`, 5–10 dígitos; rechaza `0000000`/`1111111`, `SIN-CI`/`PDF`.
- **Email:** regex estándar + rechazos heurísticos (`xxx@`, `no@`, `test@`, caracteres repetidos, `xx` en dominio).
- **Deduplicación** por cédula normalizada (sin símbolos, mayúsculas).
- Los IDs se limpian a solo dígitos (quita prefijos `PDF-`, `MIG-`, `RH-`, `SIN-CI-`, `PAC-`, `HIST-`).
- Defaults cuando faltan datos: `age=30`, `gender=M`, `bloodType=O+`, `nationality=V - VENEZUELA`.

---

## 23. Reglas de negocio transversales

| # | Regla | Dónde |
|---|---|---|
| 1 | **Ningún pago deja saldo negativo:** `balance = max(0, balance − amount)` | `DentalContext` |
| 2 | **Finalización única:** un tratamiento impacta saldo/caja/secuencia una sola vez | `DentalContext` |
| 3 | **Paciente inactivo/fallecido ⇒ WhatsApp bloqueado** en todas las rutas | `isPatientNotifiable` |
| 4 | **Desactivar paciente purga sus recordatorios pendientes** | `DentalContext` |
| 5 | **Odontología exenta de IVA**; único tributo = IGTF 3% sobre divisas | `MultiPagosView` |
| 6 | **Cierre de caja:** solo efectivo cuenta como "efectivo esperado" | `dentalCalc` |
| 7 | **Cuotas:** residual exacto en la última cuota; abonos FIFO | `generateInstallmentSchedule` |
| 8 | **Honorarios + utilidad ≤ 90%** (escala automática) | `rendimientoCalc` |
| 9 | **Firma obligatoria** para guardar consentimiento | `ConsentView` |
| 10 | **Comisión doctor clamp 0–100%** | `calculateDoctorLiquidation` |
| 11 | **Solo Administradora** gestiona usuarios y configuración | `requireAdmin` + `configurar_clinica` |
| 12 | **Auto-sync de tasas cada 3 min** (timeout 4.5 s), off en kiosco QR | `DentalContext` |
| 13 | **Toda la data clínica vive en `localStorage`** → sin multiusuario real ni respaldo automático (solo export JSON manual) | — |

---

## 24. Funcionalidades no implementadas (presentes en capturas)

Varias capturas de la raíz muestran una versión anterior con marca "CLÍNICA CORONA" y elementos **que no existen en el código actual**:

| Captura | Elemento | Estado real |
|---|---|---|
| `r1-visor3d.png` | **"Visor 3D STL & CAD/CAM"** (arcada 3D, corona de zirconio, cargar `.STL`, vistas frontal/oclusal/lateral, medir mm, "3.480 triángulos") | **No implementado.** `three` está en `package.json` pero no se importa; `ClinicalImage.stlDataBase64` existe en el tipo pero nunca se usa |
| `r1-visor3d.png` | Nav "Odontodiagrama 3D" + badge "3D" + "Visor 3D (STL)" | El sidebar actual dice "Odontodiagrama" sin 3D; solo el permiso se llama `odontograma_3d` |
| Capturas Corona | Branding "CLINICA CORONA / TASA OFICIAL" | **Migrado** a `+ ORTODONCIA` (hay migración de config) |
| `pastel-dark.png` | Header "Bienvenido(a) Dr(a)" | **Existe** (modo oscuro funcional) |

Además, `PatientPortalView.tsx` (portal del paciente: aprobar presupuesto, ver cita y récipes) está implementado pero **no está enrutado** en `App.tsx` — código huérfano.

---

*Documento generado a partir del análisis del código fuente en la rama `dev`.*
