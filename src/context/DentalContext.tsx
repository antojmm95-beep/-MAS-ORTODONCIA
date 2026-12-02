import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { 
  Patient, 
  Appointment, 
  Budget, 
  BudgetItem,
  PaymentReceipt, 
  ClinicalEvolutionEntry, 
  MedicalPrescription, 
  InformedConsent, 
  WhatsAppReminder, 
  ToothCondition, 
  Role, 
  AppointmentStatus,
  ToothClinicalStatus,
  ToothSurface,
  SecuenciaTratamiento,
  ClinicalImage,
  Doctor,
  FacturaElectronicaSeniat,
  ClinicExpense,
  EquipmentItem,
  SoftwareImportPatient,
  InstallmentPlan,
  IntakeFormTemplate,
  IntakeSubmission,
  ExchangeRateLog,
  BlockedSlot,
  DoctorLiquidation,
  ClinicConfig,
  RolePermissionMatrix,
  CashClosingRecord,
  MultiCurrencyRates,
  OdontogramControlEntry,
  VademecumMedication,
  DescartableProduct,
  ProcedureCostTemplate,
  CustomConsentTemplate,
  AppUserPublic,
  UserAccountRole
} from '../types/dental';
import { mapUserAccountRoleToAppRole } from '../utils/authRoles';
import { 
  DETAILED_TREATMENT_CATALOG,
  DetailedCatalogItem,
  DENTAL_VADEMECUM,
  INITIAL_INTAKE_TEMPLATES,
  DEFAULT_CLINIC_CONFIG,
  DEFAULT_ROLE_PERMISSIONS
} from '../data/mockData';
import {
  parseVoiceCommand,
  generateInstallmentSchedule,
  conciliatePaymentIntoInstallments,
  adjustCatalogPricesByPercent,
  calculateDoctorLiquidation,
  buildNewCatalogItem,
  PureCatalogSuggestedPhase,
  buildAutoSecuenciaNote,
  parseVeDolarApiPayloads,
  applyFixedFindingToOdontogram,
  sortOdontogramControlsDesc,
  isPatientNotifiable,
  upsertVademecumMedication,
  removeVademecumMedication,
  buildWhatsAppLink,
  resolvePatientWhatsAppPhone
} from '../utils/dentalCalc';
import { resolveAppointmentStatusFlags } from '../utils/agendaDispatch';
import {
  CustomConsentTemplateInput,
  removeCustomConsentTemplate,
  upsertCustomConsentTemplate
} from '../utils/consentDocument';
import {
  DescartableInput,
  EquipmentInput,
  ProcedureTemplateInput,
  upsertDescartableProduct,
  removeDescartableProduct,
  upsertEquipmentItem,
  removeEquipmentItem,
  upsertProcedureTemplate,
  removeProcedureTemplate
} from '../utils/rendimientoCalc';
import {
  spreadsheetDateToIso,
  sanitizePatientNumericId,
  isValidCleanPatientRecord,
  partitionValidCleanPatients
} from '../utils/patientImportParser';
import {
  QrPatientIntakePayload,
  parseQrIntakeRoute,
  parseCommaListInput,
  computeAgeFromBirthDate,
  normalizeCedulaKey
} from '../utils/qrIntakeMode';
import {
  CLINIC_BRAND_NAME,
  CLINIC_EMAIL,
  CLINIC_LOGO_PATH,
  preloadClinicLogoDataUrl
} from '../utils/clinicBranding';
import {
  addDoctorAndResolveActive,
  createDoctorRecord,
  deleteDoctorAndReassignActive,
  ensureValidActiveDoctor,
  resolveFallbackDoctorName,
  updateDoctorRecord
} from '../utils/doctorManagement';
import { applyThemeToDocument } from '../utils/themePalette';
import { toCents, fromCents, lineTotalCents, lineAmountsCents } from '../utils/money';
import { reserveNextFolio, FolioCounters } from '../utils/folioRegistry';
import { derivePatientBalances } from '../utils/patientBalances';
import {
  registerCharge,
  hasChargeForSource,
  ChargeRecord
} from '../utils/billingLedger';
import { fetchWorkspace, syncWorkspace as pushWorkspace, ApiError, type WorkspaceSnapshot } from '../data/api/workspace';
import { subscribeWorkspaceEvents } from '../data/api/events';
import { createIntakeToken } from '../data/api/intake';
import { fetchAuditLog as fetchAuditLogEntries } from '../data/api/audit';
import { importLegacyLocalStorage, peekLegacyLocalStorage } from '../data/localStorageImporter';
import { hasPendingWrites, runWhenIdle } from './syncActivity';
import { CollectionSyncItem, SingletonSyncItem } from './useWorkspaceSync';

function safeStorageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore SecurityError / QuotaExceededError in restricted QR scanner WebViews
  }
}

export type NavTab = 
  | 'inicio'
  | 'agenda' 
  | 'pacientes' 
  | 'fichas_ingreso'
  | 'doctores'
  | 'odontograma' 
  | 'presupuestos' 
  | 'secuencia_ttos'
  | 'imagenes'
  | 'pagos' 
  | 'multi_pagos'
  | 'cuotas'
  | 'tabulador'
  | 'administracion'
  | 'rendimiento'
  | 'reportes'
  | 'recipes' 
  | 'consentimientos' 
  | 'whatsapp'
  | 'configuracion';

interface DentalContextType {
  // Auth & Session (token held strictly in React state memory)
  currentUser: AppUserPublic | null;
  authStatus: {
    loading: boolean;
    initialized: boolean;
    envPasscodeConfigured: boolean;
  };
  managedUsers: AppUserPublic[];
  refreshAuthStatus: () => Promise<void>;
  bootstrapAdminAccount: (input: { fullName: string; username: string; password: string }) => Promise<AppUserPublic>;
  loginWithCredentials: (username: string, password: string) => Promise<AppUserPublic>;
  /** Cambia la clave del usuario de la sesión. Renueva el token para no cortarla. */
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logoutSession: () => Promise<void>;
  fetchManagedUsers: () => Promise<AppUserPublic[]>;
  createManagedUser: (input: {
    username: string;
    fullName: string;
    password: string;
    role: UserAccountRole;
    doctorId?: string;
    doctorName?: string;
    active?: boolean;
  }) => Promise<AppUserPublic>;
  updateManagedUser: (
    id: string,
    patch: {
      username?: string;
      fullName?: string;
      password?: string;
      role?: UserAccountRole;
      doctorId?: string;
      doctorName?: string;
      active?: boolean;
    }
  ) => Promise<AppUserPublic>;
  deleteManagedUser: (id: string) => Promise<void>;

  // Navigation & Role
  currentRole: Role;
  setCurrentRole: (role: Role) => void;
  currentTab: NavTab;
  setCurrentTab: (tab: NavTab) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  isPatientKioskLocked: boolean;
  setIsPatientKioskLocked: (locked: boolean) => void;

  // Currency & Rate (Venezuela: Dólar BCV, Euro BCV, Binance USDT)
  exchangeRate: number;
  setExchangeRate: (rate: number, source?: string) => void;
  rates: MultiCurrencyRates;
  updateRates: (next: Partial<Pick<MultiCurrencyRates, 'usdBcv' | 'eurBcv' | 'binanceUsdt' | 'autoSyncEnabled'>>, source?: string) => void;
  syncExchangeRatesNow: (silent?: boolean) => Promise<void>;
  isSyncingRates: boolean;
  rateHistory: ExchangeRateLog[];

  // Selected Patient
  selectedPatientId: string;
  setSelectedPatientId: (id: string) => void;
  selectedPatient: Patient | undefined;

  // Data Stores
  patients: Patient[];
  appointments: Appointment[];
  budgets: Budget[];
  payments: PaymentReceipt[];
  evolutions: ClinicalEvolutionEntry[];
  prescriptions: MedicalPrescription[];
  consents: InformedConsent[];
  waReminders: WhatsAppReminder[];
  odontograms: Record<string, Record<number, ToothCondition>>;
  
  // Actions
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  markAppointmentsWaSent: (appointmentIds: string[]) => void;
  addAppointment: (newApt: Omit<Appointment, 'id' | 'waReminderSent' | 'waConfirmed'>) => void;
  addPatient: (newPatient: Omit<Patient, 'id' | 'balance' | 'totalBilled'>) => Patient;
  updatePatient: (patient: Patient) => void;
  deactivatePatient: (patientId: string, reason: 'fallecimiento' | 'traslado' | 'inactivo', date?: string) => void;
  reactivatePatient: (patientId: string) => void;
  clearAllPatients: () => void;
  cleanInvalidPatients: () => { removedCount: number; fixedIdsCount: number };
  /** Conteo de datos heredados en el navegador, para el aviso previo. */
  inspectLegacyLocalStorage: () => { collections: Array<{ collection: string; found: number }>; total: number };
  /** Importa (o simula) el almacén heredado del navegador a PostgreSQL/MinIO. */
  importLegacyLocalData: (options?: { dryRun?: boolean }) => Promise<import('../data/localStorageImporter').ImportReport>;
  fetchAuditLog: (filters?: import('../data/api/audit').AuditLogFilters) => Promise<import('../data/api/audit').AuditLogResponse>;
  serverSyncStatus: 'idle' | 'loading' | 'ready' | 'error';
  serverSyncError: string | null;

  // Odontogram Actions & Control History
  odontogramControls: OdontogramControlEntry[];
  addOdontogramControl: (entry: Omit<OdontogramControlEntry, 'id'>) => OdontogramControlEntry;
  setToothSurface: (toothNumber: number, surface: ToothSurface, status: ToothClinicalStatus) => void;
  setToothWholeStatus: (toothNumber: number, status: ToothClinicalStatus) => void;
  setMultipleTeethWholeStatus: (toothNumbers: number[], status: ToothClinicalStatus | 'clear') => void;
  setToothStatusSequence: (toothNumber: number, status: 'pendiente' | 'en_tratamiento' | 'finalizado') => void;
  finalizeOdontogramTooth: (patientId: string, toothNumber: number, treatmentName: string, price: number) => boolean;
  clearTooth: (toothNumber: number) => void;
  getToothCondition: (patientId: string, toothNumber: number) => ToothCondition | undefined;

  // Budget Actions
  addBudget: (budget: Omit<Budget, 'id' | 'folio'>) => Budget;
  updateBudget: (budget: Budget) => void;
  updateBudgetStatus: (budgetId: string, status: Budget['status']) => void;
  updateBudgetItem: (budgetId: string, itemId: string, fields: Partial<BudgetItem>) => void;
  deleteBudget: (budgetId: string) => void;
  addOdontogramItemToActiveBudget: (toothNumber: number, treatmentName: string, price: number) => void;

  // Payment Actions & Cierre de Caja
  recordPayment: (payment: Omit<PaymentReceipt, 'id' | 'receiptNumber'>) => PaymentReceipt;
  cashClosings: CashClosingRecord[];
  registerCashClosing: (record: Omit<CashClosingRecord, 'id' | 'folio' | 'createdAt'>) => CashClosingRecord;

  // Clinical & Evolution Actions
  addEvolutionEntry: (entry: Omit<ClinicalEvolutionEntry, 'id'>) => void;

  // Prescriptions & Consents & Vademecum
  addPrescription: (prescription: Omit<MedicalPrescription, 'id' | 'folio'>) => MedicalPrescription;
  saveConsent: (consent: Omit<InformedConsent, 'id' | 'folio'>) => InformedConsent;
  updateConsent: (consent: InformedConsent) => InformedConsent;
  deleteConsent: (consentId: string) => void;
  customConsentTemplates: CustomConsentTemplate[];
  saveCustomConsentTemplate: (input: CustomConsentTemplateInput) => CustomConsentTemplate;
  deleteCustomConsentTemplate: (id: string) => void;
  vademecumItems: VademecumMedication[];
  addVademecumMedication: (item: {
    name: string;
    presentation: string;
    defaultDose?: string;
    defaultFreq?: string;
    defaultDur?: string;
    instructions?: string;
  }) => VademecumMedication;
  deleteVademecumMedication: (id: string) => void;

  // WhatsApp Actions
  sendWhatsAppMessage: (reminderId: string, customPhone?: string, customText?: string) => void;
  scheduleWhatsAppReminder: (reminder: Omit<WhatsAppReminder, 'id' | 'status'>) => void;
  generateDirectWhatsAppUrl: (phone: string, text: string) => string;
  autoRemindersEnabled: boolean;
  setAutoRemindersEnabled: (enabled: boolean) => void;

  // Secuencia de Tratamientos & Conversaciones grabadas
  secuenciaTratamientos: SecuenciaTratamiento[];
  addSecuenciaTratamiento: (entry: Omit<SecuenciaTratamiento, 'id'>) => SecuenciaTratamiento;
  updateSecuenciaTratamiento: (entry: SecuenciaTratamiento) => void;
  deleteSecuenciaTratamiento: (id: string) => void;

  // Fotografías y Radiografías Control
  clinicalImages: ClinicalImage[];
  addClinicalImage: (image: Omit<ClinicalImage, 'id'>) => ClinicalImage;
  deleteClinicalImage: (id: string) => void;

  // Google Calendar Integration
  syncAppointmentWithGoogleCalendar: (apt: Appointment) => string;

  // Presupuesto por Voz
  addVoiceBudgetItem: (spokenText: string) => { success: boolean; message: string };

  // Toast feedback
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Doctors & Specialists
  doctors: Doctor[];
  activeDoctor: Doctor | null;
  setActiveDoctor: (doc: Doctor | null) => void;
  addDoctor: (doc: Omit<Doctor, 'id' | 'patientsTreatedCount' | 'monthlyProduction'>) => Doctor;
  updateDoctor: (doc: Doctor) => void;
  deleteDoctor: (id: string) => void;

  // Facturación Electrónica SENIAT
  seniatInvoices: FacturaElectronicaSeniat[];
  emitFacturaSeniat: (invoice: Omit<FacturaElectronicaSeniat, 'id' | 'invoiceNumber' | 'controlNumber' | 'qrCodePayload' | 'digitalSignatureHash'>) => FacturaElectronicaSeniat;

  // Administración & Gastos Operativos del Consultorio
  expenses: ClinicExpense[];
  addExpense: (expense: Omit<ClinicExpense, 'id'>) => ClinicExpense;
  updateExpense: (expense: ClinicExpense) => void;
  deleteExpense: (id: string) => void;

  // Rendimiento Clínico, Descartables, Plantillas & Depreciación
  equipment: EquipmentItem[];
  addEquipment: (eq: Omit<EquipmentItem, 'id' | 'monthlyDepreciationUsd' | 'hourlyDepreciationUsd'>) => void;
  updateEquipment: (eq: EquipmentInput & { id: string }) => EquipmentItem;
  deleteEquipment: (id: string) => void;
  descartables: DescartableProduct[];
  saveDescartable: (input: DescartableInput) => DescartableProduct;
  deleteDescartable: (id: string) => void;
  procedureTemplates: ProcedureCostTemplate[];
  saveProcedureTemplate: (input: ProcedureTemplateInput) => ProcedureCostTemplate;
  deleteProcedureTemplate: (id: string) => void;
  importPatientsFromSoftware: (importedList: SoftwareImportPatient[]) => number;

  // Concatenación Caja y Pagos con Tratamientos Finalizados
  pendingCheckoutItems: Array<{ id: string; patientId: string; patientName: string; treatmentName: string; amountUsd: number; amountBs: number; doctorName: string; date: string }>;
  addPendingCheckoutItem: (item: { patientId: string; patientName: string; treatmentName: string; amountUsd: number; doctorName: string }) => void;
  removePendingCheckoutItem: (id: string) => void;

  // Cumpleañeros del Día
  birthdayPatients: Patient[];
  sendBirthdayGreetingWA: (patient: Patient) => void;

  // Saldo a Favor y Abonos del Paciente
  applySaldoAFavor: (patientId: string, amount: number) => void;

  // Suiteexo: Cuotas & Financiamiento
  installmentPlans: InstallmentPlan[];
  createInstallmentPlan: (params: {
    patientId: string;
    patientName: string;
    budgetId?: string;
    budgetFolio?: string;
    title: string;
    totalUsd: number;
    downPaymentUsd: number;
    installmentCount: number;
    startDate: string;
  }) => InstallmentPlan;
  payInstallmentAmount: (planId: string, amountUsd: number, method?: PaymentReceipt['method']) => void;

  // Suiteexo: Tabulador Editable
  catalogItems: DetailedCatalogItem[];
  adjustCatalogPrices: (percentDelta: number) => void;
  updateCatalogItemPrice: (id: string, newPrice: number) => void;
  addCatalogItem: (item: {
    code?: string;
    name: string;
    area: string;
    suggestedPhase?: PureCatalogSuggestedPhase;
    basePrice: number;
  }) => DetailedCatalogItem;

  // Suiteexo: Fichas de Ingreso & Auto-Registro QR
  intakeTemplates: IntakeFormTemplate[];
  intakeSubmissions: IntakeSubmission[];
  createIntakeTemplate: (tpl: Omit<IntakeFormTemplate, 'id'>) => IntakeFormTemplate;
  submitIntakeForm: (sub: Omit<IntakeSubmission, 'id' | 'submittedAt' | 'status'>) => IntakeSubmission;
  createPatientFromIntake: (submissionId: string) => Patient | null;
  /** Genera un enlace público (token) para que un paciente llene su ficha sin sesión. */
  createIntakeShareLink: (input: { templateId: string; patientId?: string }) => Promise<{
    token: string;
    expiresAt: string;
  }>;
  registerPatientFromQrIntake: (
    payload: QrPatientIntakePayload & { signatureDataUrl?: string }
  ) => { patient: Patient; submission: IntakeSubmission; isExisting: boolean };

  // Suiteexo: Bloqueos de Agenda
  blockedSlots: BlockedSlot[];
  addBlockedSlot: (slot: Omit<BlockedSlot, 'id'>) => void;
  removeBlockedSlot: (id: string) => void;

  // Suiteexo: Liquidaciones Profesionales
  liquidations: DoctorLiquidation[];
  generateLiquidation: (params: {
    doctorId: string;
    periodStart: string;
    periodEnd: string;
    collectedUsd: number;
    proceduresCount: number;
  }) => DoctorLiquidation | null;

  // Suiteexo: Configuración Clínica & Roles
  clinicConfig: ClinicConfig;
  updateClinicConfig: (cfg: ClinicConfig) => void;
  rolePermissions: RolePermissionMatrix;
  updateRolePermission: (role: Role, permKey: string, allowed: boolean) => void;
}

const DentalContext = createContext<DentalContextType | undefined>(undefined);

export const DentalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Auth session kept strictly in React memory (never persisted in browser storage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUserPublic | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    initialized: boolean;
    envPasscodeConfigured: boolean;
  }>({ loading: true, initialized: true, envPasscodeConfigured: false });
  const [managedUsers, setManagedUsers] = useState<AppUserPublic[]>([]);

  // State from LocalStorage or Defaults
  const [currentRole, setCurrentRole] = useState<Role>('recepcion');
  const [currentTab, setCurrentTab] = useState<NavTab>('inicio');
  const [isPatientKioskLocked, setIsPatientKioskLocked] = useState<boolean>(false);
  // Las tasas son un singleton del servidor (`singletons.rates`); este valor solo
  // evita un parpadeo mientras llega la carga inicial.
  const [rates, setRatesState] = useState<MultiCurrencyRates>(() => ({
    usdBcv: 911.62,
    eurBcv: 1009.34,
    binanceUsdt: 1071.22,
    autoSyncEnabled: true,
    lastUpdated: new Date().toISOString().slice(0, 16).replace('T', ' '),
    sourceLabel: 'BCV Oficial + Binance P2P'
  }));
  const [isSyncingRates, setIsSyncingRates] = useState<boolean>(false);
  const exchangeRate = rates.usdBcv;
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return safeStorageGet('dentalcloud_dark') === 'true';
  });

  /**
   * Los datos clínicos y financieros arrancan VACÍOS: la única fuente de verdad
   * es PostgreSQL. Mientras `serverSyncStatus` está en `loading` la UI muestra
   * el estado de carga; si falla, se informa sin inventar datos locales.
   */
  const [patientsRaw, setPatientsRaw] = useState<Patient[]>([]);

  const [selectedPatientId, setSelectedPatientId] = useState<string>('');

  const [appointments, setAppointments] = useState<Appointment[]>([]);

  const [budgets, setBudgets] = useState<Budget[]>([]);

  const [payments, setPayments] = useState<PaymentReceipt[]>([]);

  const [evolutions, setEvolutions] = useState<ClinicalEvolutionEntry[]>([]);

  const [prescriptions, setPrescriptions] = useState<MedicalPrescription[]>([]);

  const [consents, setConsents] = useState<InformedConsent[]>([]);
  const [customConsentTemplates, setCustomConsentTemplates] = useState<CustomConsentTemplate[]>([]);

  const [waReminders, setWaReminders] = useState<WhatsAppReminder[]>([]);

  const [odontograms, setOdontograms] = useState<Record<string, Record<number, ToothCondition>>>({});

  const [odontogramControls, setOdontogramControls] = useState<OdontogramControlEntry[]>([]);

  const [secuenciaTratamientos, setSecuenciaTratamientos] = useState<SecuenciaTratamiento[]>([]);

  const [clinicalImages, setClinicalImages] = useState<ClinicalImage[]>([]);

  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const [activeDoctor, setActiveDoctor] = useState<Doctor | null>(null);

  const [seniatInvoices, setSeniatInvoices] = useState<FacturaElectronicaSeniat[]>([]);

  const [expenses, setExpenses] = useState<ClinicExpense[]>([]);

  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);

  const [descartables, setDescartables] = useState<DescartableProduct[]>([]);

  const [procedureTemplates, setProcedureTemplates] = useState<ProcedureCostTemplate[]>([]);

  const [pendingCheckoutItems, setPendingCheckoutItems] = useState<Array<{ id: string; patientId: string; patientName: string; treatmentName: string; amountUsd: number; amountBs: number; doctorName: string; date: string }>>([]);

  const [autoRemindersEnabled, setAutoRemindersEnabled] = useState<boolean>(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [installmentPlans, setInstallmentPlans] = useState<InstallmentPlan[]>([]);

  const [catalogItems, setCatalogItems] = useState<DetailedCatalogItem[]>(DETAILED_TREATMENT_CATALOG);

  const [vademecumItems, setVademecumItems] = useState<VademecumMedication[]>(() =>
    DENTAL_VADEMECUM.map((item, idx) => ({
      id: `vad-${idx + 1}`,
      ...item,
      isCustom: false
    }))
  );

  const [rateHistory, setRateHistory] = useState<ExchangeRateLog[]>([]);

  const [intakeTemplates, setIntakeTemplates] = useState<IntakeFormTemplate[]>(INITIAL_INTAKE_TEMPLATES);

  const [intakeSubmissions, setIntakeSubmissions] = useState<IntakeSubmission[]>([]);

  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);

  const [liquidations, setLiquidations] = useState<DoctorLiquidation[]>([]);

  const [clinicConfig, setClinicConfig] = useState<ClinicConfig>(() => ({
    ...DEFAULT_CLINIC_CONFIG,
    logoUrl: CLINIC_LOGO_PATH
  }));

  const [rolePermissions, setRolePermissions] = useState<RolePermissionMatrix>(DEFAULT_ROLE_PERMISSIONS);

  const [cashClosings, setCashClosings] = useState<CashClosingRecord[]>([]);

  // Ledger de cargos idempotente: garantiza que un presupuesto/tratamiento se cobre una sola vez.
  const [charges, setCharges] = useState<ChargeRecord[]>([]);

  // Contadores de folios: solo avanzan, nunca retroceden al borrar registros.
  const [folioCounters, setFolioCounters] = useState<FolioCounters>({});

  // Identificador estable de clínica: aísla los datos y deja el modelo listo
  // para multi-sede sin cambiar la forma de los registros.
  const clinicId = clinicConfig.clinicId || 'clinica-principal';

  // Estado de sincronización con PostgreSQL/MinIO.
  const [serverSnapshot, setServerSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [hydrateVersion, setHydrateVersion] = useState(0);
  const [serverSyncStatus, setServerSyncStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [serverSyncError, setServerSyncError] = useState<string | null>(null);

  // Refs espejo: mantienen la decisión sincronizada aun si dos acciones ocurren
  // antes del siguiente render (doble clic, reintento o dos cobros seguidos).
  const chargesRef = useRef<ChargeRecord[]>(charges);
  const folioCountersRef = useRef<FolioCounters>(folioCounters);
  const paymentsRef = useRef<PaymentReceipt[]>(payments);
  const seniatInvoicesRef = useRef<FacturaElectronicaSeniat[]>(seniatInvoices);

  useEffect(() => {
    chargesRef.current = charges;
  }, [charges]);

  useEffect(() => {
    folioCountersRef.current = folioCounters;
  }, [folioCounters]);

  useEffect(() => {
    paymentsRef.current = payments;
  }, [payments]);

  useEffect(() => {
    seniatInvoicesRef.current = seniatInvoices;
  }, [seniatInvoices]);

  /**
   * Saldo y facturación derivados del ledger de solo-inserción.
   *
   * `patientsRaw` es lo que se sincroniza (sin campos calculados); `patients` es
   * el estado que consumen las 20+ vistas. Al derivar el saldo en vez de mutarlo,
   * dos dispositivos que cobran al mismo tiempo no pueden pisar el registro del
   * paciente: el saldo siempre es cargos − pagos.
   */
  const patients = useMemo<Patient[]>(() => {
    if (patientsRaw.length === 0) return patientsRaw;
    const balances = derivePatientBalances(charges, payments, clinicId);
    if (balances.size === 0) return patientsRaw;

    return patientsRaw.map((patient) => {
      const ledger = balances.get(patient.id);
      if (!ledger) return patient;
      const balance = Math.max(0, fromCents(ledger.balanceCents));
      const totalBilled = Math.max(0, fromCents(ledger.billedCents));
      if (balance === patient.balance && totalBilled === patient.totalBilled) return patient;
      return { ...patient, balance, totalBilled };
    });
  }, [patientsRaw, charges, payments, clinicId]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  /**
   * Ya NO hay write-through a `localStorage`: cada colección se persiste en
   * PostgreSQL mediante `CollectionSyncItem`/`SingletonSyncItem`. El navegador
   * solo conserva preferencias de interfaz (tema, oscuro).
   */

  // La clínica aplica su tema sin volver a escribir datos de negocio en storage.
  useEffect(() => {
    preloadClinicLogoDataUrl(clinicConfig.logoUrl);
    applyThemeToDocument(clinicConfig.themePresetId, clinicConfig.customThemeColor);
  }, [clinicConfig]);

  useEffect(() => {
    setActiveDoctor(prev => {
      const valid = ensureValidActiveDoctor(doctors, prev);
      if (valid?.id === prev?.id) return prev;
      return valid;
    });
  }, [doctors]);

  // Dark mode effect (preferencia de UI, no dato clínico)
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      safeStorageSet('dentalcloud_dark', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      safeStorageSet('dentalcloud_dark', 'false');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => setIsDarkMode(prev => !prev);

  // Selected Patient computed
  const selectedPatient = patients.find(p => p.id === selectedPatientId) || patients[0];

  // Keep selectedPatientId coherent if patients change
  useEffect(() => {
    if (patients.length === 0 && selectedPatientId !== '') {
      setSelectedPatientId('');
    } else if (patients.length > 0 && !patients.some(p => p.id === selectedPatientId)) {
      setSelectedPatientId(patients[0].id);
    }
  }, [patients, selectedPatientId]);

  // Actions
  /**
   * Aplica un snapshot del workspace al estado React.
   *
   * Con `onlyCollections` presente (evento SSE) se refrescan únicamente esas
   * colecciones; sin él se aplica todo (carga inicial de sesión).
   */
  const applyWorkspaceSnapshot = React.useCallback(
    (snapshot: WorkspaceSnapshot, onlyCollections?: string[] | null) => {
      const limit = onlyCollections ? new Set(onlyCollections) : null;
      const collections = snapshot.collections || {};
      const applyArray = <T,>(name: string, setter: (next: T[]) => void) => {
        if (limit && !limit.has(name)) return;
        const remote = collections[name];
        if (!Array.isArray(remote)) return;
        setter(remote as unknown as T[]);
      };

      applyArray<Patient>('patients', setPatientsRaw);
      applyArray<Appointment>('appointments', setAppointments);
      applyArray<Budget>('budgets', setBudgets);
      applyArray<PaymentReceipt>('payments', setPayments);
      applyArray<ClinicalEvolutionEntry>('evolutions', setEvolutions);
      applyArray<MedicalPrescription>('prescriptions', setPrescriptions);
      applyArray<InformedConsent>('consents', setConsents);
      applyArray<CustomConsentTemplate>('customConsentTemplates', setCustomConsentTemplates);
      applyArray<WhatsAppReminder>('waReminders', setWaReminders);
      applyArray<OdontogramControlEntry>('odontogramControls', setOdontogramControls);
      applyArray<SecuenciaTratamiento>('secuenciaTratamientos', setSecuenciaTratamientos);
      applyArray<ClinicalImage>('clinicalImages', setClinicalImages);
      applyArray<Doctor>('doctors', setDoctors);
      applyArray<FacturaElectronicaSeniat>('seniatInvoices', setSeniatInvoices);
      applyArray<ClinicExpense>('expenses', setExpenses);
      applyArray<EquipmentItem>('equipment', setEquipment);
      applyArray<DescartableProduct>('descartables', setDescartables);
      applyArray<ProcedureCostTemplate>('procedureTemplates', setProcedureTemplates);
      applyArray<InstallmentPlan>('installmentPlans', setInstallmentPlans);
      applyArray<DetailedCatalogItem>('catalogItems', setCatalogItems);
      applyArray<VademecumMedication>('vademecumItems', setVademecumItems);
      applyArray<ExchangeRateLog>('rateHistory', setRateHistory);
      applyArray<IntakeFormTemplate>('intakeTemplates', setIntakeTemplates);
      applyArray<IntakeSubmission>('intakeSubmissions', setIntakeSubmissions);
      applyArray<BlockedSlot>('blockedSlots', setBlockedSlots);
      applyArray<DoctorLiquidation>('liquidations', setLiquidations);
      applyArray<CashClosingRecord>('cashClosings', setCashClosings);
      applyArray<ChargeRecord>('charges', setCharges);

      const singletons = (snapshot.singletons || {}) as Record<string, unknown>;
      const wantsSingleton = (key: string) => !limit || limit.has(key);
      if (wantsSingleton('clinicConfig') && singletons.clinicConfig && typeof singletons.clinicConfig === 'object') {
        setClinicConfig((prev) => ({
          ...DEFAULT_CLINIC_CONFIG,
          ...prev,
          ...(singletons.clinicConfig as Partial<ClinicConfig>)
        }));
      }
      if (wantsSingleton('rolePermissions') && singletons.rolePermissions && typeof singletons.rolePermissions === 'object') {
        setRolePermissions((prev) => ({
          ...DEFAULT_ROLE_PERMISSIONS,
          ...(singletons.rolePermissions as RolePermissionMatrix)
        }));
      }
      if (wantsSingleton('odontograms') && singletons.odontograms && typeof singletons.odontograms === 'object') {
        setOdontograms(singletons.odontograms as Record<string, Record<number, ToothCondition>>);
      }
      if (wantsSingleton('rates') && singletons.rates && typeof singletons.rates === 'object') {
        setRatesState((prev) => ({ ...prev, ...(singletons.rates as Partial<MultiCurrencyRates>) }));
      }

      const remoteCounters = snapshot.folioCounters || {};
      if (Object.keys(remoteCounters).length > 0) {
        const merged = { ...folioCountersRef.current } as Record<string, number>;
        let changed = false;
        for (const [prefix, sequence] of Object.entries(remoteCounters)) {
          const next = Math.max(merged[prefix] || 0, Number(sequence) || 0);
          if (next !== merged[prefix]) changed = true;
          merged[prefix] = next;
        }
        if (changed) {
          folioCountersRef.current = merged as FolioCounters;
          setFolioCounters(merged as FolioCounters);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!authToken) {
      setServerSyncStatus('idle');
      return;
    }

    let cancelled = false;
    setServerSyncStatus('loading');
    setServerSyncError(null);

    fetchWorkspace(authToken, clinicId)
      .then((snapshot) => {
        if (cancelled) return;
        applyWorkspaceSnapshot(snapshot, null);
        setServerSnapshot(snapshot);
        setHydrateVersion((version) => version + 1);
        setServerSyncStatus('ready');
        showToast(
          snapshot.storage === 'postgres'
            ? 'Datos sincronizados desde PostgreSQL'
            : 'Servidor en modo local (configure PostgreSQL para producción)'
        );
      })
      .catch((error) => {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : 'No se pudo cargar el espacio de trabajo.';
        // 401 = sesión inválida (cerrada o clave cambiada en otro dispositivo).
        // Se vuelve al login en lugar de dejar la app en un estado sin datos.
        if (error instanceof ApiError && error.status === 401) {
          setAuthToken(null);
          setCurrentUser(null);
          setManagedUsers([]);
          setServerSyncStatus('idle');
          showToast(message);
          return;
        }
        setServerSyncStatus('error');
        setServerSyncError(message);
        showToast(`Sin conexión al servidor: ${message}. No hay datos locales de respaldo.`);
      });

    return () => {
      cancelled = true;
    };
    // `showToast` es estable por render; el efecto solo debe reaccionar a la sesión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, clinicId]);

  /**
   * Actualización en vivo entre dispositivos (SSE).
   *
   * Cuando otro navegador guarda, el servidor avisa qué colecciones cambiaron y
   * aquí se refrescan solo esas. Si este navegador tiene escrituras pendientes,
   * el refresco se pospone hasta la cola local quede vacía para no pisarlas.
   */
  useEffect(() => {
    if (!authToken || serverSyncStatus !== 'ready') return;

    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 2000;
    let closed = false;

    const connect = async () => {
      try {
        await subscribeWorkspaceEvents({
          token: authToken,
          clinicId,
          signal: controller.signal,
          onEvent: (event) => {
            const refresh = () => {
              void fetchWorkspace(authToken, clinicId)
                .then((snapshot) => {
                  applyWorkspaceSnapshot(snapshot, event.collections);
                  setServerSnapshot(snapshot);
                })
                .catch(() => {
                  // Se reintenta en el siguiente evento o al reconectar.
                });
            };
            if (hasPendingWrites()) runWhenIdle(refresh);
            else refresh();
          }
        });
        if (closed) return;
        retryDelay = 2000;
        retryTimer = setTimeout(() => void connect(), retryDelay);
      } catch {
        if (closed || controller.signal.aborted) return;
        retryTimer = setTimeout(() => void connect(), retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30_000);
      }
    };

    void connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, clinicId, serverSyncStatus]);

  // Los contadores de folios se envían al servidor para que nunca retrocedan
  // aunque se borren documentos o se reinicie el navegador.
  useEffect(() => {
    if (!authToken || serverSyncStatus !== 'ready') return;
    const timer = setTimeout(() => {
      void pushWorkspace(authToken, clinicId, { folioCounters }).catch(() => {
        // El siguiente cambio reintenta; no se bloquea la operación clínica.
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [folioCounters, authToken, clinicId, serverSyncStatus]);

  /**
   * Reserva un folio con el contador en memoria (ref), de modo que dos llamadas
   * consecutivas en el mismo render nunca reciban el mismo número.
   */
  const reserveFolio = (
    prefix: Parameters<typeof reserveNextFolio>[1],
    existingFolios: string[] = [],
    year?: number
  ) => {
    const reservation = reserveNextFolio(
      folioCountersRef.current,
      prefix,
      existingFolios,
      year
    );
    folioCountersRef.current = reservation.counters;
    setFolioCounters(reservation.counters);
    return reservation;
  };

  /**
   * Registra un cargo una única vez y devuelve si era nuevo. Usa la ref para
   * que un doble clic no dependa del ciclo de render de React.
   */
  const commitCharge = (input: Parameters<typeof registerCharge>[1]) => {
    const ledger = registerCharge(chargesRef.current, input);
    if (ledger.isNew) {
      chargesRef.current = ledger.charges;
      setCharges(ledger.charges);
    }
    return ledger;
  };

  /**
   * El saldo ya NO se muta aquí: se deriva de cargos y pagos (ver
   * `derivePatientBalances`). Registrar un cargo o un pago basta para que todas
   * las vistas recalculen el saldo correcto, incluso si otro dispositivo cobró
   * al mismo tiempo.
   */

  const updateAppointmentStatus = (id: string, status: AppointmentStatus) => {
    setAppointments(prev =>
      prev.map(apt => {
        if (apt.id !== id) return apt;
        const resolved = resolveAppointmentStatusFlags(status, apt.waConfirmed);
        return { ...apt, ...resolved };
      })
    );
    const labels: Record<AppointmentStatus, string> = {
      agendada: 'Agendada',
      confirmada: 'Confirmada',
      no_confirmo: 'No confirmó',
      reprogramado: 'Reprogramado',
      atendido: 'Atendido',
      cancelado_paciente: 'Cancelado por el paciente',
      cancelada: 'Cancelada',
    };
    showToast(`Estado de cita actualizado a: ${labels[status]}`);
  };

  const markAppointmentsWaSent = (appointmentIds: string[]) => {
    if (!appointmentIds || appointmentIds.length === 0) return;
    const idSet = new Set(appointmentIds);
    setAppointments(prev =>
      prev.map(apt => (idSet.has(apt.id) ? { ...apt, waReminderSent: true } : apt))
    );
  };

  const addAppointment = (newApt: Omit<Appointment, 'id' | 'waReminderSent' | 'waConfirmed'>) => {
    const id = `apt-${Date.now()}`;
    const apt: Appointment = {
      ...newApt,
      id,
      waReminderSent: false,
      waConfirmed: false
    };
    setAppointments(prev => [apt, ...prev]);

    const targetPat = patients.find(p => p.id === apt.patientId);
    const canNotify = targetPat ? isPatientNotifiable(targetPat) : true;

    // Automatically queue a WhatsApp reminder ONLY if patient is active / notifiable
    if (autoRemindersEnabled && canNotify) {
      const waReminder: WhatsAppReminder = {
        id: `wa-${Date.now()}`,
        patientId: apt.patientId,
        patientName: apt.patientName,
        phone: apt.patientPhone,
        appointmentId: id,
        type: 'recordatorio_24h',
        message: `¡Hola ${apt.patientName.split(' ')[0]}! 🦷 Te confirmamos tu cita odontológica para el día ${apt.date} a las ${apt.time} con ${apt.dentistName}. Responde a este mensaje para confirmar o reagendar. ¡Te esperamos en ${clinicConfig.clinicName}!`,
        scheduledTime: `${apt.date} 08:00 AM`,
        status: 'pendiente'
      };
      setWaReminders(prev => [waReminder, ...prev]);
    }

    showToast(
      canNotify
        ? `Cita agendada para ${apt.patientName}`
        : `Cita agendada para ${apt.patientName} (notificaciones WhatsApp bloqueadas)`
    );
  };

  const getNextNumericHistoryNumber = (list: Patient[]): string => {
    const maxNum = list.reduce((max, p) => {
      const num = parseInt(sanitizePatientNumericId(p.historyNumber || p.migrationHistory, 0), 10);
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
    return String(maxNum + 1);
  };

  const addPatient = (newPatientData: Omit<Patient, 'id' | 'balance' | 'totalBilled'>): Patient => {
    const id = `pat-${Date.now()}`;
    const numericHist = newPatientData.historyNumber
      ? sanitizePatientNumericId(newPatientData.historyNumber, patients.length + 1)
      : getNextNumericHistoryNumber(patients);
    const newPat: Patient = {
      ...newPatientData,
      historyNumber: numericHist,
      migrationHistory: newPatientData.migrationHistory
        ? sanitizePatientNumericId(newPatientData.migrationHistory, patients.length + 1)
        : numericHist,
      id,
      balance: 0,
      totalBilled: 0
    };
    setPatientsRaw(prev => [newPat, ...prev]);
    setSelectedPatientId(id);
    showToast(`Paciente ${newPat.name} registrado con éxito`);
    return newPat;
  };

  const updatePatient = (updated: Patient) => {
    const cleanHist = updated.historyNumber
      ? sanitizePatientNumericId(updated.historyNumber)
      : updated.historyNumber;
    const cleanMigra = updated.migrationHistory
      ? sanitizePatientNumericId(updated.migrationHistory)
      : updated.migrationHistory;
    const normalized: Patient = {
      ...updated,
      historyNumber: cleanHist || cleanMigra,
      migrationHistory: cleanMigra || cleanHist
    };
    setPatientsRaw(prev => prev.map(p => p.id === normalized.id ? normalized : p));
    showToast(`Ficha de ${normalized.name} actualizada`);
  };

  const deactivatePatient = (
    patientId: string,
    reason: 'fallecimiento' | 'traslado' | 'inactivo',
    date?: string
  ) => {
    const today = new Date().toISOString().split('T')[0];
    setPatientsRaw(prev =>
      prev.map(p =>
        p.id === patientId
          ? {
              ...p,
              patientInactive: true,
              inactiveReason: reason,
              deceasedDate: reason === 'fallecimiento' ? date || today : undefined,
              notificationsBlocked: true
            }
          : p
      )
    );
    // Cancel pending WhatsApp reminders for this patient immediately
    setWaReminders(prev => prev.filter(r => r.patientId !== patientId || r.status === 'enviado'));
    const targetName = patients.find(p => p.id === patientId)?.name || 'Paciente';
    showToast(
      reason === 'fallecimiento'
        ? `${targetName} inactivado por fallecimiento. Todas las notificaciones fueron bloqueadas.`
        : `${targetName} marcado como inactivo. Notificaciones bloqueadas.`
    );
  };

  const reactivatePatient = (patientId: string) => {
    setPatientsRaw(prev =>
      prev.map(p =>
        p.id === patientId
          ? {
              ...p,
              patientInactive: false,
              inactiveReason: undefined,
              deceasedDate: undefined,
              notificationsBlocked: false
            }
          : p
      )
    );
    const targetName = patients.find(p => p.id === patientId)?.name || 'Paciente';
    showToast(`Ficha de ${targetName} reactivada`);
  };

  const clearAllPatients = () => {
    setPatientsRaw([]);
    setSelectedPatientId('');
    setAppointments([]);
    setBudgets([]);
    setPayments([]);
    setEvolutions([]);
    setPrescriptions([]);
    setConsents([]);
    setWaReminders([]);
    setOdontograms({});
    setOdontogramControls([]);
    setSecuenciaTratamientos([]);
    setClinicalImages([]);
    setSeniatInvoices([]);
    setInstallmentPlans([]);
    setPendingCheckoutItems([]);
    setIntakeSubmissions([]);
    showToast('Todos los registros de pacientes fueron eliminados correctamente');
  };

  const cleanInvalidPatients = (): { removedCount: number; fixedIdsCount: number } => {
    let removedCount = 0;
    let fixedIdsCount = 0;

    const cleanedList = patients
      .filter(p => {
        const ok = isValidCleanPatientRecord({
          name: p.name || '',
          cedula: p.cedula || '',
          email: p.email || ''
        });
        if (!ok) removedCount++;
        return ok;
      })
      .map((p, idx) => {
        const cleanHist = sanitizePatientNumericId(p.historyNumber || p.migrationHistory, idx + 1);
        const cleanMigra = p.migrationHistory
          ? sanitizePatientNumericId(p.migrationHistory, idx + 1)
          : cleanHist;
        if (cleanHist !== p.historyNumber || cleanMigra !== p.migrationHistory) {
          fixedIdsCount++;
        }
        return {
          ...p,
          historyNumber: cleanHist,
          migrationHistory: cleanMigra
        };
      });

    setPatientsRaw(cleanedList);
    if (!cleanedList.some(p => p.id === selectedPatientId)) {
      setSelectedPatientId(cleanedList[0]?.id || '');
    }

    showToast(
      `Depuración lista: ${removedCount} registro(s) con "X" o datos incompletos eliminados · ${fixedIdsCount} ID(s) corregidos`
    );
    return { removedCount, fixedIdsCount };
  };

  /**
   * Historial de cambios (quién creó, editó o cobró cada registro).
   * El token no sale del contexto: la vista pide los datos por esta función.
   */
  const fetchAuditLogFromServer = async (
    filters?: import('../data/api/audit').AuditLogFilters
  ) => {
    if (!authToken) throw new Error('Sesión expirada. Inicie sesión nuevamente.');
    return fetchAuditLogEntries(authToken, clinicId, filters);
  };

  const inspectLegacyLocalStorage = () => peekLegacyLocalStorage();

  /**
   * Rescata los datos que vivían en `localStorage` antes de centralizar.
   * Solo la administradora la invoca; con `dryRun` únicamente cuenta.
   */
  const importLegacyLocalData = async (options?: { dryRun?: boolean }) => {
    if (!authToken) throw new Error('Sesión expirada. Inicie sesión nuevamente.');
    const report = await importLegacyLocalStorage({
      token: authToken,
      clinicId,
      dryRun: options?.dryRun
    });
    if (!report.dryRun) {
      // La base central ya tiene los datos: se recargan para reflejarlos.
      const snapshot = await fetchWorkspace(authToken, clinicId);
      setServerSnapshot(snapshot);
      setHydrateVersion((version) => version + 1);
      showToast(`Importación completa: ${report.totalImported} registros enviados a PostgreSQL`);
    }
    return report;
  };

  // Odontogram Actions
  const getToothCondition = (patientId: string, toothNumber: number): ToothCondition | undefined => {
    return odontograms[patientId]?.[toothNumber];
  };

  const setToothSurface = (toothNumber: number, surface: ToothSurface, status: ToothClinicalStatus) => {
    if (!selectedPatientId) return;
    setOdontograms(prev => {
      const patientData = { ...(prev[selectedPatientId] || {}) };
      const currentTooth = patientData[toothNumber] || {
        number: toothNumber,
        surfaces: {}
      };

      const updatedSurfaces = { ...currentTooth.surfaces, [surface]: status };
      patientData[toothNumber] = {
        ...currentTooth,
        surfaces: updatedSurfaces
      };

      return {
        ...prev,
        [selectedPatientId]: patientData
      };
    });

    // If marked as caries or necesidad_implante, offer quick item to budget
    if (status === 'caries') {
      addOdontogramItemToActiveBudget(toothNumber, `Restauración Resina Superficie ${surface} Pz ${toothNumber}`, 45);
    }
  };

  const setToothStatusSequence = (toothNumber: number, status: 'pendiente' | 'en_tratamiento' | 'finalizado') => {
    if (!selectedPatientId) return;
    setOdontograms(prev => {
      const patientData = { ...(prev[selectedPatientId] || {}) };
      const currentTooth = patientData[toothNumber] || {
        number: toothNumber,
        surfaces: {}
      };
      patientData[toothNumber] = {
        ...currentTooth,
        statusSequence: status
      };
      return {
        ...prev,
        [selectedPatientId]: patientData
      };
    });
  };

  /**
   * Finaliza un hallazgo del odontograma cargándolo UNA sola vez.
   * Devuelve `false` si el cargo ya existía, para que la vista no refleje saldo de nuevo.
   */
  const finalizeOdontogramTooth = (
    patientId: string,
    toothNumber: number,
    treatmentName: string,
    price: number
  ): boolean => {
    const sourceId = `${patientId}::tooth-${toothNumber}`;
    const ledger = commitCharge({
      clinicId,
      patientId,
      sourceType: 'odontogram_tooth',
      sourceId,
      amountCents: toCents(price),
      createdAt: new Date().toISOString()
    });

    if (!ledger.isNew) return false;

    return true;
  };

  const setToothWholeStatus = (toothNumber: number, status: ToothClinicalStatus) => {
    if (!selectedPatientId) return;
    setOdontograms(prev => {
      const patientData = { ...(prev[selectedPatientId] || {}) };
      const currentTooth = patientData[toothNumber] || {
        number: toothNumber,
        surfaces: {}
      };

      patientData[toothNumber] = {
        ...currentTooth,
        wholeStatus: status
      };

      return {
        ...prev,
        [selectedPatientId]: patientData
      };
    });

    if (status === 'necesidad_implante') {
      addOdontogramItemToActiveBudget(toothNumber, `Colocación de Implante Pieza ${toothNumber}`, 450);
    } else if (status === 'endodoncia') {
      addOdontogramItemToActiveBudget(toothNumber, `Tratamiento Endodóntico Pieza ${toothNumber}`, 120);
    }
  };

  const clearTooth = (toothNumber: number) => {
    if (!selectedPatientId) return;
    setOdontograms(prev => ({
      ...prev,
      [selectedPatientId]: applyFixedFindingToOdontogram(prev[selectedPatientId] || {}, [toothNumber], 'clear')
    }));
    showToothClearedToast(toothNumber);
  };

  const setMultipleTeethWholeStatus = (toothNumbers: number[], status: ToothClinicalStatus | 'clear') => {
    if (!selectedPatientId || !toothNumbers || toothNumbers.length === 0) return;
    setOdontograms(prev => ({
      ...prev,
      [selectedPatientId]: applyFixedFindingToOdontogram(prev[selectedPatientId] || {}, toothNumbers, status)
    }));

    if (status === 'necesidad_implante' || status === 'endodoncia') {
      toothNumbers.forEach(num => {
        if (status === 'necesidad_implante') {
          addOdontogramItemToActiveBudget(num, `Colocación de Implante Pieza ${num}`, 450);
        } else if (status === 'endodoncia') {
          addOdontogramItemToActiveBudget(num, `Tratamiento Endodóntico Pieza ${num}`, 120);
        }
      });
    }
    showToast(
      status === 'clear'
        ? `${toothNumbers.length} pieza(s) restablecida(s) a estado Sano`
        : `Hallazgo aplicado a ${toothNumbers.length} pieza(s): ${toothNumbers.join(', ')}`
    );
  };

  const addOdontogramControl = (entry: Omit<OdontogramControlEntry, 'id'>): OdontogramControlEntry => {
    const newEntry: OdontogramControlEntry = {
      ...entry,
      id: `ctrl-${Date.now()}`
    };
    setOdontogramControls(prev => sortOdontogramControlsDesc([newEntry, ...prev]));
    const dateParts = (entry.date || '').split('-');
    const formatted = dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}` : entry.date;
    setPatientsRaw(prev =>
      prev.map(p => (p.id === entry.patientId ? { ...p, lastControlDate: formatted } : p))
    );
    showToast(`Control odontológico registrado (${formatted})`);
    return newEntry;
  };

  const showToothClearedToast = (tooth: number) => {
    showToast(`Pieza ${tooth} restablecida a estado Sano`);
  };

  // Budget Actions
  const addOdontogramItemToActiveBudget = (toothNumber: number, treatmentName: string, price: number) => {
    if (!selectedPatientId || !selectedPatient) return;
    const itemPriceCents = toCents(price);
    const activeBudget = budgets.find(b => b.patientId === selectedPatientId && b.status !== 'aprobado');
    const newItem = {
      id: `bi-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      toothNumber,
      name: treatmentName,
      category: 'Operatoria',
      quantity: 1,
      price: fromCents(itemPriceCents),
      discount: 0,
      total: fromCents(itemPriceCents)
    };

    if (activeBudget) {
      const updatedItems = [...activeBudget.items, newItem];
      const totals = updatedItems.reduce(
        (acc, curr) => {
          const line = lineAmountsCents(toCents(curr.price), curr.quantity, curr.discount);
          return {
            subtotalCents: acc.subtotalCents + line.grossCents,
            discountCents: acc.discountCents + line.discountCents,
            totalCents: acc.totalCents + line.totalCents
          };
        },
        { subtotalCents: 0, discountCents: 0, totalCents: 0 }
      );
      setBudgets(prev => prev.map(b => b.id === activeBudget.id ? {
        ...b,
        items: updatedItems,
        subtotal: fromCents(totals.subtotalCents),
        discountTotal: fromCents(totals.discountCents),
        total: fromCents(totals.totalCents)
      } : b));
    } else {
      // Create new draft budget: folio desde el contador persistente, no desde prev.length.
      const reservation = reserveFolio('PRE', budgets.map(b => b.folio));
      const newBudget: Budget = {
        id: `bud-${Date.now()}`,
        folio: reservation.folio,
        patientId: selectedPatientId,
        patientName: selectedPatient.name,
        date: new Date().toISOString().split('T')[0],
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        doctorName: resolveFallbackDoctorName(doctors, activeDoctor, clinicConfig.clinicName),
        items: [newItem],
        subtotal: fromCents(itemPriceCents),
        discountTotal: 0,
        tax: 0,
        total: fromCents(itemPriceCents),
        status: 'borrador',
        notes: 'Presupuesto vinculado directamente desde el Odontograma clínico.'
      };
      setBudgets(prev => [newBudget, ...prev]);
    }
    showToast(`Añadido al Presupuesto: Pz ${toothNumber} ($${fromCents(itemPriceCents)})`);
  };

  const updateRates = (
    next: Partial<Pick<MultiCurrencyRates, 'usdBcv' | 'eurBcv' | 'binanceUsdt' | 'autoSyncEnabled'>>,
    source = 'Actualización Manual Clínica'
  ) => {
    const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const updated: MultiCurrencyRates = {
      usdBcv: next.usdBcv && Number.isFinite(next.usdBcv) && next.usdBcv > 0 ? Math.round(next.usdBcv * 100) / 100 : rates.usdBcv,
      eurBcv: next.eurBcv && Number.isFinite(next.eurBcv) && next.eurBcv > 0 ? Math.round(next.eurBcv * 100) / 100 : rates.eurBcv,
      binanceUsdt: next.binanceUsdt && Number.isFinite(next.binanceUsdt) && next.binanceUsdt > 0 ? Math.round(next.binanceUsdt * 100) / 100 : rates.binanceUsdt,
      autoSyncEnabled: next.autoSyncEnabled !== undefined ? next.autoSyncEnabled : rates.autoSyncEnabled,
      lastUpdated: timestamp,
      sourceLabel: source
    };
    setRatesState(updated);

    if (
      next.usdBcv !== undefined ||
      next.eurBcv !== undefined ||
      next.binanceUsdt !== undefined
    ) {
      const logEntry: ExchangeRateLog = {
        id: `rate-${Date.now()}`,
        date: timestamp,
        rate: updated.usdBcv,
        eurRate: updated.eurBcv,
        binanceRate: updated.binanceUsdt,
        source
      };
      setRateHistory(prev => [logEntry, ...prev].slice(0, 20));
    }
    showToast(`Tasas actualizadas · USD BCV: ${updated.usdBcv.toFixed(2)} | EUR: ${updated.eurBcv.toFixed(2)} | Binance: ${updated.binanceUsdt.toFixed(2)} Bs`);
  };

  const setExchangeRate = (rate: number, source = 'Actualización Manual Clínica') => {
    if (!Number.isFinite(rate) || rate <= 0) return;
    updateRates({ usdBcv: rate }, source);
  };

  const syncExchangeRatesNow = async (silent = false) => {
    setIsSyncingRates(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const [dolaresRes, eurosRes] = await Promise.all([
        fetch('https://ve.dolarapi.com/v1/dolares', { signal: controller.signal }),
        fetch('https://ve.dolarapi.com/v1/euros', { signal: controller.signal })
      ]);
      const dolaresJson = dolaresRes.ok ? await dolaresRes.json() : null;
      const eurosJson = eurosRes.ok ? await eurosRes.json() : null;
      const parsed = parseVeDolarApiPayloads(dolaresJson, eurosJson, {
        usdBcv: rates.usdBcv,
        eurBcv: rates.eurBcv,
        binanceUsdt: rates.binanceUsdt
      });
      const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const updated: MultiCurrencyRates = {
        ...rates,
        ...parsed,
        lastUpdated: timestamp,
        sourceLabel: 'Auto-Sync BCV & Binance'
      };
      setRatesState(updated);
      if (!silent) {
        const logEntry: ExchangeRateLog = {
          id: `rate-${Date.now()}`,
          date: timestamp,
          rate: updated.usdBcv,
          eurRate: updated.eurBcv,
          binanceRate: updated.binanceUsdt,
          source: 'Sincronización Automática (USD BCV / EUR BCV / Binance)'
        };
        setRateHistory(prev => [logEntry, ...prev].slice(0, 20));
        showToast(`Tasas sincronizadas · USD ${updated.usdBcv.toFixed(2)} · EUR ${updated.eurBcv.toFixed(2)} · Binance ${updated.binanceUsdt.toFixed(2)} Bs`);
      }
    } catch {
      if (!silent) {
        showToast('Tasas mantenidas localmente (sin respuesta de red externa)');
      }
    } finally {
      clearTimeout(timer);
      setIsSyncingRates(false);
    }
  };

  useEffect(() => {
    if (!rates.autoSyncEnabled) return;
    if (typeof window !== 'undefined') {
      const qrCheck = parseQrIntakeRoute(window.location.search, window.location.pathname);
      if (qrCheck.isQrIntakeLocked) return;
    }
    syncExchangeRatesNow(true);
    const interval = setInterval(() => {
      syncExchangeRatesNow(true);
    }, 3 * 60 * 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rates.autoSyncEnabled]);

  const addBudget = (budgetData: Omit<Budget, 'id' | 'folio'>): Budget => {
    const id = `bud-${Date.now()}`;
    const reservation = reserveFolio('PRE', budgets.map(b => b.folio));
    const folio = reservation.folio;
    const newBudget: Budget = {
      ...budgetData,
      id,
      folio
    };
    setBudgets(prev => [newBudget, ...prev]);
    showToast(`Presupuesto Nro. ${folio} generado`);
    return newBudget;
  };

  const updateBudget = (updated: Budget) => {
    setBudgets(prev => prev.map(b => b.id === updated.id ? updated : b));
    showToast(`Presupuesto ${updated.folio} actualizado`);
  };

  const updateBudgetItem = (budgetId: string, itemId: string, fields: Partial<BudgetItem>) => {
    const targetBudget = budgets.find(b => b.id === budgetId);
    const targetItem = targetBudget?.items.find(it => it.id === itemId);

    const newPrice = fields.price !== undefined ? fields.price : (targetItem?.price ?? 0);
    const newDiscount = fields.discount !== undefined ? fields.discount : (targetItem?.discount ?? 0);
    const newQty = fields.quantity !== undefined ? fields.quantity : (targetItem?.quantity ?? 1);
    const computedTotalCents = lineTotalCents(toCents(newPrice), newQty, newDiscount);
    const computedTotal = fromCents(computedTotalCents);
    const nextStatus = fields.status !== undefined ? fields.status : targetItem?.status;
    const wasFinalized = targetItem?.status === 'finalizado' || targetItem?.status === 'realizado';
    const isNowFinalized = nextStatus === 'finalizado' || nextStatus === 'realizado';
    // Solo se automatiza el alta cuando la transición es real Y el cargo no existe todavía.
    const alreadyCharged = Boolean(
      targetItem && hasChargeForSource(charges, clinicId, 'budget_item', targetItem.id)
    );
    const shouldAutomateFinalization = Boolean(
      targetBudget && targetItem && isNowFinalized && !wasFinalized && !alreadyCharged
    );

    setBudgets(prev => prev.map(b => {
      if (b.id !== budgetId) return b;
      const updatedItems = b.items.map(it => {
        if (it.id !== itemId) return it;
        const p = fields.price !== undefined ? fields.price : it.price;
        const d = fields.discount !== undefined ? fields.discount : it.discount;
        const q = fields.quantity !== undefined ? fields.quantity : it.quantity;
        return {
          ...it,
          ...fields,
          status: fields.status !== undefined ? fields.status : it.status,
          price: p,
          discount: d,
          quantity: q,
          total: fromCents(lineTotalCents(toCents(p), q, d))
        };
      });

      // Totales del presupuesto en centavos: un único redondeo por línea.
      const totals = updatedItems.reduce(
        (acc, i) => {
          const line = lineAmountsCents(toCents(i.price), i.quantity, i.discount);
          return {
            subtotalCents: acc.subtotalCents + line.grossCents,
            discountCents: acc.discountCents + line.discountCents,
            totalCents: acc.totalCents + line.totalCents
          };
        },
        { subtotalCents: 0, discountCents: 0, totalCents: 0 }
      );

      return {
        ...b,
        items: updatedItems,
        subtotal: fromCents(totals.subtotalCents),
        discountTotal: fromCents(totals.discountCents),
        total: fromCents(totals.totalCents)
      };
    }));

    // Auto-reflect ONCE in Secuencia de Tratamientos & Cajas/Cobranzas
    if (shouldAutomateFinalization && targetBudget && targetItem) {
      const doctorFinal =
        fields.doctor ||
        targetItem.doctor ||
        targetBudget.doctorName ||
        resolveFallbackDoctorName(doctors, activeDoctor, clinicConfig.clinicName);
      const procedureFull = `${targetItem.name}${targetItem.toothNumber ? ` - Pieza #${targetItem.toothNumber}` : ''}`;

      // El ledger decide: si la clave natural ya existía, no se vuelve a cargar nada.
      const ledger = commitCharge({
        clinicId,
        patientId: targetBudget.patientId,
        sourceType: 'budget_item',
        sourceId: targetItem.id,
        amountCents: computedTotalCents,
        createdAt: new Date().toISOString()
      });

      if (!ledger.isNew) {
        showToast(`"${procedureFull}" ya estaba cargado: no se duplica la deuda del paciente`);
        return;
      }

      addSecuenciaTratamiento({
        patientId: targetBudget.patientId,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        toothNumber: targetItem.toothNumber,
        procedure: targetItem.name,
        notes: buildAutoSecuenciaNote({
          procedureName: targetItem.name,
          toothNumber: targetItem.toothNumber,
          phase: targetItem.phase as string | undefined
        }),
        doctorName: doctorFinal,
        isAutomated: true,
        linkedBudgetId: targetBudget.id
      });

      addPendingCheckoutItem({
        patientId: targetBudget.patientId,
        patientName: targetBudget.patientName,
        treatmentName: procedureFull,
        amountUsd: computedTotal,
        doctorName: doctorFinal
      });

      showToast(`"${procedureFull}" finalizado: agregado automáticamente a Secuencia de Ttos (editable) y Cuentas por Cobrar`);
    } else {
      showToast('Detalle de tratamiento actualizado');
    }
  };

  const deleteBudget = (budgetId: string) => {
    const target = budgets.find(b => b.id === budgetId);
    setBudgets(prev => prev.filter(b => b.id !== budgetId));
    showToast(`Presupuesto ${target ? target.folio : ''} eliminado del sistema`);
  };

  const updateBudgetStatus = (budgetId: string, status: Budget['status']) => {
    const targetBudget = budgets.find(b => b.id === budgetId);

    setBudgets(prev => prev.map(b => {
      if (b.id === budgetId) {
        const items = status === 'finalizado' 
          ? b.items.map(it => ({ ...it, status: 'finalizado' as const }))
          : b.items;
        return { ...b, status, items };
      }
      return b;
    }));

    if (targetBudget && status === 'finalizado') {
      // Se revisan todos los ítems: el ledger evita duplicados y también repara
      // datos heredados que quedaron marcados como finalizados sin cargo asociado.
      const billableItems = targetBudget.items;

      // Cada ítem se carga a través del ledger: si ya existía, no se duplica.
      const newCharges: ChargeRecord[] = [];

      for (const it of billableItems) {
        const procFull = `${it.name}${it.toothNumber ? ` - Pieza #${it.toothNumber}` : ''}`;
        const docName =
          it.doctor ||
          targetBudget.doctorName ||
          resolveFallbackDoctorName(doctors, activeDoctor, clinicConfig.clinicName);

        const registered = commitCharge({
          clinicId,
          patientId: targetBudget.patientId,
          sourceType: 'budget_item',
          sourceId: it.id,
          amountCents: lineTotalCents(toCents(it.price), it.quantity, it.discount),
          createdAt: new Date().toISOString()
        });

        if (!registered.isNew) continue;

        newCharges.push(registered.charge);

        addSecuenciaTratamiento({
          patientId: targetBudget.patientId,
          date: new Date().toISOString().split('T')[0],
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          toothNumber: it.toothNumber,
          procedure: it.name,
          notes: buildAutoSecuenciaNote({
            procedureName: it.name,
            toothNumber: it.toothNumber,
            phase: it.phase as string | undefined
          }),
          doctorName: docName,
          isAutomated: true,
          linkedBudgetId: targetBudget.id
        });

        addPendingCheckoutItem({
          patientId: targetBudget.patientId,
          patientName: targetBudget.patientName,
          treatmentName: procFull,
          amountUsd: fromCents(registered.charge.amountCents),
          doctorName: docName
        });
      }
    } else if (targetBudget && (status === 'aprobado' || status === 'tratamiento') && targetBudget.status !== 'aprobado' && targetBudget.status !== 'tratamiento') {
      // La aprobación NO carga saldo: el cargo nace cuando el tratamiento se finaliza.
      // Así "Aceptar y Facturar" + finalizar ítem no suma dos veces la misma deuda.
    }

    showToast(`Estatus de Presupuesto: ${status.toUpperCase()}`);
  };

  // Payment Recording
  const recordPayment = (paymentData: Omit<PaymentReceipt, 'id' | 'receiptNumber'>): PaymentReceipt => {
    const yearStr = (paymentData.date || new Date().toISOString().split('T')[0]).slice(0, 4);

    // Idempotencia: el mismo cobro (misma fuente natural) no se descuenta dos veces.
    const duplicate = paymentsRef.current.find(p => {
      if (p.patientId !== paymentData.patientId) return false;
      if (paymentData.idempotencyKey) {
        return p.idempotencyKey === paymentData.idempotencyKey;
      }
      return Boolean(
        paymentData.treatmentRefId && p.treatmentRefId === paymentData.treatmentRefId
      );
    });
    if (duplicate) {
      showToast(`Este cobro ya estaba registrado (${duplicate.receiptNumber})`);
      return duplicate;
    }

    const reservation = reserveFolio(
      'REC',
      paymentsRef.current.map(p => p.receiptNumber),
      Number(yearStr)
    );

    const id = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const receiptNumber = reservation.folio;
    const newReceipt: PaymentReceipt = {
      ...paymentData,
      id,
      receiptNumber
    };
    paymentsRef.current = [newReceipt, ...paymentsRef.current];
    setPayments(paymentsRef.current);

    showToast(`Pago de $${paymentData.amount} registrado (${receiptNumber})`);
    return newReceipt;
  };

  const registerCashClosing = (
    recordData: Omit<CashClosingRecord, 'id' | 'folio' | 'createdAt'>
  ): CashClosingRecord => {
    const yearStr = new Date().toISOString().slice(0, 4);
    const reservation = reserveFolio(
      'CIE',
      cashClosings.map(c => c.folio),
      Number(yearStr)
    );

    const id = `close-${Date.now()}`;
    const folio = reservation.folio;
    const now = new Date();
    const createdAt = `${now.toISOString().split('T')[0]} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const created: CashClosingRecord = {
      ...recordData,
      id,
      folio,
      createdAt
    };
    setCashClosings(prev => [created, ...prev]);
    showToast(`Cierre de caja ${created.period.toUpperCase()} registrado (${folio})`);
    return created;
  };

  // Clinical Evolutions
  const addEvolutionEntry = (entryData: Omit<ClinicalEvolutionEntry, 'id'>) => {
    const id = `evo-${Date.now()}`;
    const newEntry: ClinicalEvolutionEntry = {
      ...entryData,
      id
    };
    setEvolutions(prev => [newEntry, ...prev]);
    showToast('Nota de evolución clínica guardada en expediente');
  };

  // Prescriptions & Vademecum
  const addPrescription = (prescriptionData: Omit<MedicalPrescription, 'id' | 'folio'>): MedicalPrescription => {
    const id = `rx-${Date.now()}`;
    const yearStr = new Date().toISOString().slice(0, 4);
    const reservation = reserveFolio(
      'RX',
      prescriptions.map(p => p.folio),
      Number(yearStr)
    );
    const folio = reservation.folio;
    const newRx: MedicalPrescription = {
      ...prescriptionData,
      id,
      folio
    };
    setPrescriptions(prev => [newRx, ...prev]);
    showToast(`Récipe odontológico ${folio} emitido`);
    return newRx;
  };

  const addVademecumMedication = (item: {
    name: string;
    presentation: string;
    defaultDose?: string;
    defaultFreq?: string;
    defaultDur?: string;
    instructions?: string;
  }): VademecumMedication => {
    const { list, saved, isUpdate } = upsertVademecumMedication(vademecumItems, item);
    setVademecumItems(list);
    showToast(
      isUpdate
        ? `Medicamento "${saved.name}" actualizado en el vademécum`
        : `Medicamento "${saved.name}" agregado al vademécum`
    );
    return saved;
  };

  const deleteVademecumMedication = (id: string) => {
    setVademecumItems(prev => removeVademecumMedication(prev, id));
    showToast('Medicamento eliminado del vademécum');
  };

  // Consents
  const saveConsent = (consentData: Omit<InformedConsent, 'id' | 'folio'>): InformedConsent => {
    const id = `con-${Date.now()}`;
    const yearStr = new Date().toISOString().slice(0, 4);
    const reservation = reserveFolio(
      'CI',
      consents.map(c => c.folio),
      Number(yearStr)
    );
    const folio = reservation.folio;
    const newConsent: InformedConsent = {
      ...consentData,
      id,
      folio
    };
    setConsents(prev => [newConsent, ...prev]);
    showToast(`Consentimiento firmado y archivado legalmente`);
    return newConsent;
  };

  const updateConsent = (updatedConsent: InformedConsent): InformedConsent => {
    const stamped: InformedConsent = {
      ...updatedConsent,
      updatedAt: new Date().toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
    };
    setConsents(prev => prev.map(c => (c.id === stamped.id ? stamped : c)));
    showToast(`Consentimiento ${stamped.folio} actualizado satisfactoriamente`);
    return stamped;
  };

  const deleteConsent = (consentId: string) => {
    setConsents(prev => prev.filter(c => c.id !== consentId));
    showToast('Consentimiento eliminado del historial');
  };

  const saveCustomConsentTemplate = (input: CustomConsentTemplateInput): CustomConsentTemplate => {
    const { list, saved, isUpdate } = upsertCustomConsentTemplate(customConsentTemplates, input);
    setCustomConsentTemplates(list);
    showToast(
      isUpdate
        ? `Consentimiento personalizado "${saved.shortLabel}" actualizado`
        : `Consentimiento personalizado "${saved.shortLabel}" agregado`
    );
    return saved;
  };

  const deleteCustomConsentTemplate = (id: string) => {
    setCustomConsentTemplates(prev => removeCustomConsentTemplate(prev, id));
    showToast('Consentimiento personalizado eliminado');
  };

  // WhatsApp helpers
  const generateDirectWhatsAppUrl = (phone: string, text: string): string => {
    const code = (clinicConfig.waCountryCode || '58').replace(/[^0-9]/g, '') || '58';
    return buildWhatsAppLink(phone, text, code);
  };

  const sendWhatsAppMessage = (reminderId: string, customPhone?: string, customText?: string) => {
    const reminder = waReminders.find(r => r.id === reminderId);
    const targetPatientObj = patients.find(p => p.id === (reminder?.patientId || selectedPatientId));
    if (targetPatientObj && !isPatientNotifiable(targetPatientObj)) {
      showToast('Notificación bloqueada: el paciente está marcado como Inactivo / Fallecido');
      return;
    }

    const resolved = resolvePatientWhatsAppPhone(
      targetPatientObj || selectedPatient,
      customPhone || reminder?.phone,
      clinicConfig.waCountryCode || '58'
    );
    const targetPhone = resolved.rawPhone;
    const targetText =
      customText ||
      reminder?.message ||
      `Hola ${selectedPatient?.name || ''}, te escribimos de ${clinicConfig.clinicName}.`;

    if (!resolved.normalizedPhone) {
      showToast('No hay número telefónico disponible para enviar WhatsApp');
      return;
    }

    const url = generateDirectWhatsAppUrl(resolved.normalizedPhone, targetText);

    // Mark as sent in state
    setWaReminders(prev => prev.map(r => r.id === reminderId ? {
      ...r,
      status: 'enviado',
      sentAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    } : r));

    // Open WhatsApp in new tab or app
    window.open(url, '_blank');
    showToast('Abriendo WhatsApp y mensaje enviado a cola ✓');
  };

  const scheduleWhatsAppReminder = (reminderData: Omit<WhatsAppReminder, 'id' | 'status'>) => {
    const targetPat = patients.find(p => p.id === reminderData.patientId);
    if (targetPat && !isPatientNotifiable(targetPat)) {
      showToast('Recordatorio bloqueado: el paciente está inactivo o fallecido');
      return;
    }
    const id = `wa-${Date.now()}`;
    const reminder: WhatsAppReminder = {
      ...reminderData,
      id,
      status: 'pendiente'
    };
    setWaReminders(prev => [reminder, ...prev]);
    showToast('Recordatorio programado en el bot de WhatsApp');
  };

  // Secuencia de Tratamientos Actions
  const addSecuenciaTratamiento = (entryData: Omit<SecuenciaTratamiento, 'id'>): SecuenciaTratamiento => {
    const id = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newEntry: SecuenciaTratamiento = {
      ...entryData,
      id
    };
    setSecuenciaTratamientos(prev => [newEntry, ...prev]);
    return newEntry;
  };

  const updateSecuenciaTratamiento = (updated: SecuenciaTratamiento) => {
    setSecuenciaTratamientos(prev => prev.map(s => (s.id === updated.id ? updated : s)));
    showToast('Secuencia de tratamiento personalizada y guardada');
  };

  const deleteSecuenciaTratamiento = (id: string) => {
    setSecuenciaTratamientos(prev => prev.filter(s => s.id !== id));
    showToast('Registro eliminado de la secuencia');
  };

  // Clinical Images Actions
  const addClinicalImage = (imageData: Omit<ClinicalImage, 'id'>): ClinicalImage => {
    const id = `img-${Date.now()}`;
    const newImg: ClinicalImage = {
      ...imageData,
      id
    };
    setClinicalImages(prev => [newImg, ...prev]);
    showToast(`Imagen ${newImg.title} guardada en expediente`);
    return newImg;
  };

  const deleteClinicalImage = (id: string) => {
    setClinicalImages(prev => prev.filter(img => img.id !== id));
    showToast('Imagen eliminada del expediente');
  };

  // Google Calendar Integration
  const syncAppointmentWithGoogleCalendar = (apt: Appointment): string => {
    const cleanDate = apt.date.replace(/-/g, '');
    const [hours, minutes] = apt.time.split(':');
    const startHour = (hours || '10').padStart(2, '0');
    const startMin = (minutes || '00').padStart(2, '0');

    // End time
    const startObj = new Date(`${apt.date}T${startHour}:${startMin}:00`);
    const endObj = new Date(startObj.getTime() + (apt.durationMinutes || 45) * 60000);
    const endHour = String(endObj.getHours()).padStart(2, '0');
    const endMin = String(endObj.getMinutes()).padStart(2, '0');

    const dates = `${cleanDate}T${startHour}${startMin}00/${cleanDate}T${endHour}${endMin}00`;
    const title = `🦷 Cita Dental: ${apt.patientName} (${apt.treatmentType})`;
    const clinicLabel = clinicConfig.clinicName || '+ ORTODONCIA';
    const details = `Cita Odontológica en ${clinicLabel}\nPaciente: ${apt.patientName}\nTeléfono: ${apt.patientPhone}\nTratamiento: ${apt.treatmentType}\nDoctor: ${apt.dentistName}\nNotas: ${apt.notes || 'Sin notas adicionales'}`;
    const location = clinicConfig.address || clinicLabel;

    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${dates}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(location)}`;

    setAppointments(prev => prev.map(a => a.id === apt.id ? { ...a, googleCalendarSync: true } : a));
    window.open(url, '_blank');
    showToast(`Abriendo Google Calendar para cita de ${apt.patientName}`);
    return url;
  };

  // Voice Budget Assistant
  const addVoiceBudgetItem = (spokenText: string): { success: boolean; message: string } => {
    const { toothNumber, price: detectedPrice } = parseVoiceCommand(spokenText);
    let price = detectedPrice;

    let treatmentName = spokenText;
    const lower = spokenText.toLowerCase();

    if (lower.includes('resina') || lower.includes('obturaci') || lower.includes('caries')) {
      treatmentName = toothNumber ? `Restauración Resina Pieza ${toothNumber}` : 'Restauración Resina Fotocurada';
      if (!price) price = 45;
    } else if (lower.includes('profilaxis') || lower.includes('limpieza')) {
      treatmentName = 'Profilaxis Dental Ultrasónica y Aeropulido';
      if (!price) price = 45;
    } else if (lower.includes('endodoncia') || lower.includes('conducto')) {
      treatmentName = toothNumber ? `Tratamiento de Conducto Pieza ${toothNumber}` : 'Tratamiento de Conducto';
      if (!price) price = 120;
    } else if (lower.includes('corona') || lower.includes('zirconio')) {
      treatmentName = toothNumber ? `Corona Zirconio Pieza ${toothNumber}` : 'Corona de Porcelana Libre de Metal';
      if (!price) price = 280;
    } else if (lower.includes('extracc') || lower.includes('exodoncia') || lower.includes('sacar')) {
      treatmentName = toothNumber ? `Exodoncia Pieza ${toothNumber}` : 'Exodoncia Simple de Pieza Dental';
      if (!price) price = 45;
    } else if (lower.includes('blanqueamiento')) {
      treatmentName = 'Blanqueamiento Dental LED en Consultorio';
      if (!price) price = 150;
    } else if (lower.includes('ortodoncia') || lower.includes('control') || lower.includes('bracket')) {
      treatmentName = 'Control Mensual de Ortodoncia';
      if (!price) price = 35;
    }

    const finalPrice = price || 45;
    addOdontogramItemToActiveBudget(toothNumber || 16, treatmentName, finalPrice);
    const msg = `Presupuesto por voz: ${treatmentName} ($${finalPrice})`;
    return { success: true, message: msg };
  };

  // Doctor Handlers
  const addDoctor = (docData: Omit<Doctor, 'id' | 'patientsTreatedCount' | 'monthlyProduction'>): Doctor => {
    const newDoc = createDoctorRecord(docData);
    const { nextDoctors, nextActiveDoctor } = addDoctorAndResolveActive(doctors, activeDoctor, newDoc);
    setDoctors(nextDoctors);
    setActiveDoctor(nextActiveDoctor);
    const label = /^dr[a]?\.?\s/i.test(newDoc.name) ? newDoc.name : `Dr(a). ${newDoc.name}`;
    showToast(`${label} agregado al equipo`);
    return newDoc;
  };

  const updateDoctor = (doc: Doctor) => {
    setDoctors(prev => updateDoctorRecord(prev, doc));
    if (activeDoctor?.id === doc.id) {
      setActiveDoctor(doc);
    }
    showToast(`Perfil de ${doc.name} actualizado`);
  };

  const deleteDoctor = (id: string) => {
    const { nextDoctors, nextActiveDoctor, removedDoctor } = deleteDoctorAndReassignActive(
      doctors,
      activeDoctor,
      id
    );
    setDoctors(nextDoctors);
    setActiveDoctor(nextActiveDoctor);
    if (removedDoctor) {
      const label = /^dr[a]?\.?\s/i.test(removedDoctor.name)
        ? removedDoctor.name
        : `Dr(a). ${removedDoctor.name}`;
      showToast(`${label} eliminado del equipo`);
    }
  };

  // Facturación Electrónica SENIAT Handler
  const emitFacturaSeniat = (invoiceData: Omit<FacturaElectronicaSeniat, 'id' | 'invoiceNumber' | 'controlNumber' | 'qrCodePayload' | 'digitalSignatureHash'>): FacturaElectronicaSeniat => {
    // La misma fuente (tratamientos ya facturados) no genera una segunda factura
    // ni vuelve a descontar saldo; un doble clic devuelve la factura existente.
    const requestedSourceKeys = invoiceData.sourceKeys
      ? invoiceData.sourceKeys
      : invoiceData.sourceKey
        ? [invoiceData.sourceKey]
        : [];
    if (requestedSourceKeys.length > 0) {
      const existing = seniatInvoicesRef.current.find(inv => {
        const issuedKeys = inv.sourceKeys ?? (inv.sourceKey ? [inv.sourceKey] : []);
        return (
          inv.patientId === invoiceData.patientId &&
          requestedSourceKeys.some(key => issuedKeys.includes(key))
        );
      });
      if (existing) {
        showToast(`Estos tratamientos ya fueron facturados (${existing.invoiceNumber})`);
        return existing;
      }
    }

    const invoiceReservation = reserveFolio(
      'FACT',
      seniatInvoicesRef.current.map(inv => inv.invoiceNumber)
    );
    const controlReservation = reserveFolio(
      'CTRL',
      seniatInvoicesRef.current.map(inv => inv.controlNumber)
    );

    const invoiceNumber = invoiceReservation.folio;
    const controlNumber = controlReservation.folio;
    const hash = 'SENIAT-' + Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Date.now().toString(36).toUpperCase();
    // El payload se guarda como texto: el QR se dibuja en el render, sin peticiones externas.
    const qrCodePayload = `SENIAT|RIF:${clinicConfig.rif || 'J-31298456-0'}|FACT:${invoiceNumber}|CTRL:${controlNumber}|MONTO_BS:${invoiceData.totalBs.toFixed(2)}|IGTF_BS:${invoiceData.igtfAmountBs.toFixed(2)}|FECHA:${invoiceData.date}`;

    const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newInvoice: FacturaElectronicaSeniat = {
      ...invoiceData,
      id: invoiceId,
      invoiceNumber,
      controlNumber,
      qrCodePayload,
      digitalSignatureHash: hash
    };

    seniatInvoicesRef.current = [newInvoice, ...seniatInvoicesRef.current];
    setSeniatInvoices(seniatInvoicesRef.current);

    // La factura cubre el saldo pendiente del paciente y registra UN solo pago por ese monto.
    // El descuento de saldo se hace aquí una única vez; registrar un recibo manual del mismo
    // concepto ya no vuelve a descontar (ver recordPayment con idempotencia por referencia).
    const appliedCents = Math.min(
      toCents(invoiceData.subtotalUsd),
      Math.max(
        0,
        (derivePatientBalances(
          chargesRef.current,
          paymentsRef.current,
          clinicId
        ).get(invoiceData.patientId)?.balanceCents ?? 0)
      )
    );

    if (appliedCents > 0) {
      // Recibo con folio consecutivo propio y clave idempotente ligada a la factura.
      const receiptReservation = reserveFolio(
        'REC',
        paymentsRef.current.map(p => p.receiptNumber),
        Number(invoiceData.date.slice(0, 4))
      );
      const payRec: PaymentReceipt = {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        receiptNumber: receiptReservation.folio,
        patientId: invoiceData.patientId,
        patientName: invoiceData.patientName,
        date: invoiceData.date,
        amount: fromCents(appliedCents),
        method: invoiceData.paymentBreakdown.divisaPayments.length > 0 ? 'efectivo' : 'pago_movil',
        reference: controlNumber,
        concept: `Factura Fiscal SENIAT ${invoiceNumber} (${invoiceData.items.length} tratamientos)`,
        cashierName: invoiceData.doctorName,
        idempotencyKey: `invoice:${invoiceId}`,
        treatmentRefId: `invoice:${invoiceId}`,
        notes: `Factura Electrónica SENIAT Control N° ${controlNumber} - IGTF: $${invoiceData.igtfAmountUsd.toFixed(2)}`
      };
      paymentsRef.current = [payRec, ...paymentsRef.current];
      setPayments(paymentsRef.current);
    }

    showToast(`Factura Electrónica SENIAT ${invoiceNumber} emitida con éxito`);
    return newInvoice;
  };

  // Expense Handlers
  const addExpense = (expenseData: Omit<ClinicExpense, 'id'>): ClinicExpense => {
    const yearStr = (expenseData.date || new Date().toISOString().split('T')[0]).slice(0, 4) || '2026';
    const explicitFolio = expenseData.receiptFolio?.trim();
    const reservation = explicitFolio
      ? null
      : reserveFolio('CE', expenses.map(e => e.receiptFolio || ''), Number(yearStr));
    const newExp: ClinicExpense = {
      ...expenseData,
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      receiptFolio: explicitFolio || reservation!.folio
    };
    setExpenses(prev => [newExp, ...prev]);
    showToast(`Gasto "${newExp.description}" registrado (${newExp.receiptFolio})`);
    return newExp;
  };

  const updateExpense = (updated: ClinicExpense) => {
    setExpenses(prev => prev.map(e => (e.id === updated.id ? updated : e)));
    showToast(`Comprobante de pago "${updated.providerName}" actualizado`);
  };

  const deleteExpense = (id: string) => {
    setExpenses(prev => prev.filter(e => e.id !== id));
    showToast('Gasto eliminado de administración');
  };

  // Equipment Handlers (Depreciation)
  const addEquipment = (eqData: Omit<EquipmentItem, 'id' | 'monthlyDepreciationUsd' | 'hourlyDepreciationUsd'>) => {
    const { nextList, item } = upsertEquipmentItem(equipment, eqData);
    setEquipment(nextList);
    showToast(`Equipo "${item.name}" agregado a inventario`);
  };

  const updateEquipment = (eqData: EquipmentInput & { id: string }): EquipmentItem => {
    const { nextList, item } = upsertEquipmentItem(equipment, eqData);
    setEquipment(nextList);
    showToast(`Equipo "${item.name}" actualizado ($${item.monthlyDepreciationUsd.toFixed(2)}/mes)`);
    return item;
  };

  const deleteEquipment = (id: string) => {
    setEquipment(prev => removeEquipmentItem(prev, id));
    showToast('Equipo eliminado del inventario de depreciación');
  };

  // Descartables Inventory Handlers
  const saveDescartable = (input: DescartableInput): DescartableProduct => {
    const { nextList, item } = upsertDescartableProduct(descartables, input);
    setDescartables(nextList);
    showToast(
      input.id
        ? `Insumo "${item.name}" actualizado ($${item.costPerUse.toFixed(2)}/uso)`
        : `Insumo "${item.name}" agregado (#${item.code})`
    );
    return item;
  };

  const deleteDescartable = (id: string) => {
    setDescartables(prev => removeDescartableProduct(prev, id));
    showToast('Producto eliminado del inventario descartable');
  };

  // Custom & Default Procedure Templates Handlers
  const saveProcedureTemplate = (input: ProcedureTemplateInput): ProcedureCostTemplate => {
    const { nextList, template } = upsertProcedureTemplate(procedureTemplates, input);
    setProcedureTemplates(nextList);
    showToast(
      input.id
        ? `Plantilla "${template.name}" actualizada`
        : `Plantilla personalizada "${template.name}" guardada`
    );
    return template;
  };

  const deleteProcedureTemplate = (id: string) => {
    setProcedureTemplates(prev => removeProcedureTemplate(prev, id));
    showToast('Plantilla clínica eliminada');
  };

  // Software Patient Import (Formato 10 columnas / Excel / PDF / Otros softwares)
  const importPatientsFromSoftware = (importedList: SoftwareImportPatient[]): number => {
    const existingCedulas = new Set(
      patients
        .map(p => (p.cedula || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
        .filter(c => c && !c.startsWith('SINCI') && !c.startsWith('PDF'))
    );

    // Filtrar obligatoriamente: sin "X" en nombre/apellido/cédula y con nombre, apellido, cédula y correo válidos
    const { valid: cleanItems, rejected } = partitionValidCleanPatients(importedList);

    const newPatients: Patient[] = [];
    const baseTimestamp = Date.now();
    let nextSeq = patients.reduce((max, p) => {
      const n = parseInt(sanitizePatientNumericId(p.historyNumber || p.migrationHistory, 0), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);

    cleanItems.forEach((item, idx) => {
      const normalizedCi = (item.cedula || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (normalizedCi) {
        if (existingCedulas.has(normalizedCi)) {
          return;
        }
        existingCedulas.add(normalizedCi);
      }

      nextSeq += 1;
      const cleanNumericId = sanitizePatientNumericId(item.historyNumber, nextSeq);

      const isoLastVisit =
        spreadsheetDateToIso(item.lastAppointmentDate || '') ||
        spreadsheetDateToIso(item.admissionDate || '') ||
        new Date().toISOString().split('T')[0];

      newPatients.push({
        id: `pat-import-${baseTimestamp}-${idx}`,
        name: item.name,
        cedula: item.cedula,
        phone: item.phone || '',
        email: item.email || '',
        age: 30,
        gender: 'M',
        bloodType: 'O+',
        nationality: 'V - VENEZUELA',
        patientType: 'adulto',
        allergies: [],
        systemicConditions: [],
        regularMedications: [],
        historyNumber: cleanNumericId,
        migrationHistory: cleanNumericId,
        admissionDate: item.admissionDate || undefined,
        lastControlDate: item.lastAppointmentDate || undefined,
        assignedDoctor: item.doctorName || CLINIC_BRAND_NAME,
        consultationReason: item.consultationReason || 'control',
        phones: {
          mobile: item.phone || ''
        },
        emergencyContact: {
          name: '',
          phone: '',
          relationship: ''
        },
        balance: item.balance || 0,
        saldoAFavor: 0,
        totalBilled: item.balance || 0,
        lastVisit: isoLastVisit
      });
    });

    if (newPatients.length === 0) {
      showToast(
        rejected.length > 0
          ? `0 pacientes importados (${rejected.length} descartados por "X" o falta de nombre/apellido/cédula/correo)`
          : 'No se importaron pacientes nuevos (cédulas duplicadas o archivo vacío)'
      );
      return 0;
    }

    setPatientsRaw(prev => [...newPatients, ...prev]);
    if (!selectedPatientId) {
      setSelectedPatientId(newPatients[0].id);
    }
    const skippedNote = rejected.length > 0 ? ` (${rejected.length} descartados por datos incompletos o con "X")` : '';
    showToast(`${newPatients.length} pacientes válidos importados${skippedNote}`);
    return newPatients.length;
  };

  // Pending Checkout & Treatment Integration
  const addPendingCheckoutItem = (item: { patientId: string; patientName: string; treatmentName: string; amountUsd: number; doctorName: string }) => {
    const amountCents = toCents(item.amountUsd);
    const newItem = {
      id: `pco-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      patientId: item.patientId,
      patientName: item.patientName,
      treatmentName: item.treatmentName,
      amountUsd: fromCents(amountCents),
      amountBs: fromCents(Math.round(amountCents * exchangeRate)),
      doctorName: item.doctorName,
      date: new Date().toISOString().split('T')[0]
    };
    setPendingCheckoutItems(prev => [newItem, ...prev]);
    showToast(`Tratamiento "${item.treatmentName}" enviado a Cajas y Pagos`);
  };

  const removePendingCheckoutItem = (id: string) => {
    setPendingCheckoutItems(prev => prev.filter(i => i.id !== id));
  };

  // Birthday Patients (excluye pacientes inactivos / fallecidos)
  const birthdayPatients = patients.filter(p => {
    if (!isPatientNotifiable(p)) return false;
    if (!p.birthDate) return false;
    const today = new Date();
    const parts = p.birthDate.split('-');
    if (parts.length === 3) {
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      return m === (today.getMonth() + 1) && d === today.getDate();
    }
    return false;
  });

  const sendBirthdayGreetingWA = (patient: Patient) => {
    if (!isPatientNotifiable(patient)) {
      showToast('Notificación bloqueada: el paciente está inactivo o fallecido.');
      return;
    }
    const brandDisplay = clinicConfig.clinicName || CLINIC_BRAND_NAME;
    const text = 
`🎉🎂 *¡FELIZ CUMPLEAÑOS TE DESEA ${brandDisplay.toUpperCase()}!* 🎂🎉

Estimado(a) *${patient.name}*,
De parte de todo el equipo de odontólogos de *${brandDisplay}*, le enviamos nuestras más afectuosas felicitaciones en su día especial. Deseamos que disfrute de este día con alegría, salud y una sonrisa sana y brillante.

🎁 *Detalle Especial de Cumpleaños:* Le obsequiamos un *20% de descuento* en su próxima limpieza dental profunda o tratamiento profiláctico durante su mes aniversario.

¡Feliz cumpleaños!
_${brandDisplay.toUpperCase()} · Salud y Estética Dental Integral_
📍 Caracas, Venezuela · Telf: ${clinicConfig.phone || '+58-424-2140058'}`;

    const url = generateDirectWhatsAppUrl(patient.phone, text);
    window.open(url, '_blank');
    showToast(`Felicitación de cumpleaños enviada por WhatsApp a ${patient.name}`);
  };

  const applySaldoAFavor = (patientId: string, amount: number) => {
    setPatientsRaw(prev => prev.map(p => {
      if (p.id === patientId) {
        return {
          ...p,
          saldoAFavor: (p.saldoAFavor || 0) + amount
        };
      }
      return p;
    }));
    showToast(`Abono / Saldo a favor de $${amount} acreditado al paciente`);
  };

  // Suiteexo: Cuotas & Financiamiento
  const createInstallmentPlan = (params: {
    patientId: string;
    patientName: string;
    budgetId?: string;
    budgetFolio?: string;
    title: string;
    totalUsd: number;
    downPaymentUsd: number;
    installmentCount: number;
    startDate: string;
  }): InstallmentPlan => {
    const todayStr = new Date().toISOString().split('T')[0];
    const generated = generateInstallmentSchedule(
      params.totalUsd,
      params.downPaymentUsd,
      params.installmentCount,
      params.startDate,
      todayStr
    );
    const plan: InstallmentPlan = {
      id: `plan-${Date.now()}`,
      patientId: params.patientId,
      patientName: params.patientName,
      budgetId: params.budgetId,
      budgetFolio: params.budgetFolio,
      title: params.title,
      totalUsd: Math.max(0, params.totalUsd - params.downPaymentUsd),
      cuotas: generated,
      createdAt: todayStr
    };
    setInstallmentPlans(prev => [plan, ...prev]);

    if (params.downPaymentUsd > 0) {
      recordPayment({
        patientId: params.patientId,
        patientName: params.patientName,
        budgetId: params.budgetId,
        date: todayStr,
        amount: params.downPaymentUsd,
        currencyType: 'USD',
        method: 'efectivo',
        reference: `INI-${Date.now().toString().slice(-5)}`,
        concept: `Inicial Plan de Cuotas: ${params.title}`,
        cashierName: activeDoctor?.name || clinicConfig.clinicName || '+ Ortodoncia'
      });
    }

    showToast(`Plan de ${params.installmentCount} cuotas creado para ${params.patientName}`);
    return plan;
  };

  const payInstallmentAmount = (
    planId: string,
    amountUsd: number,
    method: PaymentReceipt['method'] = 'pago_movil'
  ) => {
    const plan = installmentPlans.find(p => p.id === planId);
    if (!plan || amountUsd <= 0) return;

    const todayStr = new Date().toISOString().split('T')[0];
    const { updatedCuotas } = conciliatePaymentIntoInstallments(plan.cuotas, amountUsd);
    const finalCuotas = updatedCuotas.map(c => ({
      ...c,
      paidDate: c.status === 'pagada' ? c.paidDate || todayStr : undefined
    }));

    setInstallmentPlans(prev =>
      prev.map(p => (p.id === planId ? { ...p, cuotas: finalCuotas } : p))
    );

    recordPayment({
      patientId: plan.patientId,
      patientName: plan.patientName,
      budgetId: plan.budgetId,
      date: todayStr,
      amount: amountUsd,
      currencyType: 'USD',
      method,
      reference: `CUOTA-${Date.now().toString().slice(-5)}`,
      concept: `Abono a cuota(s) — ${plan.title}`,
      cashierName: activeDoctor?.name || clinicConfig.clinicName || '+ Ortodoncia'
    });
  };

  // Suiteexo: Tabulador Editable
  const adjustCatalogPrices = (percentDelta: number) => {
    setCatalogItems(prev => adjustCatalogPricesByPercent(prev, percentDelta));
    showToast(`Tarifario ajustado en ${percentDelta > 0 ? '+' : ''}${percentDelta}%`);
  };

  const updateCatalogItemPrice = (id: string, newPrice: number) => {
    setCatalogItems(prev =>
      prev.map(it => (it.id === id ? { ...it, basePrice: Math.max(1, newPrice) } : it))
    );
    showToast('Tarifa actualizada en el tabulador');
  };

  const addCatalogItem = (item: {
    code?: string;
    name: string;
    area: string;
    suggestedPhase?: PureCatalogSuggestedPhase;
    basePrice: number;
  }): DetailedCatalogItem => {
    const created = buildNewCatalogItem(catalogItems, item);
    setCatalogItems(prev => [created, ...prev]);
    showToast(`Procedimiento "${created.name}" agregado a ${created.area}`);
    return created;
  };

  // Suiteexo: Fichas de Ingreso
  const createIntakeTemplate = (tpl: Omit<IntakeFormTemplate, 'id'>): IntakeFormTemplate => {
    const created: IntakeFormTemplate = { ...tpl, id: `tpl-${Date.now()}` };
    setIntakeTemplates(prev => [created, ...prev]);
    showToast(`Plantilla "${created.name}" guardada`);
    return created;
  };

  const submitIntakeForm = (
    sub: Omit<IntakeSubmission, 'id' | 'submittedAt' | 'status'>
  ): IntakeSubmission => {
    const created: IntakeSubmission = {
      ...sub,
      id: `sub-${Date.now()}`,
      submittedAt: new Date().toLocaleString('es-VE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      status: 'pendiente_revision'
    };
    setIntakeSubmissions(prev => [created, ...prev]);
    showToast(`Ficha de ingreso recibida de ${created.patientName}`);
    return created;
  };

  const createIntakeShareLink = async (input: { templateId: string; patientId?: string }) => {
    if (!authToken) throw new Error('Sesión expirada. Inicie sesión nuevamente.');
    const created = await createIntakeToken(authToken, clinicId, input);
    return { token: created.token, expiresAt: created.expiresAt };
  };

  const createPatientFromIntake = (submissionId: string): Patient | null => {
    const sub = intakeSubmissions.find(s => s.id === submissionId);
    if (!sub) return null;

    const computedAge = computeAgeFromBirthDate(sub.birthDate);
    const allergiesList = parseCommaListInput(sub.allergies || '');
    const conditionsList = parseCommaListInput(sub.systemicConditions || '');

    const cleanCedula = sub.cedula.replace(/\./g, '').trim();
    const billingRif = /^[VEJP]-?/i.test(cleanCedula)
      ? `${cleanCedula.toUpperCase()}-0`
      : `V-${cleanCedula}-0`;

    const createdPatient = addPatient({
      name: sub.patientName,
      cedula: sub.cedula,
      phone: sub.phone,
      email: sub.email,
      birthDate: sub.birthDate,
      age: computedAge,
      gender: 'F',
      bloodType: 'O+',
      historyNumber: getNextNumericHistoryNumber(patients),
      billingCompanyName: sub.patientName,
      billingTaxId: billingRif,
      admissionDate: new Date().toLocaleDateString('es-VE'),
      allergies: allergiesList,
      systemicConditions: conditionsList,
      regularMedications: [],
      emergencyContact: {
        name: 'Declarado en Ficha Digital',
        phone: sub.phone,
        relationship: 'Familiar'
      },
      lastVisit: new Date().toISOString().split('T')[0]
    });

    setIntakeSubmissions(prev =>
      prev.map(s => (s.id === submissionId ? { ...s, status: 'paciente_creado' } : s))
    );
    return createdPatient;
  };

  const registerPatientFromQrIntake = (
    payload: QrPatientIntakePayload & { signatureDataUrl?: string }
  ): { patient: Patient; submission: IntakeSubmission; isExisting: boolean } => {
    const normalizedName = payload.name.trim().toUpperCase();
    const normalizedCedula = payload.cedula.trim().toUpperCase();
    const cedulaKey = normalizeCedulaKey(normalizedCedula);

    const existing =
      (payload.patientId ? patients.find(p => p.id === payload.patientId) : undefined) ||
      (cedulaKey
        ? patients.find(p => normalizeCedulaKey(p.cedula || '') === cedulaKey)
        : undefined);

    const parsedAllergies = parseCommaListInput(payload.allergies || '');
    const parsedConditions = parseCommaListInput(payload.systemicConditions || '');
    const parsedMeds = parseCommaListInput(payload.regularMedications || '');
    const computedAge = computeAgeFromBirthDate(payload.birthDate);
    const todayIso = new Date().toISOString().split('T')[0];

    let savedPatient: Patient;
    if (existing) {
      savedPatient = {
        ...existing,
        name: normalizedName || existing.name,
        cedula: normalizedCedula || existing.cedula,
        phone: payload.phone.trim() || existing.phone,
        email: payload.email.trim() || existing.email,
        birthDate: payload.birthDate || existing.birthDate,
        age: payload.birthDate ? computedAge : existing.age,
        gender: payload.gender || existing.gender,
        profession: payload.profession?.trim() || existing.profession,
        allergies: parsedAllergies.length > 0 ? parsedAllergies : existing.allergies,
        systemicConditions:
          parsedConditions.length > 0 ? parsedConditions : existing.systemicConditions,
        regularMedications:
          parsedMeds.length > 0 ? parsedMeds : existing.regularMedications || [],
        emergencyContact:
          payload.emergencyContact &&
          (payload.emergencyContact.name || payload.emergencyContact.phone)
            ? {
                name:
                  payload.emergencyContact.name.trim() ||
                  existing.emergencyContact?.name ||
                  '',
                phone:
                  payload.emergencyContact.phone.trim() ||
                  existing.emergencyContact?.phone ||
                  '',
                relationship:
                  payload.emergencyContact.relationship.trim() ||
                  existing.emergencyContact?.relationship ||
                  'Familiar'
              }
            : existing.emergencyContact,
        lastVisit: todayIso
      };
      setPatientsRaw(prev => prev.map(p => (p.id === existing.id ? savedPatient : p)));
      setSelectedPatientId(savedPatient.id);
    } else {
      const cleanCedula = normalizedCedula.replace(/\./g, '').trim();
      const billingRif = /^[VEJPG]-?/i.test(cleanCedula)
        ? `${cleanCedula}-0`
        : `V-${cleanCedula}-0`;
      const nextNum = getNextNumericHistoryNumber(patients);
      const newId = `pat-${Date.now()}`;

      savedPatient = {
        id: newId,
        historyNumber: nextNum,
        migrationHistory: nextNum,
        name: normalizedName,
        cedula: normalizedCedula,
        phone: payload.phone.trim(),
        email: payload.email.trim(),
        birthDate: payload.birthDate || undefined,
        age: computedAge,
        gender: payload.gender || 'F',
        bloodType: 'O+',
        profession: payload.profession?.trim() || 'Particular',
        nationality: 'V - VENEZUELA',
        billingCompanyName: normalizedName,
        billingTaxId: billingRif,
        billingAddress: clinicConfig.address || 'Caracas, Venezuela',
        admissionDate: new Date().toLocaleDateString('es-VE'),
        lastVisit: todayIso,
        balance: 0,
        totalBilled: 0,
        allergies: parsedAllergies,
        systemicConditions: parsedConditions,
        regularMedications: parsedMeds,
        emergencyContact: {
          name: payload.emergencyContact?.name?.trim() || 'Contacto Registrado',
          phone: payload.emergencyContact?.phone?.trim() || payload.phone.trim(),
          relationship: payload.emergencyContact?.relationship?.trim() || 'Familiar'
        }
      };

      setPatientsRaw(prev => [savedPatient, ...prev]);
      setSelectedPatientId(savedPatient.id);
    }

    const submission: IntakeSubmission = {
      id: `sub-${Date.now()}`,
      templateId: payload.templateId || 'tpl-anamnesis-general',
      templateName: payload.templateName || 'Historia Clínica Digital QR',
      patientName: savedPatient.name,
      cedula: savedPatient.cedula,
      phone: savedPatient.phone,
      email: savedPatient.email,
      birthDate: savedPatient.birthDate,
      allergies: payload.allergies?.trim() || 'Ninguna',
      systemicConditions: payload.systemicConditions?.trim() || 'Ninguna',
      answers: payload.answers || {},
      signatureDataUrl: payload.signatureDataUrl,
      submittedAt: new Date().toLocaleString('es-VE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      status: 'paciente_creado'
    };

    setIntakeSubmissions(prev => [submission, ...prev]);
    showToast(
      existing
        ? `Historia Clínica de ${savedPatient.name} actualizada`
        : `Paciente ${savedPatient.name} registrado (#${savedPatient.historyNumber})`
    );

    return {
      patient: savedPatient,
      submission,
      isExisting: Boolean(existing)
    };
  };

  // Suiteexo: Bloqueos de Agenda
  const addBlockedSlot = (slot: Omit<BlockedSlot, 'id'>) => {
    const created: BlockedSlot = { ...slot, id: `blk-${Date.now()}` };
    setBlockedSlots(prev => [created, ...prev]);
    showToast(`Horario bloqueado el ${slot.date} (${slot.startTime}-${slot.endTime})`);
  };

  const removeBlockedSlot = (id: string) => {
    setBlockedSlots(prev => prev.filter(b => b.id !== id));
    showToast('Bloqueo horario eliminado');
  };

  // Suiteexo: Liquidaciones de Profesionales
  const generateLiquidation = (params: {
    doctorId: string;
    periodStart: string;
    periodEnd: string;
    collectedUsd: number;
    proceduresCount: number;
  }): DoctorLiquidation | null => {
    const doc = doctors.find(d => d.id === params.doctorId) || doctors[0];
    if (!doc) {
      showToast('Registre al menos un doctor para generar una liquidación');
      return null;
    }
    const { payoutUsd, clinicShareUsd } = calculateDoctorLiquidation(
      params.collectedUsd,
      doc.commissionPercentage
    );
    const created: DoctorLiquidation = {
      id: `liq-${Date.now()}`,
      doctorId: doc.id,
      doctorName: doc.name,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      collectedUsd: params.collectedUsd,
      commissionPercent: doc.commissionPercentage,
      payoutUsd,
      clinicShareUsd,
      proceduresCount: params.proceduresCount,
      createdAt: new Date().toISOString().split('T')[0],
      status: 'liquidado'
    };
    setLiquidations(prev => [created, ...prev]);
    showToast(`Liquidación generada para ${doc.name}: $${payoutUsd.toFixed(2)}`);
    return created;
  };

  // Suiteexo: Configuración Clínica & Roles
  const updateClinicConfig = (cfg: ClinicConfig) => {
    setClinicConfig(cfg);
    showToast('Configuración de clínica guardada correctamente');
  };

  const updateRolePermission = (role: Role, permKey: string, allowed: boolean) => {
    setRolePermissions(prev => ({
      ...prev,
      [role]: {
        ...(prev[role] || {}),
        [permKey]: allowed
      }
    }));
    showToast('Permiso de rol actualizado');
  };

  // Auth API helpers (token strictly in React state)
  const refreshAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (!res.ok) throw new Error('status error');
      const data = await res.json();
      setAuthStatus({
        loading: false,
        initialized: Boolean(data.initialized),
        envPasscodeConfigured: Boolean(data.envPasscodeConfigured)
      });
    } catch {
      setAuthStatus({ loading: false, initialized: true, envPasscodeConfigured: false });
    }
  };

  useEffect(() => {
    refreshAuthStatus();
  }, []);

  const applyAuthenticatedSession = (token: string, user: AppUserPublic) => {
    setAuthToken(token);
    setCurrentUser(user);
    setAuthStatus((prev) => ({ ...prev, loading: false, initialized: true }));
    setCurrentRole(mapUserAccountRoleToAppRole(user.role));
    setCurrentTab('inicio');
    if (user.role === 'doctor') {
      const matchedDoc =
        doctors.find((d) => d.id === user.doctorId) ||
        doctors.find((d) => d.name.toLowerCase() === (user.doctorName || user.fullName).toLowerCase());
      if (matchedDoc) {
        setActiveDoctor(matchedDoc);
      }
    }
  };

  const fetchManagedUsers = async (tokenOverride?: string): Promise<AppUserPublic[]> => {
    const activeToken = tokenOverride || authToken;
    if (!activeToken) return [];
    const res = await fetch('/api/users', {
      headers: { Authorization: `Bearer ${activeToken}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo cargar la lista de usuarios.');
    }
    const list = Array.isArray(data.users) ? (data.users as AppUserPublic[]) : [];
    setManagedUsers(list);
    return list;
  };

  useEffect(() => {
    if (authToken && currentUser?.role === 'administradora') {
      fetchManagedUsers(authToken).catch(() => {});
    } else if (!authToken) {
      setManagedUsers([]);
    }
  }, [authToken, currentUser?.role]);

  const bootstrapAdminAccount = async (input: {
    fullName: string;
    username: string;
    password: string;
  }): Promise<AppUserPublic> => {
    const res = await fetch('/api/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo crear la cuenta administradora inicial.');
    }
    applyAuthenticatedSession(data.token, data.user);
    showToast(`Bienvenida, ${data.user.fullName}`);
    return data.user;
  };

  const loginWithCredentials = async (username: string, password: string): Promise<AppUserPublic> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Usuario o clave incorrectos.');
    }
    applyAuthenticatedSession(data.token, data.user);
    showToast(`Sesión iniciada: ${data.user.fullName}`);
    return data.user;
  };

  /**
   * Cambio de clave del propio usuario.
   *
   * El servidor devuelve un token nuevo porque el anterior queda invalidado por
   * el cambio; se aplica para que la sesión actual no se cierre.
   */
  const changeOwnPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
    if (!authToken) throw new Error('Sesión expirada. Inicie sesión nuevamente.');
    const res = await fetch('/api/auth/password', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo cambiar la clave.');
    }
    applyAuthenticatedSession(data.token, data.user);
  };

  const logoutSession = async () => {
    const tokenToRevoke = authToken;
    setAuthToken(null);
    setCurrentUser(null);
    setManagedUsers([]);
    setCurrentTab('inicio');
    if (tokenToRevoke) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToRevoke}` }
      }).catch(() => {});
    }
    await refreshAuthStatus();
  };

  const createManagedUser = async (input: {
    username: string;
    fullName: string;
    password: string;
    role: UserAccountRole;
    doctorId?: string;
    doctorName?: string;
    active?: boolean;
  }): Promise<AppUserPublic> => {
    if (!authToken) throw new Error('Sesión expirada.');
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify(input)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo crear el usuario.');
    }
    const created = data.user as AppUserPublic;
    setManagedUsers((prev) => [...prev, created]);
    showToast(`Usuario "${created.username}" creado correctamente`);
    return created;
  };

  const updateManagedUser = async (
    id: string,
    patch: {
      username?: string;
      fullName?: string;
      password?: string;
      role?: UserAccountRole;
      doctorId?: string;
      doctorName?: string;
      active?: boolean;
    }
  ): Promise<AppUserPublic> => {
    if (!authToken) throw new Error('Sesión expirada.');
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify(patch)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo actualizar el usuario.');
    }
    const updated = data.user as AppUserPublic;
    setManagedUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    if (currentUser?.id === updated.id) {
      setCurrentUser(updated);
      setCurrentRole(mapUserAccountRoleToAppRole(updated.role));
    }
    showToast(`Usuario "${updated.username}" actualizado`);
    return updated;
  };

  const deleteManagedUser = async (id: string): Promise<void> => {
    if (!authToken) throw new Error('Sesión expirada.');
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo eliminar el usuario.');
    }
    setManagedUsers((prev) => prev.filter((u) => u.id !== id));
    showToast('Usuario eliminado del sistema');
  };

  const syncEnabled = serverSyncStatus === 'ready';
  const remoteCollections = serverSnapshot?.collections || {};
  const remoteSingletons = (serverSnapshot?.singletons || {}) as Record<string, unknown>;

  type CollectionBinding = {
    collection: string;
    value: unknown[];
    setValue: (next: any[]) => void;
  };

  const collectionBindings: CollectionBinding[] = [
    { collection: 'patients', value: patientsRaw, setValue: setPatientsRaw },
    { collection: 'appointments', value: appointments, setValue: setAppointments },
    { collection: 'budgets', value: budgets, setValue: setBudgets },
    { collection: 'payments', value: payments, setValue: setPayments },
    { collection: 'evolutions', value: evolutions, setValue: setEvolutions },
    { collection: 'prescriptions', value: prescriptions, setValue: setPrescriptions },
    { collection: 'consents', value: consents, setValue: setConsents },
    { collection: 'customConsentTemplates', value: customConsentTemplates, setValue: setCustomConsentTemplates },
    { collection: 'waReminders', value: waReminders, setValue: setWaReminders },
    { collection: 'odontogramControls', value: odontogramControls, setValue: setOdontogramControls },
    { collection: 'secuenciaTratamientos', value: secuenciaTratamientos, setValue: setSecuenciaTratamientos },
    { collection: 'clinicalImages', value: clinicalImages, setValue: setClinicalImages },
    { collection: 'doctors', value: doctors, setValue: setDoctors },
    { collection: 'seniatInvoices', value: seniatInvoices, setValue: setSeniatInvoices },
    { collection: 'expenses', value: expenses, setValue: setExpenses },
    { collection: 'equipment', value: equipment, setValue: setEquipment },
    { collection: 'descartables', value: descartables, setValue: setDescartables },
    { collection: 'procedureTemplates', value: procedureTemplates, setValue: setProcedureTemplates },
    { collection: 'installmentPlans', value: installmentPlans, setValue: setInstallmentPlans },
    { collection: 'catalogItems', value: catalogItems, setValue: setCatalogItems },
    { collection: 'vademecumItems', value: vademecumItems, setValue: setVademecumItems },
    { collection: 'rateHistory', value: rateHistory, setValue: setRateHistory },
    { collection: 'intakeTemplates', value: intakeTemplates, setValue: setIntakeTemplates },
    { collection: 'intakeSubmissions', value: intakeSubmissions, setValue: setIntakeSubmissions },
    { collection: 'blockedSlots', value: blockedSlots, setValue: setBlockedSlots },
    { collection: 'liquidations', value: liquidations, setValue: setLiquidations },
    { collection: 'cashClosings', value: cashClosings, setValue: setCashClosings },
    { collection: 'charges', value: charges, setValue: setCharges }
  ];

  const singletonBindings: Array<{
    key: string;
    value: unknown;
    setValue: (next: unknown) => void;
  }> = [
    {
      key: 'clinicConfig',
      value: clinicConfig,
      setValue: (next) => setClinicConfig({ ...DEFAULT_CLINIC_CONFIG, ...(next as ClinicConfig) })
    },
    {
      key: 'rolePermissions',
      value: rolePermissions,
      setValue: (next) => setRolePermissions(next as RolePermissionMatrix)
    },
    {
      key: 'odontograms',
      value: odontograms,
      setValue: (next) => setOdontograms(next as Record<string, Record<number, ToothCondition>>)
    },
    {
      key: 'rates',
      value: rates,
      setValue: (next) => setRatesState(next as MultiCurrencyRates)
    }
  ];

  return (
    <DentalContext.Provider value={{
      currentUser,
      authStatus,
      managedUsers,
      refreshAuthStatus,
      bootstrapAdminAccount,
      loginWithCredentials,
      changeOwnPassword,
      logoutSession,
      fetchManagedUsers,
      createManagedUser,
      updateManagedUser,
      deleteManagedUser,
      currentRole,
      setCurrentRole,
      currentTab,
      setCurrentTab,
      isDarkMode,
      toggleDarkMode,
      isPatientKioskLocked,
      setIsPatientKioskLocked,
      selectedPatientId,
      setSelectedPatientId,
      selectedPatient,
      patients,
      appointments,
      budgets,
      payments,
      evolutions,
      prescriptions,
      consents,
      waReminders,
      odontograms,
      odontogramControls,
      addOdontogramControl,
      secuenciaTratamientos,
      addSecuenciaTratamiento,
      updateSecuenciaTratamiento,
      deleteSecuenciaTratamiento,
      clinicalImages,
      addClinicalImage,
      deleteClinicalImage,
      syncAppointmentWithGoogleCalendar,
      addVoiceBudgetItem,
      updateAppointmentStatus,
      markAppointmentsWaSent,
      addAppointment,
      addPatient,
      updatePatient,
      deactivatePatient,
      reactivatePatient,
      clearAllPatients,
      cleanInvalidPatients,
      inspectLegacyLocalStorage,
      importLegacyLocalData,
      fetchAuditLog: fetchAuditLogFromServer,
      serverSyncStatus,
      serverSyncError,
      setToothSurface,
      setToothWholeStatus,
      setMultipleTeethWholeStatus,
      setToothStatusSequence,
      finalizeOdontogramTooth,
      clearTooth,
      getToothCondition,
      exchangeRate,
      setExchangeRate,
      rates,
      updateRates,
      syncExchangeRatesNow,
      isSyncingRates,
      rateHistory,
      addBudget,
      updateBudget,
      updateBudgetStatus,
      updateBudgetItem,
      deleteBudget,
      addOdontogramItemToActiveBudget,
      recordPayment,
      cashClosings,
      registerCashClosing,
      addEvolutionEntry,
      addPrescription,
      vademecumItems,
      addVademecumMedication,
      deleteVademecumMedication,
      saveConsent,
      updateConsent,
      deleteConsent,
      customConsentTemplates,
      saveCustomConsentTemplate,
      deleteCustomConsentTemplate,
      sendWhatsAppMessage,
      scheduleWhatsAppReminder,
      generateDirectWhatsAppUrl,
      autoRemindersEnabled,
      setAutoRemindersEnabled,
      toastMessage,
      showToast,
      doctors,
      activeDoctor,
      setActiveDoctor,
      addDoctor,
      updateDoctor,
      deleteDoctor,
      seniatInvoices,
      emitFacturaSeniat,
      expenses,
      addExpense,
      updateExpense,
      deleteExpense,
      equipment,
      addEquipment,
      updateEquipment,
      deleteEquipment,
      descartables,
      saveDescartable,
      deleteDescartable,
      procedureTemplates,
      saveProcedureTemplate,
      deleteProcedureTemplate,
      importPatientsFromSoftware,
      pendingCheckoutItems,
      addPendingCheckoutItem,
      removePendingCheckoutItem,
      birthdayPatients,
      sendBirthdayGreetingWA,
      applySaldoAFavor,
      installmentPlans,
      createInstallmentPlan,
      payInstallmentAmount,
      catalogItems,
      adjustCatalogPrices,
      updateCatalogItemPrice,
      addCatalogItem,
      intakeTemplates,
      intakeSubmissions,
      createIntakeTemplate,
      submitIntakeForm,
      createIntakeShareLink,
      createPatientFromIntake,
      registerPatientFromQrIntake,
      blockedSlots,
      addBlockedSlot,
      removeBlockedSlot,
      liquidations,
      generateLiquidation,
      clinicConfig,
      updateClinicConfig,
      rolePermissions,
      updateRolePermission
    }}>
      {authToken && syncEnabled &&
        collectionBindings.map((binding) => (
          <CollectionSyncItem
            key={binding.collection}
            collection={binding.collection}
            value={binding.value as Record<string, unknown>[]}
            setValue={binding.setValue as (next: Record<string, unknown>[]) => void}
            remote={remoteCollections[binding.collection] as Record<string, unknown>[] | undefined}
            token={authToken}
            clinicId={clinicId}
            enabled={syncEnabled}
            hydrateVersion={hydrateVersion}
            onError={showToast}
            onStatus={() => undefined}
          />
        ))}
      {authToken && syncEnabled &&
        singletonBindings.map((binding) => (
          <SingletonSyncItem
            key={binding.key}
            keyName={binding.key}
            value={binding.value}
            setValue={binding.setValue}
            remote={remoteSingletons[binding.key]}
            token={authToken}
            clinicId={clinicId}
            enabled={syncEnabled}
            hydrateVersion={hydrateVersion}
            onError={showToast}
          />
        ))}
      {children}
    </DentalContext.Provider>
  );
};

export const useDental = () => {
  const context = useContext(DentalContext);
  if (!context) {
    throw new Error('useDental must be used within a DentalProvider');
  }
  return context;
};
