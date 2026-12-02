import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useDental } from '../context/DentalContext';
import { Role, SoftwareImportPatient } from '../types/dental';
import { formatWhatsAppTemplate, paginateList } from '../utils/dentalCalc';
import {
  parsePatientsFromRows,
  parsePatientsFromCoordinatePdfPages,
  partitionValidCleanPatients,
  sanitizePatientNumericId,
  PdfTextItemLike
} from '../utils/patientImportParser';
import {
  Settings,
  ShieldCheck,
  MessageSquare,
  Download,
  Upload,
  Save,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  Trash2,
  Users,
  Filter,
  Database,
  ChevronLeft,
  ChevronRight,
  Palette,
  RotateCcw,
  History,
  Search
} from 'lucide-react';
import {
  PROGRAM_COLOR_PRESETS,
  normalizeHexColor,
  ensureAccessibleAccentHex,
  getContrastRatio
} from '../utils/themePalette';
import type { AuditLogEntry } from '../data/api/audit';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PERM_LABELS: Array<{ key: string; label: string }> = [
  { key: 'ver_tablero', label: 'Ver Tablero de Inicio' },
  { key: 'gestionar_agendas', label: 'Gestionar Citas & Bloqueos' },
  { key: 'editar_historia', label: 'Editar Historia Clínica' },
  { key: 'odontograma_3d', label: 'Odontodiagrama / Plan' },
  { key: 'crear_presupuestos', label: 'Crear / Editar Presupuestos' },
  { key: 'cobrar_caja_seniat', label: 'Caja, Multi-Pagos & SENIAT' },
  { key: 'gestionar_cuotas', label: 'Gestión de Cuotas' },
  { key: 'editar_tabulador', label: 'Tabulador & Ajuste Masivo' },
  { key: 'ver_liquidaciones', label: 'Liquidaciones de Doctores' },
  { key: 'configurar_clinica', label: 'Configuración & Roles' }
];

const ROLES_LIST: Array<{ id: Role; label: string }> = [
  { id: 'admin', label: 'Administradora' },
  { id: 'doctor', label: 'Doctor(a) / Odontólogo' },
  { id: 'recepcion', label: 'Secretaria / Recepción' },
  { id: 'paciente', label: 'Paciente' }
];

export const ConfiguracionView: React.FC = () => {
  const {
    clinicConfig,
    updateClinicConfig,
    rolePermissions,
    updateRolePermission,
    activeDoctor,
    patients,
    appointments,
    budgets,
    payments,
    importPatientsFromSoftware,
    clearAllPatients,
    cleanInvalidPatients,
    inspectLegacyLocalStorage,
    importLegacyLocalData,
    fetchAuditLog,
    serverSyncStatus,
    showToast
  } = useDental();

  const [activeConfigTab, setActiveConfigTab] = useState<'clinica' | 'roles' | 'importar' | 'respaldos' | 'auditoria'>('clinica');
  const [importPage, setImportPage] = useState<number>(1);
  const [formCfg, setFormCfg] = useState(clinicConfig);
  const [customHexInput, setCustomHexInput] = useState<string>(
    normalizeHexColor(clinicConfig.customThemeColor, '#B3396C')
  );
  const [importSource, setImportSource] = useState<SoftwareImportPatient['sourceSoftware']>('Excel/CSV');
  const [importedPreview, setImportedPreview] = useState<SoftwareImportPatient[]>([]);
  const [rejectedImportCount, setRejectedImportCount] = useState<number>(0);
  const [importedFileName, setImportedFileName] = useState<string>('');
  const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
  const [confirmClearPatients, setConfirmClearPatients] = useState<boolean>(false);
  const [legacyPeek, setLegacyPeek] = useState<{ total: number; collections: Array<{ collection: string; found: number }> } | null>(null);
  const [legacyBusy, setLegacyBusy] = useState<boolean>(false);
  const [legacyReport, setLegacyReport] = useState<string | null>(null);

  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [auditTotal, setAuditTotal] = useState<number>(0);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditPage, setAuditPage] = useState<number>(0);
  const [auditFilters, setAuditFilters] = useState<{ from: string; to: string; entity: string; action: string }>({
    from: '',
    to: '',
    entity: '',
    action: ''
  });
  const AUDIT_PAGE_SIZE = 50;

  const loadAudit = React.useCallback(
    async (page: number, filters: { from: string; to: string; entity: string; action: string }) => {
      setAuditLoading(true);
      setAuditError(null);
      try {
        const result = await fetchAuditLog({
          from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : undefined,
          to: filters.to ? new Date(`${filters.to}T23:59:59`).toISOString() : undefined,
          entity: filters.entity || undefined,
          action: filters.action || undefined,
          limit: AUDIT_PAGE_SIZE,
          offset: page * AUDIT_PAGE_SIZE
        });
        setAuditEntries(result.entries);
        setAuditTotal(result.total);
      } catch (error) {
        setAuditError(error instanceof Error ? error.message : 'No se pudo cargar el historial.');
        setAuditEntries([]);
        setAuditTotal(0);
      } finally {
        setAuditLoading(false);
      }
    },
    [fetchAuditLog]
  );

  useEffect(() => {
    if (activeConfigTab !== 'auditoria') return;
    void loadAudit(auditPage, auditFilters);
    // Se recarga al entrar en la pestaña o al cambiar de página/filtros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConfigTab, auditPage, auditFilters, loadAudit]);

  useEffect(() => {
    setFormCfg(clinicConfig);
    setCustomHexInput(normalizeHexColor(clinicConfig.customThemeColor, '#B3396C'));
  }, [clinicConfig]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail === 'clinica' || detail === 'roles' || detail === 'importar' || detail === 'respaldos' || detail === 'auditoria') {
        setActiveConfigTab(detail);
      }
    };
    window.addEventListener('corona:open-config-subtab', handler);
    return () => window.removeEventListener('corona:open-config-subtab', handler);
  }, []);

  const paginatedImport = paginateList(importedPreview, importPage, 20);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateClinicConfig(formCfg);
  };

  const handleSelectThemePreset = (presetId: string, primaryHex: string, presetName: string) => {
    const normalized = normalizeHexColor(primaryHex, '#B3396C');
    setCustomHexInput(normalized);
    setFormCfg(prev => ({
      ...prev,
      themePresetId: presetId,
      customThemeColor: normalized
    }));
    updateClinicConfig({
      ...clinicConfig,
      themePresetId: presetId,
      customThemeColor: normalized
    });
    showToast(`Color del programa actualizado: ${presetName}`);
  };

  const handleApplyCustomColor = (hexCandidate?: string) => {
    const normalized = normalizeHexColor(hexCandidate ?? customHexInput, '#B3396C');
    setCustomHexInput(normalized);
    setFormCfg(prev => ({
      ...prev,
      themePresetId: 'custom',
      customThemeColor: normalized
    }));
    updateClinicConfig({
      ...clinicConfig,
      themePresetId: 'custom',
      customThemeColor: normalized
    });
    showToast(`Color personalizado ${normalized} aplicado al programa`);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      if (typeof ev.target?.result === 'string') {
        setFormCfg(prev => ({ ...prev, logoUrl: ev.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const liveWaPreview = formatWhatsAppTemplate(formCfg.waTemplateReminder, {
    paciente: 'Carlos Pérez',
    clinica: formCfg.clinicName,
    fecha: '15/11/2026',
    hora: '10:00 AM',
    doctor: activeDoctor?.name || 'Dra. Sofía Ramírez',
    box: ''
  });

  const downloadBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      clinicConfig: formCfg,
      patients,
      appointments,
      budgets,
      payments
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-mas-ortodoncia-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo completo JSON descargado');
  };

  const handleLegacyPeek = () => {
    const peek = inspectLegacyLocalStorage();
    setLegacyPeek(peek);
    setLegacyReport(null);
    showToast(
      peek.total > 0
        ? `Se encontraron ${peek.total} registros heredados en este navegador`
        : 'No hay datos heredados en este navegador'
    );
  };

  const handleLegacyImport = async (dryRun: boolean) => {
    if (legacyBusy) return;
    setLegacyBusy(true);
    setLegacyReport(null);
    try {
      const report = await importLegacyLocalData({ dryRun });
      if (dryRun) {
        const summary = report.collections
          .filter((entry) => entry.found > 0)
          .map((entry) => `${entry.collection}: ${entry.found}`)
          .join(' · ');
        setLegacyReport(
          `Simulación: ${report.totalImported === 0 ? 'nada se envió aún. ' : ''}${
            summary || 'No hay registros heredados para importar.'
          }`
        );
        showToast('Simulación completada: revisa el detalle antes de importar');
      } else {
        setLegacyReport(
          `Importados ${report.totalImported} registros en ${report.collections.filter((entry) => entry.imported > 0).length} colecciones. El navegador quedó limpio.`
        );
        setLegacyPeek(null);
        showToast(`Importación a PostgreSQL completada (${report.totalImported} registros)`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo completar la importación.';
      setLegacyReport(`Error: ${message}`);
      showToast(`Error de importación: ${message}`);
    } finally {
      setLegacyBusy(false);
    }
  };

  const downloadPatientsCsv = () => {
    const header = 'Nombre,Cedula,Telefono,Email,SaldoUSD,UltimaVisita\n';
    const rows = patients
      .map(p => `"${p.name}","${p.cedula}","${p.phone}","${p.email}",${p.balance},"${p.lastVisit || ''}"`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacientes-mas-ortodoncia-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Listado de pacientes CSV exportado');
  };

  const downloadExcelTemplate = () => {
    const sampleRows = [
      {
        ID: 1,
        CEDULA: '10337151',
        APELLIDO: 'COLTELLACCI',
        NOMBRE: 'ROMANO',
        'FECHA INGRESO': '.31/08/2021',
        'ULT. CITA': '.00/01/000',
        DOCTOR: 'Admin .',
        MOTIVO: 'CONTROL',
        TELEFONO: '4242268422',
        EMAIL: 'ROMANOCOLT@GMAIL.COM'
      },
      {
        ID: 2,
        CEDULA: '3876638',
        APELLIDO: 'SANCHEZ',
        NOMBRE: 'NELSON',
        'FECHA INGRESO': '.02/09/2021',
        'ULT. CITA': '.20/06/2022',
        DOCTOR: 'ANTONIO MORERA',
        MOTIVO: 'CONTROL',
        TELEFONO: '4265162620',
        EMAIL: 'NELSONSANFER@HOTMAIL.COM'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pacientes');
    XLSX.writeFile(wb, 'plantilla-importar-pacientes-10col.xlsx');
    showToast('Plantilla Excel de 10 columnas (.xlsx) descargada');
  };

  const handlePatientFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsingFile(true);
    setImportedFileName(file.name);

    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        const pagesItems: PdfTextItemLike[][] = [];
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const content = await page.getTextContent();
          pagesItems.push(content.items as PdfTextItemLike[]);
        }
        const sourceTag = importSource === 'Excel/CSV' ? 'PDF' : importSource;
        const parsed = parsePatientsFromCoordinatePdfPages(pagesItems, sourceTag);
        const { valid, rejected } = partitionValidCleanPatients(parsed);
        const normalizedValid = valid.map((row, idx) => ({
          ...row,
          historyNumber: sanitizePatientNumericId(row.historyNumber, idx + 1)
        }));
        setImportedPreview(normalizedValid);
        setImportPage(1);
        setRejectedImportCount(rejected.length);
        if (normalizedValid.length === 0) {
          showToast('No se detectaron pacientes válidos (con Nombre, Apellido, Cédula, Correo y sin "X") en el PDF.');
        } else {
          showToast(`${normalizedValid.length} pacientes válidos detectados (${rejected.length} descartados)`);
        }
      } else {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          setImportedPreview([]);
          setRejectedImportCount(0);
          showToast('El archivo Excel está vacío.');
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });
        const sourceTag = importSource === 'PDF' ? 'Excel/CSV' : importSource;
        const parsed = parsePatientsFromRows(rows, sourceTag);
        const { valid, rejected } = partitionValidCleanPatients(parsed);
        const normalizedValid = valid.map((row, idx) => ({
          ...row,
          historyNumber: sanitizePatientNumericId(row.historyNumber, idx + 1)
        }));
        setImportedPreview(normalizedValid);
        setImportPage(1);
        setRejectedImportCount(rejected.length);
        if (normalizedValid.length === 0) {
          showToast('No se encontraron pacientes válidos (Nombre, Apellido, Cédula y Correo correctos, sin "X").');
        } else {
          showToast(`${normalizedValid.length} pacientes válidos listos (${rejected.length} descartados)`);
        }
      }
    } catch {
      setImportedPreview([]);
      setRejectedImportCount(0);
      showToast('Error al leer el archivo. Asegúrate de usar un .xlsx, .xls, .csv o .pdf válido.');
    } finally {
      setIsParsingFile(false);
      e.target.value = '';
    }
  };

  const handleConfirmPatientImport = () => {
    if (importedPreview.length === 0) return;
    importPatientsFromSoftware(importedPreview);
    setImportedPreview([]);
    setRejectedImportCount(0);
    setImportedFileName('');
  };

  return (
    <div className="space-y-5">
      {/* Header + 4 Clean Sub-Pages Switcher */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-sky-600" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Configuración de Clínica, WhatsApp & Roles
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Datos fiscales SENIAT, plantilla dinámica de recordatorios, matriz de permisos, importación y respaldos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {(
            [
              { id: 'clinica', label: 'Clínica & WhatsApp', icon: Settings },
              { id: 'roles', label: 'Roles y Permisos', icon: ShieldCheck },
              { id: 'auditoria', label: 'Auditoría', icon: History },
              { id: 'importar', label: 'Importar Pacientes (Excel / PDF)', icon: Users },
              { id: 'respaldos', label: `Depuración & Respaldos (${patients.length})`, icon: Database }
            ] as const
          ).map(tab => {
            const Icon = tab.icon;
            const active = activeConfigTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveConfigTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  active
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-PÁGINA 1: IDENTIDAD DE LA CLÍNICA & WHATSAPP */}
      {activeConfigTab === 'clinica' && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 max-w-4xl"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Identidad de la Clínica</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nombre Comercial
              <input
                type="text"
                value={formCfg.clinicName}
                onChange={e => setFormCfg(prev => ({ ...prev, clinicName: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              RIF Fiscal
              <input
                type="text"
                value={formCfg.rif}
                onChange={e => setFormCfg(prev => ({ ...prev, rif: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Teléfono Principal
              <input
                type="text"
                value={formCfg.phone}
                onChange={e => setFormCfg(prev => ({ ...prev, phone: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Código País WA / IGTF (%)
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={formCfg.waCountryCode}
                  onChange={e => setFormCfg(prev => ({ ...prev, waCountryCode: e.target.value }))}
                  className="w-1/2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
                <input
                  type="number"
                  value={formCfg.igftRate}
                  onChange={e => setFormCfg(prev => ({ ...prev, igftRate: Number(e.target.value) }))}
                  className="w-1/2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
            </label>
          </div>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Dirección Fiscal / Sede
            <input
              type="text"
              value={formCfg.address}
              onChange={e => setFormCfg(prev => ({ ...prev, address: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            URL Pública Compartida para Códigos QR (opcional)
            <input
              type="url"
              value={formCfg.publicQrBaseUrl || ''}
              onChange={e => setFormCfg(prev => ({ ...prev, publicQrBaseUrl: e.target.value }))}
              placeholder="Ej. https://ais-pre-...run.app o https://clinica.tudominio.com"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
            />
            <span className="mt-1 block text-[11px] font-normal text-slate-400">
              Si queda vacío, usa automáticamente el dominio activo actual (sin errores 404). Para escanear desde celulares externos, publica primero la app con Compartir (Share App) o pega aquí tu dominio público ya publicado.
            </span>
          </label>

          <div className="flex items-center gap-3">
            {formCfg.logoUrl && (
              <img src={formCfg.logoUrl} alt="Logo Clínica" className="h-10 w-10 object-contain rounded border" />
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-sky-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5 text-sky-600" /> Subir Logo de Clínica
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>

          {/* PERSONALIZACIÓN DEL COLOR DEL PROGRAMA A GUSTO DEL OPERADOR */}
          <div
            data-testid="program-color-settings"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Color del Programa (Personalizable por el Operador)</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Elige una paleta pastel predefinida o selecciona cualquier color personalizado. Se aplica al instante en todo el sistema (preservando el azul/rojo clínico del odontograma).
                </p>
              </div>
              <button
                type="button"
                data-testid="reset-default-theme-btn"
                onClick={() => handleSelectThemePreset('rosa_pastel', '#B3396C', 'Rosa Cuarzo Pastel')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800 transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restablecer Pastel</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PROGRAM_COLOR_PRESETS.map(preset => {
                const isSelected = (formCfg.themePresetId || 'rosa_pastel') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`theme-preset-${preset.id}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectThemePreset(preset.id, preset.primaryHex, preset.name)}
                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2.5 ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 ring-2 ring-sky-500/30 shadow-2xs'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-sky-300'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-full shrink-0 border border-white/80 shadow-xs"
                      style={{
                        background: `linear-gradient(135deg, ${preset.primaryHex} 50%, ${preset.secondaryHex} 50%)`
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-bold text-slate-900 dark:text-white truncate">
                        {preset.name}
                      </span>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {preset.subtitle}
                      </span>
                    </span>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Selector libre de color personalizado + Vista previa */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <span>Color Libre:</span>
                  <input
                    type="color"
                    aria-label="Selector de color personalizado del programa"
                    data-testid="program-color-picker"
                    value={normalizeHexColor(customHexInput, '#B3396C')}
                    onChange={e => handleApplyCustomColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 bg-white cursor-pointer p-0.5"
                  />
                </label>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="Código hexadecimal de color del programa"
                    data-testid="program-color-hex-input"
                    value={customHexInput}
                    onChange={e => setCustomHexInput(e.target.value)}
                    placeholder="#B3396C"
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono uppercase"
                  />
                  <button
                    type="button"
                    data-testid="apply-custom-color-btn"
                    onClick={() => handleApplyCustomColor(customHexInput)}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition"
                  >
                    Aplicar Color
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5 text-[11px]">
                {(() => {
                  const safeAccent = ensureAccessibleAccentHex(customHexInput);
                  const ratio = getContrastRatio(safeAccent, '#FFFFFF');
                  return (
                    <>
                      <span
                        className="px-3 py-1.5 rounded-lg text-white font-bold shadow-2xs"
                        style={{
                          background: 'linear-gradient(90deg, var(--app-gradient-from), var(--app-gradient-to))'
                        }}
                      >
                        Botón Activo
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-800 border border-sky-200 font-semibold">
                        Contraste AA {ratio.toFixed(1)}:1
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5 text-emerald-600">
                <MessageSquare className="w-3.5 h-3.5" /> Plantilla WhatsApp ({`{paciente}`}, {`{fecha}`}, {`{hora}`}, {`{doctor}`}, {`{clinica}`})
              </span>
              <textarea
                rows={3}
                value={formCfg.waTemplateReminder}
                onChange={e => setFormCfg(prev => ({ ...prev, waTemplateReminder: e.target.value }))}
                className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </label>
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
              <strong className="block text-[10px] uppercase tracking-wider mb-1">Vista previa en vivo:</strong>
              {liveWaPreview}
            </div>
          </div>

          <button
            type="submit"
            className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold"
          >
            <Save className="w-3.5 h-3.5" /> Guardar Configuración
          </button>
        </form>
      )}

      {/* SUB-PÁGINA 2: MATRIZ DE PERMISOS POR ROL */}
      {activeConfigTab === 'roles' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Matriz de Permisos por Rol</h3>
          </div>
          <p className="text-xs text-slate-500">
            Control granular de acceso a módulos clínicos, caja SENIAT y configuración.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-sky-50/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-3 py-2.5">Capacidad del Sistema</th>
                  {ROLES_LIST.map(r => (
                    <th key={r.id} className="px-2 py-2.5 text-center">{r.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PERM_LABELS.map(perm => (
                  <tr key={perm.key} className="hover:bg-sky-50/30 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-200">{perm.label}</td>
                    {ROLES_LIST.map(role => {
                      const checked = Boolean(rolePermissions[role.id]?.[perm.key]);
                      return (
                        <td key={role.id} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`${perm.label} para ${role.label}`}
                            onChange={e => updateRolePermission(role.id, perm.key, e.target.checked)}
                            className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-PÁGINA 3: IMPORTAR PACIENTES DESDE EXCEL O PDF */}
      {activeConfigTab === 'importar' && (
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Importar Pacientes de Otros Softwares (Excel o PDF)
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Carga archivos exportados de RhOdont, Dentalink, DentalApp, Dentidesk u otro sistema en formato Excel (.xlsx, .xls, .csv) o PDF (.pdf).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={importSource}
              onChange={e => setImportSource(e.target.value as SoftwareImportPatient['sourceSoftware'])}
              aria-label="Software de origen de importación"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="Excel/CSV">Archivo Excel / CSV</option>
              <option value="PDF">Listado PDF (.pdf)</option>
              <option value="RhOdont">Software: RhOdont</option>
              <option value="Dentalink">Software: Dentalink</option>
              <option value="DentalApp">Software: DentalApp</option>
              <option value="Dentidesk">Software: Dentidesk</option>
            </select>

            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Plantilla Excel (.xlsx)
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer shadow-xs transition">
              <Upload className="w-3.5 h-3.5" />
              <span>{isParsingFile ? 'Procesando archivo...' : 'Subir Excel o PDF'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.pdf"
                onChange={handlePatientFileUpload}
                className="hidden"
                aria-label="Seleccionar archivo Excel o PDF de pacientes"
              />
            </label>
          </div>
        </div>

        {importedPreview.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 text-center space-y-2">
            <div className="flex items-center justify-center gap-3 text-slate-400">
              <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
              <FileText className="w-6 h-6 text-rose-500" />
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {importedFileName
                ? `No se detectaron registros válidos en "${importedFileName}".`
                : 'Selecciona un archivo .xlsx, .xls, .csv o .pdf para previsualizar e importar pacientes.'}
            </p>
            <p className="text-[11px] text-slate-500">
              Formato 10 columnas compatible: ID, CEDULA, APELLIDO, NOMBRE, FECHA INGRESO, ULT. CITA, DOCTOR, MOTIVO, TELEFONO y EMAIL.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Archivo: <strong className="text-sky-700 dark:text-sky-300">{importedFileName}</strong> · {importedPreview.length} paciente(s) válidos (solo Nro. de ID, sin "X")
                </span>
                {rejectedImportCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[11px]">
                    {rejectedImportCount} descartado(s) por "X" o datos incompletos
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportedPreview([]);
                    setRejectedImportCount(0);
                    setImportedFileName('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPatientImport}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Importar {importedPreview.length} Pacientes</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-sky-50/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700 sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5">ID</th>
                    <th className="px-3 py-2.5">Cédula</th>
                    <th className="px-3 py-2.5">Paciente</th>
                    <th className="px-3 py-2.5">Fecha Ingreso</th>
                    <th className="px-3 py-2.5">Ult. Cita</th>
                    <th className="px-3 py-2.5">Doctor</th>
                    <th className="px-3 py-2.5">Motivo</th>
                    <th className="px-3 py-2.5">Teléfono</th>
                    <th className="px-3 py-2.5">Correo</th>
                    <th className="px-3 py-2.5 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedImport.items.map((row, idx) => {
                    const globalIdx = (paginatedImport.page - 1) * paginatedImport.pageSize + idx;
                    return (
                    <tr key={`${row.cedula}-${globalIdx}`} className="hover:bg-sky-50/30 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2 font-mono text-slate-500">{row.historyNumber || '—'}</td>
                      <td className="px-3 py-2 font-mono">{row.cedula}</td>
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{row.name}</td>
                      <td className="px-3 py-2 font-mono">{row.admissionDate || '—'}</td>
                      <td className="px-3 py-2 font-mono">{row.lastAppointmentDate || '—'}</td>
                      <td className="px-3 py-2">{row.doctorName || '—'}</td>
                      <td className="px-3 py-2 uppercase font-semibold text-sky-700 dark:text-sky-300">{row.consultationReason || 'control'}</td>
                      <td className="px-3 py-2 font-mono">{row.phone || '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{row.email || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setImportedPreview(prev => prev.filter((_, i) => i !== globalIdx))}
                          aria-label={`Quitar a ${row.name} de la importación`}
                          className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
            {paginatedImport.totalItems > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                <span className="text-slate-500">
                  Mostrando <strong className="text-slate-800 dark:text-slate-200">{paginatedImport.startIndex}–{paginatedImport.endIndex}</strong> de{' '}
                  <strong className="text-slate-800 dark:text-slate-200">{paginatedImport.totalItems}</strong> · Página {paginatedImport.page} de {paginatedImport.totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={paginatedImport.page <= 1}
                    onClick={() => setImportPage(p => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                  </button>
                  <button
                    type="button"
                    disabled={paginatedImport.page >= paginatedImport.totalPages}
                    onClick={() => setImportPage(p => Math.min(paginatedImport.totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold disabled:opacity-40"
                  >
                    Siguiente <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* SUB-PÁGINA 4: DEPURACIÓN DE HISTORIAS & RESPALDOS */}
      {activeConfigTab === 'respaldos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Depuración y Mantenimiento de Historias</h3>
            </div>
            <p className="text-xs text-slate-500">
              Herramientas administrativas protegidas para limpiar registros con datos inválidos o vaciar la base de historias para re-importación.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {patients.length > 0 && (
                <button
                  type="button"
                  data-testid="config-clean-invalid-btn"
                  onClick={() => cleanInvalidPatients()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100"
                >
                  <Filter className="w-3.5 h-3.5" /> Depurar X / ID ({patients.length})
                </button>
              )}
              {patients.length > 0 && (
                !confirmClearPatients ? (
                  <button
                    type="button"
                    data-testid="config-clear-all-patients-btn"
                    onClick={() => setConfirmClearPatients(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Borrar Todas las Historias ({patients.length})
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">
                    <span>¿Borrar {patients.length} historias?</span>
                    <button
                      type="button"
                      data-testid="config-confirm-clear-all-btn"
                      onClick={() => {
                        clearAllPatients();
                        setConfirmClearPatients(false);
                      }}
                      className="px-2 py-0.5 rounded bg-white text-rose-700 hover:bg-rose-50 font-black"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearPatients(false)}
                      className="px-2 py-0.5 rounded bg-rose-700 hover:bg-rose-800"
                    >
                      No
                    </button>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Exportación y Respaldos Totales</h3>
            </div>
            <p className="text-xs text-slate-500">
              Descarga el directorio de pacientes en formato Excel/CSV o realiza un respaldo completo JSON de toda la clínica.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={downloadPatientsCsv}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5 text-sky-600" /> Exportar Pacientes CSV
              </button>
              <button
                type="button"
                onClick={downloadBackupJson}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Respaldo JSON Completo
              </button>
            </div>
          </div>

          <div className="md:col-span-2 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Migrar datos heredados del navegador a PostgreSQL
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              La base central (PostgreSQL + MinIO) es ahora la única fuente de verdad. Si este navegador
              aún conserva datos del almacenamiento local anterior, usa esta herramienta para enviarlos
              al servidor. Es idempotente: repetirla no duplica registros, y al terminar el navegador deja
              de guardar datos clínicos.
            </p>
            {serverSyncStatus !== 'ready' && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                El servidor no está conectado ({serverSyncStatus}). La importación requiere conexión a PostgreSQL.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleLegacyPeek}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800"
              >
                <Filter className="w-3.5 h-3.5 text-sky-600" /> Detectar datos heredados
              </button>
              <button
                type="button"
                onClick={() => void handleLegacyImport(true)}
                disabled={legacyBusy || serverSyncStatus !== 'ready'}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50"
              >
                <Filter className="w-3.5 h-3.5" /> Simular importación
              </button>
              <button
                type="button"
                onClick={() => void handleLegacyImport(false)}
                disabled={legacyBusy || serverSyncStatus !== 'ready'}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Database className="w-3.5 h-3.5" /> {legacyBusy ? 'Importando…' : 'Importar a PostgreSQL'}
              </button>
            </div>
            {legacyPeek && (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {legacyPeek.total === 0 ? (
                  <span>Este navegador no tiene datos heredados.</span>
                ) : (
                  <>
                    <span className="font-semibold">Total detectado: {legacyPeek.total}</span>
                    <ul className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                      {legacyPeek.collections
                        .filter((entry) => entry.found > 0)
                        .map((entry) => (
                          <li key={entry.collection}>
                            {entry.collection}: <strong>{entry.found}</strong>
                          </li>
                        ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            {legacyReport && (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                {legacyReport}
              </p>
            )}
          </div>
        </div>
      )}

      {activeConfigTab === 'auditoria' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Historial de cambios</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Quién creó, editó, cobró o eliminó cada registro. {auditTotal} evento(s) registrados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAudit(auditPage, auditFilters)}
              disabled={auditLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} /> Actualizar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Desde
              <input
                type="date"
                value={auditFilters.from}
                onChange={(e) => {
                  setAuditPage(0);
                  setAuditFilters((prev) => ({ ...prev, from: e.target.value }));
                }}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Hasta
              <input
                type="date"
                value={auditFilters.to}
                onChange={(e) => {
                  setAuditPage(0);
                  setAuditFilters((prev) => ({ ...prev, to: e.target.value }));
                }}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Colección
              <select
                value={auditFilters.entity}
                onChange={(e) => {
                  setAuditPage(0);
                  setAuditFilters((prev) => ({ ...prev, entity: e.target.value }));
                }}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">Todas</option>
                {Array.from(
                  new Set([
                    'patients', 'appointments', 'budgets', 'payments', 'charges',
                    'expenses', 'cashClosings', 'seniatInvoices', 'clinicalImages',
                    'prescriptions', 'consents', 'evolutions', 'intakeSubmissions',
                    'catalogItems', 'rolePermissions', 'clinicConfig'
                  ])
                ).map((entity) => (
                  <option key={entity} value={entity}>{entity}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-300">
              Acción
              <select
                value={auditFilters.action}
                onChange={(e) => {
                  setAuditPage(0);
                  setAuditFilters((prev) => ({ ...prev, action: e.target.value }));
                }}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">Todas</option>
                <option value="record.create">Creación</option>
                <option value="record.update">Edición</option>
                <option value="record.delete">Eliminación</option>
                <option value="singleton.update">Configuración</option>
                <option value="intake_token.create">Enlace de ficha</option>
                <option value="workspace.sync.bulk">Importación masiva</option>
              </select>
            </label>
          </div>

          {auditError && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{auditError}</p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 pr-3 font-semibold">Fecha</th>
                  <th className="py-2 pr-3 font-semibold">Usuario</th>
                  <th className="py-2 pr-3 font-semibold">Acción</th>
                  <th className="py-2 pr-3 font-semibold">Colección</th>
                  <th className="py-2 pr-3 font-semibold">Registro</th>
                  <th className="py-2 font-semibold">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {auditLoading && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      Cargando historial…
                    </td>
                  </tr>
                )}
                {!auditLoading && auditEntries.length === 0 && !auditError && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No hay cambios registrados con estos filtros.
                    </td>
                  </tr>
                )}
                {!auditLoading &&
                  auditEntries.map((entry) => {
                    const amount = entry.detail
                      ? ['amount', 'amountCents', 'totalUsd', 'totalBs']
                          .map((key) => entry.detail?.[key])
                          .find((value) => value !== undefined && value !== null)
                      : undefined;
                    return (
                      <tr key={entry.id} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {new Date(entry.createdAt).toLocaleString('es-VE')}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {entry.userName || entry.userId || 'Sistema'}
                          </span>
                          {entry.role && (
                            <span className="ml-1 text-slate-400">({entry.role})</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold ${
                              entry.action === 'record.delete'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                : entry.action === 'record.create'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                            }`}
                          >
                            {entry.action}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{entry.entity || '—'}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">{entry.entityId || '—'}</td>
                        <td className="py-2 text-slate-600 dark:text-slate-300">
                          {amount !== undefined ? (
                            <span className="font-semibold">{String(amount)}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-500">
              Página {auditPage + 1} de {Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_SIZE))}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAuditPage((page) => Math.max(0, page - 1))}
                disabled={auditPage === 0 || auditLoading}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>
              <button
                type="button"
                onClick={() => setAuditPage((page) => page + 1)}
                disabled={(auditPage + 1) * AUDIT_PAGE_SIZE >= auditTotal || auditLoading}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
              >
                Siguiente <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
