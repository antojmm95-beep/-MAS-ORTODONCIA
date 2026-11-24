import React, { useEffect, useState } from 'react';
import {
  EndodonticCaseRecord,
  OralSurgeryImplantsSubHistory,
  OrthodonticSubHistory,
  Patient,
  PatientSpecialtyHistories,
  SurgeryImplantRecord
} from '../types/dental';
import {
  ENDO_IRRIGANTS_OPTIONS,
  ORTHO_HABITS_OPTIONS,
  addOrthodonticControlLog,
  createDefaultCanalMeasurement,
  createDefaultEndodonticCase,
  createDefaultOralSurgeryHistory,
  createDefaultOrthodonticHistory,
  createDefaultSurgeryImplantRecord,
  removeEndodonticCase,
  removeOrthodonticControlLog,
  removeSurgeryRecord,
  upsertEndodonticCase,
  upsertSurgeryRecord
} from '../utils/specialtyHistory';
import {
  Activity,
  Check,
  FileCheck2,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2
} from 'lucide-react';

export type SpecialtySubHistoryKey = 'ortodoncia' | 'endodoncia' | 'cirugia_implantes';

interface SpecialtySubHistoriesProps {
  patient: Patient;
  activeSpecialty: SpecialtySubHistoryKey;
  doctorName: string;
  onSaveSpecialtyHistory: (nextHistories: PatientSpecialtyHistories, label: string) => void;
}

export const SpecialtySubHistories: React.FC<SpecialtySubHistoriesProps> = ({
  patient,
  activeSpecialty,
  doctorName,
  onSaveSpecialtyHistory
}) => {
  const existing = patient.specialtyHistories || {};

  // 1. ORTODONCIA STATE
  const [ortho, setOrtho] = useState<OrthodonticSubHistory>(() =>
    existing.ortodoncia
      ? { ...createDefaultOrthodonticHistory(doctorName), ...existing.ortodoncia }
      : createDefaultOrthodonticHistory(doctorName)
  );
  const [newLogDate, setNewLogDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [newLogArcoSup, setNewLogArcoSup] = useState<string>('NiTi .014');
  const [newLogArcoInf, setNewLogArcoInf] = useState<string>('NiTi .014');
  const [newLogMecanica, setNewLogMecanica] = useState<string>('');
  const [newLogProximo, setNewLogProximo] = useState<string>('');
  const [newLogNotas, setNewLogNotas] = useState<string>('');

  // 2. ENDODONCIA STATE
  const [endoCases, setEndoCases] = useState<EndodonticCaseRecord[]>(() =>
    existing.endodoncia?.cases?.length ? existing.endodoncia.cases : []
  );
  const [selectedEndoId, setSelectedEndoId] = useState<string>(
    existing.endodoncia?.cases?.[0]?.id || ''
  );
  const [endoDraft, setEndoDraft] = useState<EndodonticCaseRecord>(() =>
    existing.endodoncia?.cases?.[0] || createDefaultEndodonticCase('16', doctorName)
  );
  const [newEndoTooth, setNewEndoTooth] = useState<string>('16');

  // 3. CIRUGIA BUCAL E IMPLANTES STATE
  const [cirugia, setCirugia] = useState<OralSurgeryImplantsSubHistory>(() =>
    existing.cirugiaImplantes
      ? { ...createDefaultOralSurgeryHistory(), ...existing.cirugiaImplantes }
      : createDefaultOralSurgeryHistory()
  );
  const [selectedSurgId, setSelectedSurgId] = useState<string>(
    existing.cirugiaImplantes?.procedures?.[0]?.id || ''
  );
  const [surgDraft, setSurgDraft] = useState<SurgeryImplantRecord>(() =>
    existing.cirugiaImplantes?.procedures?.[0] || createDefaultSurgeryImplantRecord(doctorName)
  );

  const [savedBanner, setSavedBanner] = useState<string>('');

  useEffect(() => {
    const sh = patient.specialtyHistories || {};
    setOrtho(
      sh.ortodoncia
        ? { ...createDefaultOrthodonticHistory(doctorName), ...sh.ortodoncia }
        : createDefaultOrthodonticHistory(doctorName)
    );

    const loadedEndo = sh.endodoncia?.cases || [];
    setEndoCases(loadedEndo);
    setSelectedEndoId(loadedEndo[0]?.id || '');
    setEndoDraft(loadedEndo[0] || createDefaultEndodonticCase('16', doctorName));

    const loadedCir = sh.cirugiaImplantes
      ? { ...createDefaultOralSurgeryHistory(), ...sh.cirugiaImplantes }
      : createDefaultOralSurgeryHistory();
    setCirugia(loadedCir);
    setSelectedSurgId(loadedCir.procedures?.[0]?.id || '');
    setSurgDraft(loadedCir.procedures?.[0] || createDefaultSurgeryImplantRecord(doctorName));
    setSavedBanner('');
  }, [patient.id]);

  const showSavedFeedback = (msg: string) => {
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(''), 3000);
  };

  // --- ORTODONCIA HANDLERS ---
  const toggleOrthoHabit = (habit: string) => {
    setOrtho(prev => {
      const exists = prev.habitosParafuncionales.includes(habit);
      return {
        ...prev,
        habitosParafuncionales: exists
          ? prev.habitosParafuncionales.filter(h => h !== habit)
          : [...prev.habitosParafuncionales, habit]
      };
    });
  };

  const handleAddOrthoControl = () => {
    if (!newLogMecanica.trim()) return;
    const updated = addOrthodonticControlLog(ortho, {
      fecha: newLogDate,
      arcoSuperior: newLogArcoSup.trim() || '—',
      arcoInferior: newLogArcoInf.trim() || '—',
      mecanicaAplicada: newLogMecanica.trim(),
      proximoControl: newLogProximo || undefined,
      notas: newLogNotas.trim() || undefined
    });
    setOrtho(updated);
    onSaveSpecialtyHistory(
      {
        ...existing,
        ortodoncia: updated
      },
      'Control ortodóntico registrado'
    );
    setNewLogMecanica('');
    setNewLogNotas('');
    showSavedFeedback('Control de arcos guardado en Ortodoncia');
  };

  const handleRemoveOrthoControl = (logId: string) => {
    const updated = removeOrthodonticControlLog(ortho, logId);
    setOrtho(updated);
    onSaveSpecialtyHistory(
      {
        ...existing,
        ortodoncia: updated
      },
      'Control ortodóntico eliminado'
    );
  };

  const handleSaveOrtho = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: OrthodonticSubHistory = {
      ...ortho,
      updatedAt: new Date().toISOString()
    };
    setOrtho(payload);
    onSaveSpecialtyHistory(
      {
        ...existing,
        ortodoncia: payload
      },
      'Sub-Historia de Ortodoncia guardada'
    );
    showSavedFeedback('Sub-Historia de Ortodoncia guardada correctamente');
  };

  // --- ENDODONCIA HANDLERS ---
  const handleSelectEndoCase = (record: EndodonticCaseRecord) => {
    setSelectedEndoId(record.id);
    setEndoDraft(record);
  };

  const handleCreateNewEndoCase = () => {
    const fresh = createDefaultEndodonticCase(newEndoTooth.trim() || '16', doctorName);
    const nextList = upsertEndodonticCase(endoCases, fresh);
    setEndoCases(nextList);
    setSelectedEndoId(fresh.id);
    setEndoDraft(fresh);
    onSaveSpecialtyHistory(
      {
        ...existing,
        endodoncia: { cases: nextList, updatedAt: new Date().toISOString() }
      },
      `Ficha endodóntica Pieza #${fresh.piezaDental} creada`
    );
    showSavedFeedback(`Pieza #${fresh.piezaDental} agregada a Endodoncia`);
  };

  const handleDeleteEndoCase = (caseId: string) => {
    const nextList = removeEndodonticCase(endoCases, caseId);
    setEndoCases(nextList);
    if (selectedEndoId === caseId) {
      const fallback = nextList[0] || createDefaultEndodonticCase('16', doctorName);
      setSelectedEndoId(nextList[0]?.id || '');
      setEndoDraft(fallback);
    }
    onSaveSpecialtyHistory(
      {
        ...existing,
        endodoncia: { cases: nextList, updatedAt: new Date().toISOString() }
      },
      'Caso endodóntico eliminado'
    );
  };

  const toggleEndoIrrigant = (irrigant: string) => {
    setEndoDraft(prev => {
      const exists = prev.irrigantes.includes(irrigant);
      return {
        ...prev,
        irrigantes: exists
          ? prev.irrigantes.filter(i => i !== irrigant)
          : [...prev.irrigantes, irrigant]
      };
    });
  };

  const handleAddCanalRow = () => {
    setEndoDraft(prev => ({
      ...prev,
      conductos: [...prev.conductos, createDefaultCanalMeasurement(`Conducto ${prev.conductos.length + 1}`)]
    }));
  };

  const handleRemoveCanalRow = (canalId: string) => {
    setEndoDraft(prev => ({
      ...prev,
      conductos: prev.conductos.filter(c => c.id !== canalId)
    }));
  };

  const handleSaveEndo = (e: React.FormEvent) => {
    e.preventDefault();
    const nextList = upsertEndodonticCase(endoCases, endoDraft);
    setEndoCases(nextList);
    setSelectedEndoId(endoDraft.id);
    onSaveSpecialtyHistory(
      {
        ...existing,
        endodoncia: { cases: nextList, updatedAt: new Date().toISOString() }
      },
      `Sub-Historia de Endodoncia (Pieza #${endoDraft.piezaDental}) guardada`
    );
    showSavedFeedback(`Sub-Historia de Endodoncia (Pieza #${endoDraft.piezaDental}) guardada`);
  };

  // --- CIRUGÍA BUCAL E IMPLANTES HANDLERS ---
  const handleSelectSurgeryRecord = (rec: SurgeryImplantRecord) => {
    setSelectedSurgId(rec.id);
    setSurgDraft(rec);
  };

  const handleNewSurgeryRecord = () => {
    const fresh = createDefaultSurgeryImplantRecord(doctorName);
    setSelectedSurgId('');
    setSurgDraft(fresh);
  };

  const handleDeleteSurgeryRecord = (recordId: string) => {
    const nextProcs = removeSurgeryRecord(cirugia.procedures, recordId);
    const updatedCirugia: OralSurgeryImplantsSubHistory = {
      ...cirugia,
      procedures: nextProcs,
      updatedAt: new Date().toISOString()
    };
    setCirugia(updatedCirugia);
    if (selectedSurgId === recordId) {
      const nextActive = nextProcs[0] || createDefaultSurgeryImplantRecord(doctorName);
      setSelectedSurgId(nextProcs[0]?.id || '');
      setSurgDraft(nextActive);
    }
    onSaveSpecialtyHistory(
      {
        ...existing,
        cirugiaImplantes: updatedCirugia
      },
      'Registro quirúrgico eliminado'
    );
  };

  const handleSaveCirugia = (e: React.FormEvent) => {
    e.preventDefault();
    const shouldPersistProcedure =
      Boolean(surgDraft.piezasZonas.trim()) ||
      Boolean(surgDraft.implanteMarcaSistema.trim()) ||
      cirugia.procedures.some(p => p.id === surgDraft.id);

    const nextProcs = shouldPersistProcedure
      ? upsertSurgeryRecord(cirugia.procedures, surgDraft)
      : cirugia.procedures;

    const updatedCirugia: OralSurgeryImplantsSubHistory = {
      ...cirugia,
      procedures: nextProcs,
      updatedAt: new Date().toISOString()
    };
    setCirugia(updatedCirugia);
    if (shouldPersistProcedure) {
      setSelectedSurgId(surgDraft.id);
    }
    onSaveSpecialtyHistory(
      {
        ...existing,
        cirugiaImplantes: updatedCirugia
      },
      'Sub-Historia de Cirugía Bucal e Implantes guardada'
    );
    showSavedFeedback('Sub-Historia de Cirugía Bucal e Implantes guardada');
  };

  return (
    <div className="space-y-4 text-xs">
      {savedBanner && (
        <div
          data-testid="specialty-saved-banner"
          className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-bold flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* 1. SUB-HISTORIA: ORTODONCIA                                         */}
      {/* =================================================================== */}
      {activeSpecialty === 'ortodoncia' && (
        <form onSubmit={handleSaveOrtho} className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    1. Sub-Historia Clínica de Ortodoncia & Ortopedia Maxilar
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Paciente: <strong className="text-slate-700 dark:text-slate-200">{patient.name}</strong> · Diagnóstico facial, oclusal, cefalometría y bitácora de arcos.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                data-testid="save-ortho-subhistory-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar Sub-Historia Ortodoncia</span>
              </button>
            </div>

            {/* Datos del Caso Ortodóntico */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Tipo de Aparatología
                <select
                  value={ortho.tipoAparatologia}
                  onChange={e => setOrtho(prev => ({ ...prev, tipoAparatologia: e.target.value as OrthodonticSubHistory['tipoAparatologia'] }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Brackets Metálicos">Brackets Metálicos</option>
                  <option value="Brackets Estéticos / Zafiro">Brackets Estéticos / Zafiro</option>
                  <option value="Autoligado">Autoligado</option>
                  <option value="Alineadores Transparentes">Alineadores Transparentes</option>
                  <option value="Ortopedia Maxilar">Ortopedia Maxilar</option>
                </select>
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Fase Actual del Tratamiento
                <select
                  value={ortho.faseActual}
                  onChange={e => setOrtho(prev => ({ ...prev, faseActual: e.target.value as OrthodonticSubHistory['faseActual'] }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Estudio y Diagnóstico">Estudio y Diagnóstico</option>
                  <option value="Alineación y Nivelación">Alineación y Nivelación</option>
                  <option value="Cierre de Espacios / Mecánica">Cierre de Espacios / Mecánica</option>
                  <option value="Finalización y Detallado">Finalización y Detallado</option>
                  <option value="Contención / Retenedores">Contención / Retenedores</option>
                </select>
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Fecha de Inicio
                <input
                  type="date"
                  value={ortho.fechaInicio}
                  onChange={e => setOrtho(prev => ({ ...prev, fechaInicio: e.target.value }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Duración Estimada (Meses) / Especialista
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={ortho.duracionEstimadaMeses}
                    onChange={e => setOrtho(prev => ({ ...prev, duracionEstimadaMeses: e.target.value }))}
                    placeholder="18"
                    className="w-16 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono"
                  />
                  <input
                    type="text"
                    value={ortho.ortodoncistaTratante}
                    onChange={e => setOrtho(prev => ({ ...prev, ortodoncistaTratante: e.target.value }))}
                    className="flex-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </label>
            </div>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Motivo Estético y Funcional del Paciente
              <input
                type="text"
                value={ortho.motivoEsteticoFuncional}
                onChange={e => setOrtho(prev => ({ ...prev, motivoEsteticoFuncional: e.target.value }))}
                placeholder="Ej. Apiñamiento anterior, cierre de diastema central, mejoría de línea media..."
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </label>

            {/* Perfil Facial, Hábitos & ATM */}
            <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-slate-800/40 border border-sky-200/70 dark:border-slate-700 space-y-3">
              <h4 className="font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider text-[11px]">
                Análisis Facial, Funcional y Hábitos Parafuncionales
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Patrón Facial
                  <select
                    value={ortho.patronFacial}
                    onChange={e => setOrtho(prev => ({ ...prev, patronFacial: e.target.value as OrthodonticSubHistory['patronFacial'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="Mesofacial">Mesofacial</option>
                    <option value="Dolicofacial">Dolicofacial</option>
                    <option value="Braquifacial">Braquifacial</option>
                  </select>
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Perfil Facial
                  <select
                    value={ortho.perfilFacial}
                    onChange={e => setOrtho(prev => ({ ...prev, perfilFacial: e.target.value as OrthodonticSubHistory['perfilFacial'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="Recto">Recto</option>
                    <option value="Convexo">Convexo</option>
                    <option value="Cóncavo">Cóncavo</option>
                  </select>
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Competencia Labial
                  <select
                    value={ortho.competenciaLabial}
                    onChange={e => setOrtho(prev => ({ ...prev, competenciaLabial: e.target.value as OrthodonticSubHistory['competenciaLabial'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="Competente">Competente</option>
                    <option value="Incompetente">Incompetente</option>
                    <option value="Forzada">Forzada</option>
                  </select>
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Hallazgos ATM
                  <input
                    type="text"
                    value={ortho.atmHallazgos}
                    onChange={e => setOrtho(prev => ({ ...prev, atmHallazgos: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </label>
              </div>

              <div>
                <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Hábitos Parafuncionales:
                </span>
                <div className="flex flex-wrap gap-2">
                  {ORTHO_HABITS_OPTIONS.map(habit => {
                    const active = ortho.habitosParafuncionales.includes(habit);
                    return (
                      <button
                        key={habit}
                        type="button"
                        onClick={() => toggleOrthoHabit(habit)}
                        className={`px-3 py-1 rounded-lg border text-xs font-semibold transition ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-sky-50'
                        }`}
                      >
                        {active ? '✓ ' : ''}{habit}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Análisis Oclusal y Cefalométrico */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                  Análisis Oclusal (Angle, Canina & Resalte)
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Clase Molar Derecha
                    <select
                      value={ortho.claseAngleDerecha}
                      onChange={e => setOrtho(prev => ({ ...prev, claseAngleDerecha: e.target.value as OrthodonticSubHistory['claseAngleDerecha'] }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="Clase I">Clase I</option>
                      <option value="Clase II Div 1">Clase II Div 1</option>
                      <option value="Clase II Div 2">Clase II Div 2</option>
                      <option value="Clase III">Clase III</option>
                    </select>
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Clase Molar Izquierda
                    <select
                      value={ortho.claseAngleIzquierda}
                      onChange={e => setOrtho(prev => ({ ...prev, claseAngleIzquierda: e.target.value as OrthodonticSubHistory['claseAngleIzquierda'] }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="Clase I">Clase I</option>
                      <option value="Clase II Div 1">Clase II Div 1</option>
                      <option value="Clase II Div 2">Clase II Div 2</option>
                      <option value="Clase III">Clase III</option>
                    </select>
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Overjet (mm)
                    <input
                      type="text"
                      value={ortho.overjetMm}
                      onChange={e => setOrtho(prev => ({ ...prev, overjetMm: e.target.value }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Overbite (mm / %)
                    <input
                      type="text"
                      value={ortho.overbiteMm}
                      onChange={e => setOrtho(prev => ({ ...prev, overbiteMm: e.target.value }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Apiñamiento Superior
                    <select
                      value={ortho.apinhiamientoSuperior}
                      onChange={e => setOrtho(prev => ({ ...prev, apinhiamientoSuperior: e.target.value as OrthodonticSubHistory['apinhiamientoSuperior'] }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="Sin apiñamiento">Sin apiñamiento</option>
                      <option value="Leve">Leve</option>
                      <option value="Moderado">Moderado</option>
                      <option value="Severo">Severo</option>
                      <option value="Diastemas">Diastemas</option>
                    </select>
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Apiñamiento Inferior
                    <select
                      value={ortho.apinhiamientoInferior}
                      onChange={e => setOrtho(prev => ({ ...prev, apinhiamientoInferior: e.target.value as OrthodonticSubHistory['apinhiamientoInferior'] }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="Sin apiñamiento">Sin apiñamiento</option>
                      <option value="Leve">Leve</option>
                      <option value="Moderado">Moderado</option>
                      <option value="Severo">Severo</option>
                      <option value="Diastemas">Diastemas</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                  Cefalometría (Steiner / Ricketts) & Plan Quirúrgico-Contención
                </h4>
                <div className="grid grid-cols-4 gap-2">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    SNA
                    <input
                      type="text"
                      value={ortho.cefalometria.sna}
                      onChange={e => setOrtho(prev => ({ ...prev, cefalometria: { ...prev.cefalometria, sna: e.target.value } }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    SNB
                    <input
                      type="text"
                      value={ortho.cefalometria.snb}
                      onChange={e => setOrtho(prev => ({ ...prev, cefalometria: { ...prev.cefalometria, snb: e.target.value } }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    ANB
                    <input
                      type="text"
                      value={ortho.cefalometria.anb}
                      onChange={e => setOrtho(prev => ({ ...prev, cefalometria: { ...prev.cefalometria, anb: e.target.value } }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Pl. Mand.
                    <input
                      type="text"
                      value={ortho.cefalometria.planoMandibular}
                      onChange={e => setOrtho(prev => ({ ...prev, cefalometria: { ...prev.cefalometria, planoMandibular: e.target.value } }))}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                    />
                  </label>
                </div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Plan de Extracciones / Stripping (IPR)
                  <input
                    type="text"
                    value={ortho.planExtracciones}
                    onChange={e => setOrtho(prev => ({ ...prev, planExtracciones: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Retenedores Indicados
                  <input
                    type="text"
                    value={ortho.retenedoresIndicados}
                    onChange={e => setOrtho(prev => ({ ...prev, retenedoresIndicados: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              </div>
            </div>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Observaciones Generales de Ortodoncia
              <textarea
                rows={2}
                value={ortho.observaciones}
                onChange={e => setOrtho(prev => ({ ...prev, observaciones: e.target.value }))}
                placeholder="Notas sobre cooperación del paciente, higiene con aparatología, elásticos intermaxilares..."
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </label>
          </div>

          {/* Bitácora de Control de Arcos y Activaciones */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h4 className="font-black text-slate-900 dark:text-white text-sm">
              Bitácora de Control de Arcos y Activaciones ({ortho.controles.length})
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-xl bg-sky-50/50 dark:bg-slate-800/40 border border-sky-200/70 dark:border-slate-700 items-end">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Fecha
                <input
                  type="date"
                  value={newLogDate}
                  onChange={e => setNewLogDate(e.target.value)}
                  className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Arco Superior
                <input
                  type="text"
                  value={newLogArcoSup}
                  onChange={e => setNewLogArcoSup(e.target.value)}
                  placeholder="NiTi .014"
                  className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Arco Inferior
                <input
                  type="text"
                  value={newLogArcoInf}
                  onChange={e => setNewLogArcoInf(e.target.value)}
                  placeholder="NiTi .014"
                  className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300 lg:col-span-2">
                Mecánica / Activación Realizada
                <input
                  type="text"
                  value={newLogMecanica}
                  onChange={e => setNewLogMecanica(e.target.value)}
                  placeholder="Cambio ligaduras + cadeneta cierre 13-23..."
                  className="mt-1 w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <button
                type="button"
                data-testid="add-ortho-control-btn"
                onClick={handleAddOrthoControl}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Control</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5">Arco Superior</th>
                    <th className="px-3 py-2.5">Arco Inferior</th>
                    <th className="px-3 py-2.5">Mecánica Aplicada</th>
                    <th className="px-3 py-2.5 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ortho.controles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 italic">
                        Sin controles mensuales registrados aún. Use la barra superior para añadir la activación de arcos.
                      </td>
                    </tr>
                  ) : (
                    ortho.controles.map(ctrl => (
                      <tr key={ctrl.id} className="hover:bg-sky-50/30 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono font-semibold">{ctrl.fecha}</td>
                        <td className="px-3 py-2 font-bold text-sky-700 dark:text-sky-300">{ctrl.arcoSuperior}</td>
                        <td className="px-3 py-2 font-bold text-sky-700 dark:text-sky-300">{ctrl.arcoInferior}</td>
                        <td className="px-3 py-2">{ctrl.mecanicaAplicada}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            aria-label={`Eliminar control ${ctrl.fecha}`}
                            onClick={() => handleRemoveOrthoControl(ctrl.id)}
                            className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      )}

      {/* =================================================================== */}
      {/* 2. SUB-HISTORIA: ENDODONCIA                                         */}
      {/* =================================================================== */}
      {activeSpecialty === 'endodoncia' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    2. Sub-Historia Clínica de Endodoncia (Multi-Pieza)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Paciente: <strong className="text-slate-700 dark:text-slate-200">{patient.name}</strong> · Pruebas de vitalidad, diagnóstico AAE, conductometría y obturación.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  Pieza FDI:
                  <input
                    type="text"
                    value={newEndoTooth}
                    onChange={e => setNewEndoTooth(e.target.value)}
                    placeholder="16"
                    className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                  />
                </label>
                <button
                  type="button"
                  data-testid="add-endo-case-btn"
                  onClick={handleCreateNewEndoCase}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nueva Pieza Endodóntica</span>
                </button>
              </div>
            </div>

            {/* Selector de casos por pieza */}
            {endoCases.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">Piezas registradas:</span>
                {endoCases.map(c => {
                  const active = c.id === selectedEndoId;
                  return (
                    <div
                      key={c.id}
                      className={`inline-flex items-center rounded-xl border ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectEndoCase(c)}
                        className="px-3 py-1 text-xs font-bold"
                      >
                        Pieza #{c.piezaDental} ({c.fechaAtencion})
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ficha endodóntica pieza ${c.piezaDental}`}
                        onClick={() => handleDeleteEndoCase(c.id)}
                        className={`pr-2 py-1 ${active ? 'text-white/80 hover:text-white' : 'text-rose-500'}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleSaveEndo} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Pieza Dental Tratada (FDI)
                  <input
                    type="text"
                    required
                    value={endoDraft.piezaDental}
                    onChange={e => setEndoDraft(prev => ({ ...prev, piezaDental: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Fecha de Atención
                  <input
                    type="date"
                    value={endoDraft.fechaAtencion}
                    onChange={e => setEndoDraft(prev => ({ ...prev, fechaAtencion: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Endodoncista / Especialista
                  <input
                    type="text"
                    value={endoDraft.especialista}
                    onChange={e => setEndoDraft(prev => ({ ...prev, especialista: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              </div>

              {/* Sintomatología y Pruebas Clínicas */}
              <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-slate-800/40 border border-sky-200/70 dark:border-slate-700 space-y-3">
                <h4 className="font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider text-[11px]">
                  Sintomatología & Pruebas Diagnósticas Pulpares / Periapicales
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Dolor Espontáneo
                    <select
                      value={endoDraft.dolorEspontaneo}
                      onChange={e => setEndoDraft(prev => ({ ...prev, dolorEspontaneo: e.target.value as EndodonticCaseRecord['dolorEspontaneo'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="Ausente">Ausente</option>
                      <option value="Leve">Leve</option>
                      <option value="Moderado">Moderado</option>
                      <option value="Intenso / Pulsátil">Intenso / Pulsátil</option>
                    </select>
                  </label>

                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Vitalidad al Frío
                    <select
                      value={endoDraft.vitalidadFrio}
                      onChange={e => setEndoDraft(prev => ({ ...prev, vitalidadFrio: e.target.value as EndodonticCaseRecord['vitalidadFrio'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="Normal">Normal</option>
                      <option value="Aumentada / Prolongada">Aumentada / Prolongada</option>
                      <option value="Negativa">Negativa</option>
                    </select>
                  </label>

                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Percusión Vertical
                    <select
                      value={endoDraft.percusionVertical}
                      onChange={e => setEndoDraft(prev => ({ ...prev, percusionVertical: e.target.value as EndodonticCaseRecord['percusionVertical'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="Negativa">Negativa</option>
                      <option value="Positiva (+)">Positiva (+)</option>
                      <option value="Muy Positiva (++)">Muy Positiva (++)</option>
                    </select>
                  </label>

                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Tumefacción / Fístula
                    <select
                      value={endoDraft.tumefaccionFistula}
                      onChange={e => setEndoDraft(prev => ({ ...prev, tumefaccionFistula: e.target.value as EndodonticCaseRecord['tumefaccionFistula'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="No presenta">No presenta</option>
                      <option value="Edema intraoral">Edema intraoral</option>
                      <option value="Edema extraoral">Edema extraoral</option>
                      <option value="Fístula activa">Fístula activa</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Diagnóstico Pulpar (AAE)
                    <select
                      value={endoDraft.diagnosticoPulpar}
                      onChange={e => setEndoDraft(prev => ({ ...prev, diagnosticoPulpar: e.target.value as EndodonticCaseRecord['diagnosticoPulpar'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                    >
                      <option value="Pulpa Normal">Pulpa Normal</option>
                      <option value="Pulpitis Reversible">Pulpitis Reversible</option>
                      <option value="Pulpitis Irreversible Sintomática">Pulpitis Irreversible Sintomática</option>
                      <option value="Pulpitis Irreversible Asintomática">Pulpitis Irreversible Asintomática</option>
                      <option value="Necrosis Pulpar">Necrosis Pulpar</option>
                      <option value="Tratamiento Previamente Iniciado">Tratamiento Previamente Iniciado</option>
                      <option value="Diente Previamente Tratado">Diente Previamente Tratado</option>
                    </select>
                  </label>

                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Diagnóstico Periapical (AAE)
                    <select
                      value={endoDraft.diagnosticoPeriapical}
                      onChange={e => setEndoDraft(prev => ({ ...prev, diagnosticoPeriapical: e.target.value as EndodonticCaseRecord['diagnosticoPeriapical'] }))}
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                    >
                      <option value="Tejidos Apicales Normales">Tejidos Apicales Normales</option>
                      <option value="Periodontitis Apical Sintomática">Periodontitis Apical Sintomática</option>
                      <option value="Periodontitis Apical Asintomática">Periodontitis Apical Asintomática</option>
                      <option value="Absceso Apical Agudo">Absceso Apical Agudo</option>
                      <option value="Absceso Apical Crónico">Absceso Apical Crónico</option>
                      <option value="Osteítis Condensante">Osteítis Condensante</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Tabla de Conductometría */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    Tabla de Conductometría y Preparación Biomecánica
                  </h4>
                  <button
                    type="button"
                    onClick={handleAddCanalRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 font-bold text-sky-700 dark:text-sky-300"
                  >
                    <Plus className="w-3.5 h-3.5" /> Agregar Conducto
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                      <tr>
                        <th className="px-3 py-2">Conducto</th>
                        <th className="px-3 py-2">Long. Trabajo (mm)</th>
                        <th className="px-3 py-2">Punto Referencia</th>
                        <th className="px-3 py-2">Lima Maestra (LAF)</th>
                        <th className="px-3 py-2">Cono Principal</th>
                        <th className="px-3 py-2 text-right">Quitar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {endoDraft.conductos.map((canal, idx) => (
                        <tr key={canal.id}>
                          <td className="p-2">
                            <input
                              type="text"
                              aria-label={`Nombre conducto ${idx + 1}`}
                              value={canal.nombreConducto}
                              onChange={e =>
                                setEndoDraft(prev => ({
                                  ...prev,
                                  conductos: prev.conductos.map(c =>
                                    c.id === canal.id ? { ...c, nombreConducto: e.target.value } : c
                                  )
                                }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              aria-label={`Longitud trabajo ${canal.nombreConducto}`}
                              value={canal.longitudTrabajoMm}
                              onChange={e =>
                                setEndoDraft(prev => ({
                                  ...prev,
                                  conductos: prev.conductos.map(c =>
                                    c.id === canal.id ? { ...c, longitudTrabajoMm: e.target.value } : c
                                  )
                                }))
                              }
                              className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              aria-label={`Punto referencia ${canal.nombreConducto}`}
                              value={canal.puntoReferencia}
                              onChange={e =>
                                setEndoDraft(prev => ({
                                  ...prev,
                                  conductos: prev.conductos.map(c =>
                                    c.id === canal.id ? { ...c, puntoReferencia: e.target.value } : c
                                  )
                                }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              aria-label={`Lima maestra ${canal.nombreConducto}`}
                              value={canal.limaMaestraApical}
                              onChange={e =>
                                setEndoDraft(prev => ({
                                  ...prev,
                                  conductos: prev.conductos.map(c =>
                                    c.id === canal.id ? { ...c, limaMaestraApical: e.target.value } : c
                                  )
                                }))
                              }
                              className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              aria-label={`Cono principal ${canal.nombreConducto}`}
                              value={canal.conoPrincipal}
                              onChange={e =>
                                setEndoDraft(prev => ({
                                  ...prev,
                                  conductos: prev.conductos.map(c =>
                                    c.id === canal.id ? { ...c, conoPrincipal: e.target.value } : c
                                  )
                                }))
                              }
                              className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center"
                            />
                          </td>
                          <td className="p-2 text-right">
                            <button
                              type="button"
                              aria-label={`Eliminar conducto ${canal.nombreConducto}`}
                              onClick={() => handleRemoveCanalRow(canal.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Irrigantes y Obturación */}
              <div className="space-y-3">
                <div>
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Protocolo de Irrigación Utilizado:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {ENDO_IRRIGANTS_OPTIONS.map(irr => {
                      const active = endoDraft.irrigantes.includes(irr);
                      return (
                        <button
                          key={irr}
                          type="button"
                          onClick={() => toggleEndoIrrigant(irr)}
                          className={`px-3 py-1 rounded-lg border text-xs font-semibold transition ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {active ? '✓ ' : ''}{irr}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Técnica de Obturación
                    <select
                      value={endoDraft.tecnicaObturacion}
                      onChange={e => setEndoDraft(prev => ({ ...prev, tecnicaObturacion: e.target.value as EndodonticCaseRecord['tecnicaObturacion'] }))}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="Compactación Lateral">Compactación Lateral</option>
                      <option value="Onda Continua / Termoplastificada">Onda Continua / Termoplastificada</option>
                      <option value="Cono Único Biocerámico">Cono Único Biocerámico</option>
                      <option value="Sesión Intermedia (Provisional)">Sesión Intermedia (Provisional)</option>
                    </select>
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Sellador / Cemento Endodóntico
                    <input
                      type="text"
                      value={endoDraft.selladorUtilizado}
                      onChange={e => setEndoDraft(prev => ({ ...prev, selladorUtilizado: e.target.value }))}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </label>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Medicación Intracanal
                    <input
                      type="text"
                      value={endoDraft.medicacionIntracanal}
                      onChange={e => setEndoDraft(prev => ({ ...prev, medicacionIntracanal: e.target.value }))}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Restauración Post-Endodóntica Indicada
                    <input
                      type="text"
                      value={endoDraft.restauracionPostEndo}
                      onChange={e => setEndoDraft(prev => ({ ...prev, restauracionPostEndo: e.target.value }))}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </label>
                  <label className="flex items-center gap-2.5 pt-5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={endoDraft.aislamientoAbsoluto}
                      onChange={e => setEndoDraft(prev => ({ ...prev, aislamientoAbsoluto: e.target.checked }))}
                      className="w-4 h-4 accent-sky-600 rounded"
                    />
                    <span>Aislamiento Absoluto con Dique de Goma Confirmado</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  data-testid="save-endo-subhistory-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-xs transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar Sub-Historia Endodoncia</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. SUB-HISTORIA: CIRUGÍA BUCAL E IMPLANTES                          */}
      {/* =================================================================== */}
      {activeSpecialty === 'cirugia_implantes' && (
        <form onSubmit={handleSaveCirugia} className="space-y-4">
          {/* Evaluación Preoperatoria y Riesgo ASA */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    3. Sub-Historia Clínica de Cirugía Bucal e Implantes
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Paciente: <strong className="text-slate-700 dark:text-slate-200">{patient.name}</strong> · Riesgo quirúrgico ASA, signos vitales, estudios 3D y protocolo implantológico.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                data-testid="save-surgery-subhistory-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar Sub-Historia Cirugía e Implantes</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-rose-50/40 dark:bg-slate-800/40 border border-rose-200/70 dark:border-slate-700 space-y-3">
              <h4 className="font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Evaluación Preoperatoria, Riesgo ASA & Signos Vitales</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Clasificación ASA
                  <select
                    value={cirugia.clasificacionASA}
                    onChange={e => setCirugia(prev => ({ ...prev, clasificacionASA: e.target.value as OralSurgeryImplantsSubHistory['clasificacionASA'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  >
                    <option value="ASA I (Paciente Sano)">ASA I (Paciente Sano)</option>
                    <option value="ASA II (Enfermedad Sistémica Leve)">ASA II (Enfermedad Sistémica Leve)</option>
                    <option value="ASA III (Enfermedad Sistémica Severa)">ASA III (Enfermedad Sistémica Severa)</option>
                    <option value="ASA IV">ASA IV</option>
                  </select>
                </label>

                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Tensión Arterial (TA)
                  <input
                    type="text"
                    value={cirugia.tensionArterial}
                    onChange={e => setCirugia(prev => ({ ...prev, tensionArterial: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </label>

                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Frecuencia Cardíaca / Glicemia
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={cirugia.frecuenciaCardiaca}
                      onChange={e => setCirugia(prev => ({ ...prev, frecuenciaCardiaca: e.target.value }))}
                      placeholder="74 lpm"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                    <input
                      type="text"
                      value={cirugia.glicemiaCapilar}
                      onChange={e => setCirugia(prev => ({ ...prev, glicemiaCapilar: e.target.value }))}
                      placeholder="92 mg/dL"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </div>
                </label>

                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Tabaquismo / Riesgo Cicatrización
                  <select
                    value={cirugia.riesgoTabaquismo}
                    onChange={e => setCirugia(prev => ({ ...prev, riesgoTabaquismo: e.target.value as OralSurgeryImplantsSubHistory['riesgoTabaquismo'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="No fuma">No fuma</option>
                    <option value="Ocasional (< 10 cig/día)">Ocasional (&lt; 10 cig/día)</option>
                    <option value="Moderado/Alto (≥ 10 cig/día)">Moderado/Alto (≥ 10 cig/día)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-center">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Anticoagulantes / Bisfosfonatos / Riesgo Hemorrágico
                  <input
                    type="text"
                    value={cirugia.anticoagulantesOBisfosfonatos}
                    onChange={e => setCirugia(prev => ({ ...prev, anticoagulantesOBisfosfonatos: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </label>

                <div>
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Estudios Complementarios Verificados:
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {(
                      [
                        { key: 'panoramica', label: 'Rx Panorámica' },
                        { key: 'periapical', label: 'Rx Periapical' },
                        { key: 'cbct3d', label: 'Tomografía CBCT 3D' },
                        { key: 'laboratorios', label: 'Exámenes Lab / TP-TPT' }
                      ] as const
                    ).map(study => (
                      <label key={study.key} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={cirugia.estudiosImagen[study.key]}
                          onChange={e =>
                            setCirugia(prev => ({
                              ...prev,
                              estudiosImagen: { ...prev.estudiosImagen, [study.key]: e.target.checked }
                            }))
                          }
                          className="w-4 h-4 accent-sky-600 rounded"
                        />
                        <span>{study.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Registro de Procedimientos Quirúrgicos e Implantológicos */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-sky-600" />
                <h4 className="font-black text-slate-900 dark:text-white text-sm">
                  Registro Quirúrgico e Implantológico ({cirugia.procedures.length})
                </h4>
              </div>
              <button
                type="button"
                data-testid="new-surgery-record-btn"
                onClick={handleNewSurgeryRecord}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo Acto Quirúrgico / Implante</span>
              </button>
            </div>

            {cirugia.procedures.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {cirugia.procedures.map(proc => {
                  const active = proc.id === selectedSurgId;
                  return (
                    <div
                      key={proc.id}
                      className={`inline-flex items-center rounded-xl border ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSurgeryRecord(proc)}
                        className="px-3 py-1 text-xs font-bold"
                      >
                        {proc.tipoProcedimiento} · {proc.piezasZonas} ({proc.fechaCirugia})
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar acto quirúrgico ${proc.piezasZonas}`}
                        onClick={() => handleDeleteSurgeryRecord(proc.id)}
                        className={`pr-2 py-1 ${active ? 'text-white/80 hover:text-white' : 'text-rose-500'}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Tipo de Procedimiento
                <select
                  value={surgDraft.tipoProcedimiento}
                  onChange={e => setSurgDraft(prev => ({ ...prev, tipoProcedimiento: e.target.value as SurgeryImplantRecord['tipoProcedimiento'] }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  <option value="Exodoncia Simple">Exodoncia Simple</option>
                  <option value="Exodoncia Compleja / Quirúrgica">Exodoncia Compleja / Quirúrgica</option>
                  <option value="Cirugía de Terceros Molares">Cirugía de Terceros Molares</option>
                  <option value="Colocación de Implante Dental">Colocación de Implante Dental</option>
                  <option value="Elevación de Seno Maxilar">Elevación de Seno Maxilar</option>
                  <option value="Regeneración Ósea Guiada (ROG)">Regeneración Ósea Guiada (ROG)</option>
                  <option value="Cirugía Periodontal / Tejidos Blandos">Cirugía Periodontal / Tejidos Blandos</option>
                </select>
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Pieza(s) / Zona Anatómica *
                <input
                  type="text"
                  value={surgDraft.piezasZonas}
                  onChange={e => setSurgDraft(prev => ({ ...prev, piezasZonas: e.target.value }))}
                  placeholder="Ej. Zona 36 / Pieza 48"
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Fecha Cirugía
                <input
                  type="date"
                  value={surgDraft.fechaCirugia}
                  onChange={e => setSurgDraft(prev => ({ ...prev, fechaCirugia: e.target.value }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                />
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Cirujano / Implantólogo
                <input
                  type="text"
                  value={surgDraft.cirujano}
                  onChange={e => setSurgDraft(prev => ({ ...prev, cirujano: e.target.value }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Clasificación Terceros Molares (Pell & Gregory / Winter)
                <input
                  type="text"
                  value={surgDraft.clasificacionTercerMolar}
                  onChange={e => setSurgDraft(prev => ({ ...prev, clasificacionTercerMolar: e.target.value }))}
                  placeholder="Ej. Mesioangular Clase II Posición B"
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Calidad Ósea (Misch)
                <select
                  value={surgDraft.calidadOseaMisch}
                  onChange={e => setSurgDraft(prev => ({ ...prev, calidadOseaMisch: e.target.value as SurgeryImplantRecord['calidadOseaMisch'] }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">No aplica</option>
                  <option value="D1 (Hueso compacto denso)">D1 (Hueso compacto denso)</option>
                  <option value="D2 (Cortical gruesa / trabeculado denso)">D2 (Cortical gruesa / trabeculado denso)</option>
                  <option value="D3 (Cortical delgada / trabeculado fino)">D3 (Cortical delgada / trabeculado fino)</option>
                  <option value="D4 (Trabeculado fino baja densidad)">D4 (Trabeculado fino baja densidad)</option>
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Anestesia Utilizada
                <input
                  type="text"
                  value={surgDraft.anestesiaUtilizada}
                  onChange={e => setSurgDraft(prev => ({ ...prev, anestesiaUtilizada: e.target.value }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
            </div>

            {/* Datos Específicos de Implantología */}
            <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-slate-800/40 border border-sky-200/70 dark:border-slate-700 space-y-3">
              <h5 className="font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider text-[11px]">
                Trazabilidad de Implante Dental & Biomateriales
              </h5>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <label className="col-span-2 font-semibold text-slate-700 dark:text-slate-300">
                  Marca / Sistema de Implante
                  <input
                    type="text"
                    value={surgDraft.implanteMarcaSistema}
                    onChange={e => setSurgDraft(prev => ({ ...prev, implanteMarcaSistema: e.target.value }))}
                    placeholder="Ej. Straumann BLX / Neodent GM"
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Diámetro (mm)
                  <input
                    type="text"
                    value={surgDraft.implanteDiametroMm}
                    onChange={e => setSurgDraft(prev => ({ ...prev, implanteDiametroMm: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-center"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Longitud (mm)
                  <input
                    type="text"
                    value={surgDraft.implanteLongitudMm}
                    onChange={e => setSurgDraft(prev => ({ ...prev, implanteLongitudMm: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-center"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Torque (Ncm)
                  <input
                    type="text"
                    value={surgDraft.torqueInsercionNcm}
                    onChange={e => setSurgDraft(prev => ({ ...prev, torqueInsercionNcm: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-center"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Lote / Ref.
                  <input
                    type="text"
                    value={surgDraft.implanteLote}
                    onChange={e => setSurgDraft(prev => ({ ...prev, implanteLote: e.target.value }))}
                    placeholder="LOT-2026"
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Protocolo de Carga
                  <select
                    value={surgDraft.protocoloCarga}
                    onChange={e => setSurgDraft(prev => ({ ...prev, protocoloCarga: e.target.value as SurgeryImplantRecord['protocoloCarga'] }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">No aplica</option>
                    <option value="Sumergido (2 fases)">Sumergido (2 fases)</option>
                    <option value="Tapa de cicatrización (1 fase)">Tapa de cicatrización (1 fase)</option>
                    <option value="Carga inmediata provisional">Carga inmediata provisional</option>
                  </select>
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Injerto Óseo / Membrana (ROG)
                  <input
                    type="text"
                    value={surgDraft.biometarialesInjertoMembrana}
                    onChange={e => setSurgDraft(prev => ({ ...prev, biometarialesInjertoMembrana: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Sutura Utilizada
                  <input
                    type="text"
                    value={surgDraft.tipoSutura}
                    onChange={e => setSurgDraft(prev => ({ ...prev, tipoSutura: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </label>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Fecha Retiro de Puntos
                  <input
                    type="date"
                    value={surgDraft.fechaRetiroPuntos}
                    onChange={e => setSurgDraft(prev => ({ ...prev, fechaRetiroPuntos: e.target.value }))}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Hemostasia y Complicaciones Intraoperatorias
                <input
                  type="text"
                  value={surgDraft.hemostasiaYComplicaciones}
                  onChange={e => setSurgDraft(prev => ({ ...prev, hemostasiaYComplicaciones: e.target.value }))}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Indicaciones Post-Operatorias / Notas
                <input
                  type="text"
                  value={surgDraft.observaciones}
                  onChange={e => setSurgDraft(prev => ({ ...prev, observaciones: e.target.value }))}
                  placeholder="Crioterapia 24h, dieta blanda, medicación analgésica/antibiótica..."
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
