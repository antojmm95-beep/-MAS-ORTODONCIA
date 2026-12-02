import React, { useEffect, useRef, useState } from 'react';
import { useDental } from '../context/DentalContext';
import {
  ConsentProcedureType,
  ConsentTemplateGroup,
  CustomConsentTemplate,
  InformedConsent
} from '../types/dental';
import {
  ConsentFormState,
  EditableConsentTemplateOverride,
  IMPLANT_GENERAL_CLAUSES,
  IMPLANT_PHASES_GUIDE,
  buildEditableOverrideFromConsent,
  createInitialConsentFormState,
  formatConsentLongSpanishDate,
  resolveEffectiveConsentTemplate,
  sanitizeConsentLines
} from '../utils/consentDocument';
import { exportConsentPdf } from '../utils/consentPdfExport';
import { resolveAssetDataUrl } from '../utils/assetStorage';
import { resolveDoctorCredentials } from '../utils/budgetDocument';
import { EmptyPatientState } from './EmptyPatientState';
import { ClinicLogoMark } from './ClinicLogoMark';
import { CLINIC_BRAND_NAME } from '../utils/clinicBranding';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck,
  FilePlus2,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  X
} from 'lucide-react';

const BUILTIN_CONSENT_BUTTONS: Array<{
  id: ConsentProcedureType;
  label: string;
  group: 'cirugia' | 'general';
}> = [
  { id: 'exodoncia', label: 'Cirugía Oral / Exodoncia', group: 'cirugia' },
  { id: 'terceros_molares', label: 'Terceros Molares (Cordales)', group: 'cirugia' },
  { id: 'implantes', label: 'Implantes Dentales', group: 'cirugia' },
  { id: 'endodoncia', label: 'Endodoncia', group: 'general' },
  { id: 'operatoria', label: 'Operatoria & Resinas', group: 'general' },
  { id: 'blanqueamiento', label: 'Blanqueamiento', group: 'general' },
  { id: 'ortodoncia', label: 'Ortodoncia', group: 'general' }
];

interface CustomTemplateDraft {
  id?: string;
  shortLabel: string;
  group: ConsentTemplateGroup;
  specialtyBadge: string;
  title: string;
  subtitle: string;
  text: string;
  risks: string[];
  defaultDiagnosis: string;
  defaultTreatment: string;
  defaultAlternatives: string;
  defaultBenefits: string;
  additionalNotes: string;
}

const createEmptyCustomDraft = (): CustomTemplateDraft => ({
  shortLabel: '',
  group: 'personalizado',
  specialtyBadge: 'Odontología Especializada',
  title: '',
  subtitle: '',
  text:
    'He sido informado(a) de forma clara, veraz y suficiente sobre el diagnóstico, la naturaleza y objetivos del tratamiento propuesto, alternativas terapéuticas, beneficios esperados y posibles riesgos o complicaciones derivadas del procedimiento.',
  risks: [
    'Dolor, inflamación leve o moderada y molestias transitorias posteriores al procedimiento.',
    'Necesidad de controles clínicos y cumplimiento estricto de las indicaciones postoperatorias.'
  ],
  defaultDiagnosis: '',
  defaultTreatment: '',
  defaultAlternatives: 'Observación clínica o alternativas terapéuticas explicadas durante la consulta.',
  defaultBenefits: 'Recuperación funcional, prevención de complicaciones y armonía bucodental.',
  additionalNotes: ''
});

export const ConsentView: React.FC = () => {
  const {
    selectedPatient,
    selectedPatientId,
    consents,
    saveConsent,
    updateConsent,
    deleteConsent,
    customConsentTemplates,
    saveCustomConsentTemplate,
    deleteCustomConsentTemplate,
    doctors,
    activeDoctor,
    clinicConfig,
    showToast
  } = useDental();

  const [procedureType, setProcedureType] = useState<ConsentProcedureType>('exodoncia');
  const [selectedDoctorName, setSelectedDoctorName] = useState<string>(
    activeDoctor?.name || doctors[0]?.name || clinicConfig.clinicName || 'Odontólogo Tratante'
  );
  const [formState, setFormState] = useState<ConsentFormState>(() =>
    createInitialConsentFormState(
      'exodoncia',
      activeDoctor?.name || doctors[0]?.name || clinicConfig.clinicName || 'Odontólogo Tratante',
      customConsentTemplates
    )
  );
  const [templateOverride, setTemplateOverride] = useState<EditableConsentTemplateOverride | null>(null);
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [newRiskDraft, setNewRiskDraft] = useState('');
  const [newFrequentRiskDraft, setNewFrequentRiskDraft] = useState('');
  const [newComplicationDraft, setNewComplicationDraft] = useState('');
  const [newClauseDraft, setNewClauseDraft] = useState('');

  const [editingConsentId, setEditingConsentId] = useState<string | null>(null);
  const [confirmDeleteConsentId, setConfirmDeleteConsentId] = useState<string | null>(null);
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = useState<string | null>(null);

  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customDraft, setCustomDraft] = useState<CustomTemplateDraft>(() => createEmptyCustomDraft());
  const [modalNewRisk, setModalNewRisk] = useState('');

  const [patientSigned, setPatientSigned] = useState(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const skipNextResetRef = useRef(false);

  const patientConsents = consents.filter((c) => c.patientId === selectedPatientId);
  const currentTemplate = resolveEffectiveConsentTemplate(
    procedureType,
    customConsentTemplates,
    templateOverride
  );
  const resolvedDoctor = resolveDoctorCredentials(selectedDoctorName, doctors);
  const matchedDoctorObj = doctors.find((d) => d.name === resolvedDoctor.name) || activeDoctor || doctors[0];
  const generatedLongDate = formatConsentLongSpanishDate();
  const editingConsentRecord = editingConsentId
    ? consents.find((c) => c.id === editingConsentId) || null
    : null;

  useEffect(() => {
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setFormState(
      createInitialConsentFormState(procedureType, resolvedDoctor.name, customConsentTemplates)
    );
    setTemplateOverride(null);
    setIsEditingContent(false);
    setEditingConsentId(null);
  }, [procedureType, selectedPatientId]);

  // Draw signature onto canvas if loaded from an existing saved consent
  const paintSignatureOnCanvas = (dataUrl: string | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = dataUrl;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0284c7';

    const getPos = (e: MouseEvent | TouchEvent) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    };

    const startDrawing = (e: MouseEvent | TouchEvent) => {
      isDrawingRef.current = true;
      const { x, y } = getPos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
    };

    const draw = (e: MouseEvent | TouchEvent) => {
      if (!isDrawingRef.current) return;
      e.preventDefault();
      const { x, y } = getPos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    };

    const stopDrawing = () => {
      if (isDrawingRef.current) {
        isDrawingRef.current = false;
        setSignatureData(canvas.toDataURL());
      }
    };

    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    window.addEventListener('mouseup', stopDrawing);

    canvas.addEventListener('touchstart', startDrawing, { passive: false });
    canvas.addEventListener('touchmove', draw, { passive: false });
    window.addEventListener('touchend', stopDrawing);

    return () => {
      canvas.removeEventListener('mousedown', startDrawing);
      canvas.removeEventListener('mousemove', draw);
      window.removeEventListener('mouseup', stopDrawing);
      canvas.removeEventListener('touchstart', startDrawing);
      canvas.removeEventListener('touchmove', draw);
      window.removeEventListener('touchend', stopDrawing);
    };
  }, [procedureType, selectedPatientId]);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    setSignatureData(null);
    setPatientSigned(false);
  };

  const handleSelectProcedure = (nextId: ConsentProcedureType) => {
    setProcedureType(nextId);
    setEditingConsentId(null);
    setConfirmDeleteCustomId(null);
    clearSignature();
  };

  const updateOverrideField = <K extends keyof EditableConsentTemplateOverride>(
    key: K,
    value: EditableConsentTemplateOverride[K]
  ) => {
    setTemplateOverride((prev) => ({
      ...(prev || {}),
      [key]: value
    }));
  };

  const handleSaveConsentForm = () => {
    if (!selectedPatient) return;
    if (!signatureData) {
      showToast('Por favor trace la firma del paciente en el recuadro lateral.');
      return;
    }

    const cleanRisks = sanitizeConsentLines(currentTemplate.risks);
    const cleanClauses = sanitizeConsentLines(formState.customClauses);
    const payloadBase: Omit<InformedConsent, 'id' | 'folio'> = {
      patientId: selectedPatientId,
      patientName: selectedPatient.name,
      patientCedula: selectedPatient.cedula,
      patientAge: selectedPatient.age,
      procedureType,
      procedureTitle: currentTemplate.title,
      subtitle: currentTemplate.subtitle || '',
      specialtyBadge: currentTemplate.specialtyBadge,
      content: currentTemplate.text,
      risks: cleanRisks.length > 0 ? cleanRisks : currentTemplate.risks,
      frequentRisks: currentTemplate.frequentRisks ? sanitizeConsentLines(currentTemplate.frequentRisks) : undefined,
      possibleComplications: currentTemplate.possibleComplications
        ? sanitizeConsentLines(currentTemplate.possibleComplications)
        : undefined,
      additionalNotes: formState.additionalNotes.trim(),
      customClauses: cleanClauses,
      customTemplateId: currentTemplate.isCustom ? String(currentTemplate.id) : undefined,
      doctorName: resolvedDoctor.name,
      doctorColegiado: resolvedDoctor.colegiado,
      doctorMpps: resolvedDoctor.mpps,
      signedDate:
        editingConsentRecord?.signedDate ||
        new Date().toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }),
      patientSignature: signatureData,
      isSigned: true,
      diagnosis: formState.diagnosis,
      proposedTreatment: formState.proposedTreatment,
      alternativeTreatments: formState.alternativeTreatments,
      expectedBenefits: formState.expectedBenefits,
      consentDecision: formState.consentDecision,
      representativeName: formState.representativeName,
      witnessName: formState.witnessName,
      anesthesiaModality: formState.anesthesiaModality,
      imagingStudies: formState.imagingStudies,
      prosthodontistName: formState.prosthodontistName,
      implantIdentification: formState.implantIdentification
    };

    if (editingConsentRecord) {
      updateConsent({
        ...editingConsentRecord,
        ...payloadBase
      });
      setEditingConsentId(null);
    } else {
      saveConsent(payloadBase);
    }

    setPatientSigned(true);
  };

  const handleLoadSavedConsentForEdit = async (saved: InformedConsent) => {
    const targetType = saved.customTemplateId || saved.procedureType;
    const restoredOverride = buildEditableOverrideFromConsent(saved, customConsentTemplates);
    const savedDocCreds = resolveDoctorCredentials(saved.doctorName, doctors, {
      colegiado: saved.doctorColegiado,
      mpps: saved.doctorMpps
    });

    skipNextResetRef.current = targetType !== procedureType;
    setProcedureType(targetType);
    setSelectedDoctorName(savedDocCreds.name);
    setTemplateOverride(restoredOverride);
    setFormState({
      ...createInitialConsentFormState(targetType, savedDocCreds.name, customConsentTemplates),
      diagnosis: saved.diagnosis || '',
      proposedTreatment: saved.proposedTreatment || '',
      alternativeTreatments: saved.alternativeTreatments || '',
      expectedBenefits: saved.expectedBenefits || '',
      additionalNotes: saved.additionalNotes || '',
      customClauses: saved.customClauses ? [...saved.customClauses] : [],
      consentDecision: saved.consentDecision || 'consiento',
      representativeName: saved.representativeName || '',
      witnessName: saved.witnessName || '',
      anesthesiaModality: saved.anesthesiaModality || 'local',
      imagingStudies: saved.imagingStudies || { panoramica: true, periapical: false, cbctTac: false },
      prosthodontistName: saved.prosthodontistName || savedDocCreds.name,
      implantIdentification: saved.implantIdentification || ''
    });
    setEditingConsentId(saved.id);
    setIsEditingContent(true);
    setPatientSigned(false);
    // La firma está en MinIO: se trae solo a la vista de edición, nunca al estado
    // persistido (así no se vuelve a subir como archivo nuevo).
    const editableSignature = await resolveAssetDataUrl(saved.patientSignature);
    setSignatureData(editableSignature || null);
    setTimeout(() => paintSignatureOnCanvas(editableSignature || null), 40);
    showToast(`Cargado ${saved.folio} para editar y agregar información`);
  };

  const handleCancelEditingSaved = () => {
    setEditingConsentId(null);
    setTemplateOverride(null);
    setIsEditingContent(false);
    setFormState(
      createInitialConsentFormState(procedureType, resolvedDoctor.name, customConsentTemplates)
    );
    clearSignature();
  };

  const handleDownloadCurrentPdf = async () => {
    if (!selectedPatient) return;
    const signatureForPdf = await resolveAssetDataUrl(signatureData);
    const filename = exportConsentPdf({
      folio: editingConsentRecord?.folio,
      procedureType,
      patient: selectedPatient,
      doctor: {
        name: resolvedDoctor.name,
        colegiado: resolvedDoctor.colegiado,
        mpps: resolvedDoctor.mpps,
        phone: matchedDoctorObj?.phone || clinicConfig.phone,
        email: matchedDoctorObj?.email || clinicConfig.email
      },
      formState,
      clinicConfig,
      signatureDataUrl: signatureForPdf,
      generatedDateText: editingConsentRecord?.signedDate || generatedLongDate,
      templateOverride,
      customTemplates: customConsentTemplates
    });
    showToast(`PDF generado: ${filename}`);
  };

  const handleDownloadSavedPdf = async (saved: InformedConsent) => {
    if (!selectedPatient) return;
    const savedDocCreds = resolveDoctorCredentials(saved.doctorName, doctors, {
      colegiado: saved.doctorColegiado,
      mpps: saved.doctorMpps
    });
    const savedDocObj = doctors.find((d) => d.name === savedDocCreds.name) || matchedDoctorObj;
    const savedForm: ConsentFormState = {
      ...createInitialConsentFormState(
        saved.customTemplateId || saved.procedureType,
        savedDocCreds.name,
        customConsentTemplates
      ),
      diagnosis: saved.diagnosis || '',
      proposedTreatment: saved.proposedTreatment || '',
      alternativeTreatments: saved.alternativeTreatments || '',
      expectedBenefits: saved.expectedBenefits || '',
      additionalNotes: saved.additionalNotes || '',
      customClauses: saved.customClauses ? [...saved.customClauses] : [],
      consentDecision: saved.consentDecision || 'consiento',
      representativeName: saved.representativeName || '',
      witnessName: saved.witnessName || '',
      anesthesiaModality: saved.anesthesiaModality || 'local',
      imagingStudies: saved.imagingStudies || { panoramica: true, periapical: false, cbctTac: false },
      prosthodontistName: saved.prosthodontistName || savedDocCreds.name,
      implantIdentification: saved.implantIdentification || ''
    };
    const savedOverride = buildEditableOverrideFromConsent(saved, customConsentTemplates);
    // La firma vive en MinIO: se materializa solo para incrustarla en el PDF.
    const savedSignature = await resolveAssetDataUrl(saved.patientSignature);
    const filename = exportConsentPdf({
      folio: saved.folio,
      procedureType: saved.customTemplateId || saved.procedureType,
      patient: selectedPatient,
      doctor: {
        name: savedDocCreds.name,
        colegiado: savedDocCreds.colegiado,
        mpps: savedDocCreds.mpps,
        phone: savedDocObj?.phone || clinicConfig.phone,
        email: savedDocObj?.email || clinicConfig.email
      },
      formState: savedForm,
      clinicConfig,
      signatureDataUrl: savedSignature,
      generatedDateText: saved.signedDate,
      templateOverride: savedOverride,
      customTemplates: customConsentTemplates
    });
    showToast(`PDF descargado: ${filename}`);
  };

  const openNewCustomConsentModal = () => {
    setCustomDraft(createEmptyCustomDraft());
    setModalNewRisk('');
    setShowCustomModal(true);
  };

  const openEditCustomConsentModal = (tpl: CustomConsentTemplate) => {
    setCustomDraft({
      id: tpl.id,
      shortLabel: tpl.shortLabel,
      group: tpl.group,
      specialtyBadge: tpl.specialtyBadge,
      title: tpl.title,
      subtitle: tpl.subtitle || '',
      text: tpl.text,
      risks: tpl.risks.length > 0 ? [...tpl.risks] : [''],
      defaultDiagnosis: tpl.defaultDiagnosis,
      defaultTreatment: tpl.defaultTreatment,
      defaultAlternatives: tpl.defaultAlternatives,
      defaultBenefits: tpl.defaultBenefits,
      additionalNotes: tpl.additionalNotes || ''
    });
    setModalNewRisk('');
    setShowCustomModal(true);
  };

  const handleSaveCurrentAsCustomTemplate = () => {
    if (currentTemplate.isCustom) {
      const saved = saveCustomConsentTemplate({
        id: String(currentTemplate.id),
        shortLabel: currentTemplate.shortLabel,
        group: currentTemplate.group || 'personalizado',
        specialtyBadge: currentTemplate.specialtyBadge,
        title: currentTemplate.title,
        subtitle: currentTemplate.subtitle || '',
        text: currentTemplate.text,
        risks: currentTemplate.risks,
        defaultDiagnosis: formState.diagnosis,
        defaultTreatment: formState.proposedTreatment,
        defaultAlternatives: formState.alternativeTreatments,
        defaultBenefits: formState.expectedBenefits,
        additionalNotes: formState.additionalNotes
      });
      setTemplateOverride(null);
      setIsEditingContent(false);
      setProcedureType(saved.id);
      return;
    }

    setCustomDraft({
      shortLabel: `${currentTemplate.shortLabel} (Personalizado)`,
      group: 'personalizado',
      specialtyBadge: currentTemplate.specialtyBadge,
      title: currentTemplate.title,
      subtitle: currentTemplate.subtitle || '',
      text: currentTemplate.text,
      risks:
        currentTemplate.risks.length > 0
          ? [...currentTemplate.risks]
          : currentTemplate.frequentRisks || [],
      defaultDiagnosis: formState.diagnosis,
      defaultTreatment: formState.proposedTreatment,
      defaultAlternatives: formState.alternativeTreatments,
      defaultBenefits: formState.expectedBenefits,
      additionalNotes: formState.additionalNotes
    });
    setModalNewRisk('');
    setShowCustomModal(true);
  };

  const handleSubmitCustomModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDraft.shortLabel.trim()) {
      showToast('Escribe un nombre corto para identificar el consentimiento personalizado.');
      return;
    }
    const saved = saveCustomConsentTemplate({
      id: customDraft.id,
      shortLabel: customDraft.shortLabel,
      group: customDraft.group,
      specialtyBadge: customDraft.specialtyBadge,
      title: customDraft.title,
      subtitle: customDraft.subtitle,
      text: customDraft.text,
      risks: customDraft.risks,
      defaultDiagnosis: customDraft.defaultDiagnosis,
      defaultTreatment: customDraft.defaultTreatment,
      defaultAlternatives: customDraft.defaultAlternatives,
      defaultBenefits: customDraft.defaultBenefits,
      additionalNotes: customDraft.additionalNotes
    });
    setShowCustomModal(false);
    setTemplateOverride(null);
    setIsEditingContent(false);
    setEditingConsentId(null);
    setProcedureType(saved.id);
    setFormState(createInitialConsentFormState(saved.id, resolvedDoctor.name, [saved, ...customConsentTemplates]));
  };

  const handleAddClause = () => {
    const clean = newClauseDraft.trim();
    if (!clean) return;
    setFormState((prev) => ({
      ...prev,
      customClauses: [...prev.customClauses, clean]
    }));
    setNewClauseDraft('');
  };

  if (!selectedPatient) {
    return <EmptyPatientState moduleName="Consentimientos Informados" />;
  }

  const customCirugia = customConsentTemplates.filter((c) => c.group === 'cirugia');
  const customGeneral = customConsentTemplates.filter((c) => c.group === 'general');
  const customPersonal = customConsentTemplates.filter((c) => c.group === 'personalizado');

  const renderCustomButton = (tpl: CustomConsentTemplate) => {
    const isActive = procedureType === tpl.id;
    const isConfirmDelete = confirmDeleteCustomId === tpl.id;
    return (
      <div
        key={tpl.id}
        className={`inline-flex items-center rounded-lg border transition ${
          isActive
            ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
            : 'bg-pink-50/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-pink-200 dark:border-slate-700 hover:bg-pink-100/70'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectProcedure(tpl.id)}
          className="px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
        >
          <Sparkles className="w-3 h-3 shrink-0" />
          <span>{tpl.shortLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => openEditCustomConsentModal(tpl)}
          title="Editar plantilla personalizada"
          className={`p-1.5 rounded-r hover:opacity-80 ${
            isActive ? 'text-white/90 hover:text-white' : 'text-slate-500 hover:text-sky-600'
          }`}
        >
          <Edit3 className="w-3 h-3" />
        </button>
        {isConfirmDelete ? (
          <button
            type="button"
            onClick={() => {
              deleteCustomConsentTemplate(tpl.id);
              setConfirmDeleteCustomId(null);
              if (procedureType === tpl.id) {
                handleSelectProcedure('exodoncia');
              }
            }}
            className="px-2 py-1 text-[10px] font-bold bg-rose-600 text-white rounded-r-md"
          >
            Confirmar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDeleteCustomId(tpl.id)}
            title="Eliminar plantilla personalizada"
            className={`p-1.5 pr-2 rounded-r hover:opacity-80 ${
              isActive ? 'text-white/80 hover:text-rose-200' : 'text-slate-400 hover:text-rose-600'
            }`}
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-sky-600" />
            <span>Consentimientos Informados · Cirugía, Implantes & Especialidades</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            <span>
              Paciente: <strong className="text-slate-800 dark:text-slate-200">{selectedPatient.name}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>C.I.: {selectedPatient.cedula}</span>
            <span aria-hidden="true">·</span>
            <span>Edad: {selectedPatient.age} años</span>
            <span aria-hidden="true">·</span>
            <span className="text-sky-600 dark:text-sky-400 font-semibold">
              {resolvedDoctor.name} ({resolvedDoctor.colegiado} · {resolvedDoctor.mpps})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewCustomConsentModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-sky-700 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 rounded-lg transition"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>+ Consentimiento Personalizado</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCurrentPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs transition"
          >
            <Download className="w-4 h-4" />
            <span>Descargar PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 rounded-lg transition"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Format Switcher + Doctor Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-sky-700 dark:text-sky-300 uppercase tracking-wide mr-1">
              Cirugía e Implantes:
            </span>
            {BUILTIN_CONSENT_BUTTONS.filter((b) => b.group === 'cirugia').map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectProcedure(t.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                  procedureType === t.id
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800 hover:bg-sky-100'
                }`}
              >
                {t.label}
              </button>
            ))}
            {customCirugia.map(renderCustomButton)}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Stethoscope className="w-4 h-4 text-sky-600" />
            <label className="font-semibold text-slate-600 dark:text-slate-300">Profesional:</label>
            <select
              value={resolvedDoctor.name}
              onChange={(e) => setSelectedDoctorName(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              {doctors.length === 0 ? (
                <option value={resolvedDoctor.name}>
                  {resolvedDoctor.name} (Sin doctores registrados)
                </option>
              ) : (
                doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name} ({d.colegiado} · {d.mpps})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Otras Especialidades:
          </span>
          {BUILTIN_CONSENT_BUTTONS.filter((b) => b.group === 'general').map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectProcedure(t.id)}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition ${
                procedureType === t.id
                  ? 'bg-slate-800 dark:bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
          {customGeneral.map(renderCustomButton)}
        </div>

        {/* Custom Consents Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-pink-700 dark:text-pink-300 mr-1 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Personalizados:</span>
            </span>
            {customPersonal.length === 0 ? (
              <span className="text-[11px] text-slate-400 italic">
                Aún no hay consentimientos personalizados. Crea uno con el botón "+ Agregar Personalizado".
              </span>
            ) : (
              customPersonal.map(renderCustomButton)
            )}
          </div>

          <button
            type="button"
            onClick={openNewCustomConsentModal}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-pink-700 dark:text-pink-200 bg-pink-50 dark:bg-pink-950/30 border border-pink-200 dark:border-pink-800 rounded-lg hover:bg-pink-100 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar Personalizado</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Legal Document + Signature Pad */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Printable Official Document */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 print-area shadow-xs text-xs space-y-5">
          {/* Edit Document Content Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditingContent((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition ${
                  isEditingContent
                    ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isEditingContent ? 'Cerrar Editor de Texto' : 'Editar texto, riesgos y contenido'}</span>
              </button>

              {(templateOverride || isEditingContent) && (
                <button
                  type="button"
                  onClick={handleSaveCurrentAsCustomTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>
                    {currentTemplate.isCustom
                      ? 'Actualizar plantilla personalizada'
                      : 'Guardar como plantilla personalizada'}
                  </span>
                </button>
              )}

              {templateOverride && (
                <button
                  type="button"
                  onClick={() => setTemplateOverride(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-rose-600 transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar original</span>
                </button>
              )}
            </div>

            {editingConsentRecord && (
              <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-lg">
                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  Editando {editingConsentRecord.folio}
                </span>
                <button
                  type="button"
                  onClick={handleCancelEditingSaved}
                  className="text-[11px] font-bold text-rose-600 hover:underline flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  <span>Cancelar</span>
                </button>
              </div>
            )}
          </div>

          {/* Inline Content Editor Panel */}
          {isEditingContent && (
            <div className="no-print p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wide flex items-center gap-1.5">
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edición de Contenido del Consentimiento</span>
                </h4>
                <span className="text-[10.5px] text-amber-700 dark:text-amber-300">
                  Todos los cambios se reflejan en pantalla, impresión y PDF
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                    Título del Documento:
                  </span>
                  <input
                    type="text"
                    value={currentTemplate.title}
                    onChange={(e) => updateOverrideField('title', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                    Especialidad / Encabezado:
                  </span>
                  <input
                    type="text"
                    value={currentTemplate.specialtyBadge}
                    onChange={(e) => updateOverrideField('specialtyBadge', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                  Subtítulo (opcional):
                </span>
                <input
                  type="text"
                  value={currentTemplate.subtitle || ''}
                  onChange={(e) => updateOverrideField('subtitle', e.target.value)}
                  placeholder="Descripción breve bajo el título"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                  Texto Principal / Declaración del Procedimiento:
                </span>
                <textarea
                  rows={4}
                  value={currentTemplate.text}
                  onChange={(e) => updateOverrideField('text', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs leading-relaxed"
                />
              </label>

              {procedureType === 'terceros_molares' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                      Riesgos frecuentes o esperables:
                    </span>
                    <div className="space-y-1.5">
                      {(currentTemplate.frequentRisks || []).map((item, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={item}
                            onChange={(e) => {
                              const next = [...(currentTemplate.frequentRisks || [])];
                              next[idx] = e.target.value;
                              updateOverrideField('frequentRisks', next);
                            }}
                            className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (currentTemplate.frequentRisks || []).filter((_, i) => i !== idx);
                              updateOverrideField('frequentRisks', next);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Quitar riesgo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newFrequentRiskDraft}
                          onChange={(e) => setNewFrequentRiskDraft(e.target.value)}
                          placeholder="Nuevo riesgo frecuente..."
                          className="flex-1 px-2 py-1 rounded border border-dashed border-amber-400 bg-white dark:bg-slate-900 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newFrequentRiskDraft.trim()) return;
                            updateOverrideField('frequentRisks', [
                              ...(currentTemplate.frequentRisks || []),
                              newFrequentRiskDraft.trim()
                            ]);
                            setNewFrequentRiskDraft('');
                          }}
                          className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] font-bold"
                        >
                          + Agregar
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                      Complicaciones posibles:
                    </span>
                    <div className="space-y-1.5">
                      {(currentTemplate.possibleComplications || []).map((item, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={item}
                            onChange={(e) => {
                              const next = [...(currentTemplate.possibleComplications || [])];
                              next[idx] = e.target.value;
                              updateOverrideField('possibleComplications', next);
                            }}
                            className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (currentTemplate.possibleComplications || []).filter((_, i) => i !== idx);
                              updateOverrideField('possibleComplications', next);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Quitar complicación"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newComplicationDraft}
                          onChange={(e) => setNewComplicationDraft(e.target.value)}
                          placeholder="Nueva complicación posible..."
                          className="flex-1 px-2 py-1 rounded border border-dashed border-rose-400 bg-white dark:bg-slate-900 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newComplicationDraft.trim()) return;
                            updateOverrideField('possibleComplications', [
                              ...(currentTemplate.possibleComplications || []),
                              newComplicationDraft.trim()
                            ]);
                            setNewComplicationDraft('');
                          }}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                        >
                          + Agregar
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                    Lista de Riesgos y Posibles Complicaciones:
                  </span>
                  <div className="space-y-1.5">
                    {currentTemplate.risks.map((risk, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={risk}
                          onChange={(e) => {
                            const next = [...currentTemplate.risks];
                            next[idx] = e.target.value;
                            updateOverrideField('risks', next);
                          }}
                          className="flex-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = currentTemplate.risks.filter((_, i) => i !== idx);
                            updateOverrideField('risks', next);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Eliminar riesgo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newRiskDraft}
                        onChange={(e) => setNewRiskDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!newRiskDraft.trim()) return;
                            updateOverrideField('risks', [...currentTemplate.risks, newRiskDraft.trim()]);
                            setNewRiskDraft('');
                          }
                        }}
                        placeholder="Agregar nuevo riesgo o complicación..."
                        className="flex-1 px-2.5 py-1 rounded border border-dashed border-amber-400 bg-white dark:bg-slate-900 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newRiskDraft.trim()) return;
                          updateOverrideField('risks', [...currentTemplate.risks, newRiskDraft.trim()]);
                          setNewRiskDraft('');
                        }}
                        className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-500"
                      >
                        + Agregar riesgo
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Official Clinic Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3.5">
              <ClinicLogoMark
                logoUrl={clinicConfig.logoUrl}
                clinicName={clinicConfig.clinicName || CLINIC_BRAND_NAME}
                className="w-24 h-16 rounded-xl"
              />
              <div>
                <div className="text-base font-black tracking-wide text-slate-800 dark:text-slate-100 leading-none uppercase">
                  {clinicConfig.clinicName || CLINIC_BRAND_NAME}
                </div>
                <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase mt-1">
                  CLÍNICA ODONTOLÓGICA · RIF: {clinicConfig.rif}
                </div>
                <div className="text-[10px] font-semibold text-sky-700 dark:text-sky-400 mt-1">
                  {currentTemplate.specialtyBadge}
                </div>
              </div>
            </div>

            <div className="text-right">
              <ShieldCheck className="w-7 h-7 text-sky-600 ml-auto opacity-85" />
              <div className="text-[11px] font-mono text-slate-500 mt-1">
                {editingConsentRecord?.signedDate || generatedLongDate}
              </div>
              {editingConsentRecord && (
                <div className="text-[10px] font-mono font-bold text-amber-600 mt-0.5">
                  Folio: {editingConsentRecord.folio}
                </div>
              )}
            </div>
          </div>

          <div className="text-center space-y-1">
            <h3 className="text-base sm:text-lg font-black text-slate-950 dark:text-white tracking-tight uppercase">
              {currentTemplate.title}
            </h3>
            {currentTemplate.subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{currentTemplate.subtitle}</p>
            )}
          </div>

          {/* Patient Medical Alerts if present */}
          {(selectedPatient.allergies.length > 0 || selectedPatient.systemicConditions.length > 0) && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug">
                <strong>Alerta Médica de Historia Clínica:</strong>{' '}
                Alergias: <span className="font-semibold">{selectedPatient.allergies.join(', ') || 'Niega'}</span> ·{' '}
                Condiciones sistémicas:{' '}
                <span className="font-semibold">{selectedPatient.systemicConditions.join(', ') || 'Niega'}</span>
              </div>
            </div>
          )}

          {/* TEMPLATE 1: TERCEROS MOLARES (CORDALES) - 11 Secciones */}
          {procedureType === 'terceros_molares' && (
            <div className="space-y-4 text-slate-800 dark:text-slate-200 leading-relaxed">
              {/* 1) Identificación */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                <h4 className="font-bold text-slate-900 dark:text-white">1) Identificación del paciente</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-medium">
                  <div>Nombre: <strong className="uppercase">{selectedPatient.name}</strong></div>
                  <div>C.I.: <strong className="font-mono">{selectedPatient.cedula}</strong></div>
                  <div>Edad: <strong>{selectedPatient.age} años</strong></div>
                </div>
                <div className="pt-1 no-print">
                  <label className="text-[11px] text-slate-500 flex items-center gap-2">
                    <span>Representante legal / familiar (si aplica):</span>
                    <input
                      type="text"
                      value={formState.representativeName}
                      onChange={(e) => setFormState((prev) => ({ ...prev, representativeName: e.target.value }))}
                      placeholder="Nombre completo del representante (opcional)"
                      className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </label>
                </div>
              </div>

              {/* 2) Diagnóstico */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-white">2) Diagnóstico e indicación</h4>
                <textarea
                  rows={2}
                  value={formState.diagnosis}
                  onChange={(e) => setFormState((prev) => ({ ...prev, diagnosis: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </div>

              {/* 3) Procedimiento propuesto */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-white">3) Procedimiento propuesto</h4>
                <p className="text-slate-600 dark:text-slate-300">{currentTemplate.text}</p>
              </div>

              {/* 4) Anestesia / sedación */}
              <div className="space-y-2 p-3.5 rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20">
                <h4 className="font-bold text-slate-900 dark:text-white">4) Anestesia / sedación</h4>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Modalidad prevista:</div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="anesthesiaModality"
                      checked={formState.anesthesiaModality === 'local'}
                      onChange={() => setFormState((prev) => ({ ...prev, anesthesiaModality: 'local' }))}
                      className="text-sky-600"
                    />
                    <span>Anestesia local</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="anesthesiaModality"
                      checked={formState.anesthesiaModality === 'local_sedacion'}
                      onChange={() => setFormState((prev) => ({ ...prev, anesthesiaModality: 'local_sedacion' }))}
                      className="text-sky-600"
                    />
                    <span>Anestesia local + sedación (oral / inhalatoria / endovenosa)</span>
                  </label>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  He sido informado(a) de los riesgos propios de la anestesia/sedación y de la necesidad de informar antecedentes, alergias y medicación habitual.
                </p>
              </div>

              {/* 5) Beneficios esperados */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-white">5) Beneficios esperados</h4>
                <textarea
                  rows={2}
                  value={formState.expectedBenefits}
                  onChange={(e) => setFormState((prev) => ({ ...prev, expectedBenefits: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </div>

              {/* 6) Riesgos y complicaciones */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>6) Riesgos, efectos secundarios y posibles complicaciones</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-1">
                    <div className="font-bold text-[11px] text-amber-900 dark:text-amber-300">Frecuentes o esperables:</div>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                      {currentTemplate.frequentRisks?.map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 space-y-1">
                    <div className="font-bold text-[11px] text-rose-900 dark:text-rose-300">Complicaciones posibles:</div>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                      {currentTemplate.possibleComplications?.map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>
                </div>
              </div>

              {/* 7) Estudios y planificación */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white">7) Estudios y planificación</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">Se me ha explicado que el profesional puede requerir:</p>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={formState.imagingStudies.panoramica}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          imagingStudies: { ...prev.imagingStudies, panoramica: e.target.checked }
                        }))
                      }
                      className="rounded text-sky-600"
                    />
                    <span>Radiografía panorámica</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={formState.imagingStudies.periapical}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          imagingStudies: { ...prev.imagingStudies, periapical: e.target.checked }
                        }))
                      }
                      className="rounded text-sky-600"
                    />
                    <span>Periapical</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={formState.imagingStudies.cbctTac}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          imagingStudies: { ...prev.imagingStudies, cbctTac: e.target.checked }
                        }))
                      }
                      className="rounded text-sky-600"
                    />
                    <span>CBCT / TAC</span>
                  </label>
                </div>
                <p className="text-[11px] text-slate-500">
                  Los hallazgos intraoperatorios pueden modificar la técnica quirúrgica para asegurar resultados y control de riesgos.
                </p>
              </div>

              {/* 8) Alternativas */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-white">8) Alternativas al tratamiento</h4>
                <textarea
                  rows={2}
                  value={formState.alternativeTreatments}
                  onChange={(e) => setFormState((prev) => ({ ...prev, alternativeTreatments: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </div>

              {/* 9) Medicación, indicaciones y controles */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-white">9) Medicación, indicaciones y controles</h4>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                  <li>Pueden indicarse analgésicos, antiinflamatorios, antibióticos y/o enjuagues; debo cumplir medidas de higiene, dieta blanda, reposo relativo, frío local y controles.</li>
                  <li><strong>No fumar y no consumir alcohol</strong> en el postoperatorio inmediato (reduce la cicatrización).</li>
                  <li>Informar de inmediato: fiebre, sangrado persistente, dolor incontrolable, mal olor intenso, dificultad respiratoria, empeoramiento progresivo o alteración sensitiva marcada.</li>
                </ul>
              </div>

              {/* 10) Declaración del paciente */}
              <div className="p-3.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 space-y-1">
                <h4 className="font-bold text-emerald-900 dark:text-emerald-300">10) Declaración del paciente</h4>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-emerald-900 dark:text-emerald-200">
                  <li>He leído o se me ha explicado este documento en lenguaje comprensible y mis preguntas fueron respondidas.</li>
                  <li>Entiendo beneficios, riesgos, alternativas y posibles complicaciones; otorgo mi consentimiento libre y voluntario para la odontectomía indicada.</li>
                  <li>Entiendo que la odontología no garantiza resultados absolutos y pueden surgir situaciones imprevistas.</li>
                </ul>
              </div>
            </div>
          )}

          {/* TEMPLATE 2: IMPLANTES DENTALES (Fases I, II y III + Etiquetas) */}
          {procedureType === 'implantes' && (
            <div className="space-y-4 text-slate-800 dark:text-slate-200 leading-relaxed">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                Yo, <strong className="uppercase">{selectedPatient.name}</strong>, titular de la Cédula de Identidad{' '}
                <strong className="font-mono">{selectedPatient.cedula}</strong>, declaro que me han informado y doy mi consentimiento para el tratamiento implantológico descrito a continuación:
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Diagnóstico e indicación implantológica:</label>
                <input
                  type="text"
                  value={formState.diagnosis}
                  onChange={(e) => setFormState((prev) => ({ ...prev, diagnosis: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-2 text-[11.5px] text-slate-700 dark:text-slate-300">
                <p>
                  <strong>1.</strong> {currentTemplate.text}
                </p>
                <p className="font-bold text-slate-900 dark:text-white">
                  2. Luego de la evaluación, diagnóstico y plan de tratamiento, el proceso comprende tres fases principales:
                </p>
              </div>

              <div className="space-y-2.5">
                {IMPLANT_PHASES_GUIDE.map((item) => (
                  <div
                    key={item.phase}
                    className="p-3 rounded-lg bg-sky-50/60 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-900 space-y-1"
                  >
                    <div className="font-bold text-sky-800 dark:text-sky-300 text-xs">{item.phase}</div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <label className="text-[11px] space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                    Especialista encargado de la Fase Protésica (Dr.):
                  </span>
                  <input
                    type="text"
                    value={formState.prosthodontistName}
                    onChange={(e) => setFormState((prev) => ({ ...prev, prosthodontistName: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium"
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                    Etiquetas / Marca / Lote / Pieza de Implantes:
                  </span>
                  <input
                    type="text"
                    value={formState.implantIdentification}
                    onChange={(e) => setFormState((prev) => ({ ...prev, implantIdentification: e.target.value }))}
                    placeholder="Ej. Pz 36 · Implante 4.0x10mm Lote..."
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </label>
              </div>

              <div className="space-y-1.5 text-[11.5px] text-slate-700 dark:text-slate-300">
                {IMPLANT_GENERAL_CLAUSES.map((clause, idx) => (
                  <p key={idx}>{clause}</p>
                ))}
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Riesgos y consideraciones específicas</span>
                </h4>
                <div className="bg-amber-50/60 dark:bg-amber-950/20 p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 space-y-1">
                  {currentTemplate.risks.map((risk, i) => (
                    <div key={i} className="flex items-start gap-2 text-amber-900 dark:text-amber-300 text-[11px]">
                      <span className="font-bold">•</span>
                      <span>{risk}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                En caso de dudas o molestias puede comunicarse al{' '}
                <span className="font-mono">{matchedDoctorObj?.phone || clinicConfig.phone}</span> y{' '}
                <span className="font-mono uppercase">{matchedDoctorObj?.email || clinicConfig.email}</span>.
              </div>
            </div>
          )}

          {/* TEMPLATE 3: EXODONCIA GENERAL, ESPECIALIDADES & CONSENTIMIENTOS PERSONALIZADOS */}
          {procedureType !== 'terceros_molares' && procedureType !== 'implantes' && (
            <div className="space-y-4 text-slate-800 dark:text-slate-200 leading-relaxed">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <p>
                  <strong>YO, <span className="uppercase">{selectedPatient.name}</span></strong>, PORTADOR(A) DE LA{' '}
                  <strong>C.I. NRO. <span className="font-mono">{selectedPatient.cedula}</span></strong>
                  {formState.representativeName.trim() ? (
                    <span>, como representante legal o familiar de <strong>{formState.representativeName.trim()}</strong></span>
                  ) : null}
                  , declaro lo siguiente:
                </p>
                <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line">{currentTemplate.text}</p>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Representante legal o familiar (si aplica):
                  </span>
                  <input
                    type="text"
                    value={formState.representativeName}
                    onChange={(e) => setFormState((prev) => ({ ...prev, representativeName: e.target.value }))}
                    placeholder="Dejar en blanco si firma el propio paciente titular"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-[11px]">Diagnóstico(s):</span>
                  <input
                    type="text"
                    value={formState.diagnosis}
                    onChange={(e) => setFormState((prev) => ({ ...prev, diagnosis: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-[11px]">Tratamiento(s) por realizar:</span>
                  <input
                    type="text"
                    value={formState.proposedTreatment}
                    onChange={(e) => setFormState((prev) => ({ ...prev, proposedTreatment: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Tratamientos Alternativos (en caso que aplique):
                  </span>
                  <input
                    type="text"
                    value={formState.alternativeTreatments}
                    onChange={(e) => setFormState((prev) => ({ ...prev, alternativeTreatments: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Beneficios esperados con el tratamiento por realizar:
                  </span>
                  <textarea
                    rows={2}
                    value={formState.expectedBenefits}
                    onChange={(e) => setFormState((prev) => ({ ...prev, expectedBenefits: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Riesgos, Molestias y Posibles Complicaciones</span>
                </h4>
                <div className="bg-amber-50/60 dark:bg-amber-950/20 p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 space-y-1">
                  {currentTemplate.risks.map((risk, i) => (
                    <div key={i} className="flex items-start gap-2 text-amber-900 dark:text-amber-300 text-[11px]">
                      <span className="font-bold">•</span>
                      <span>{risk}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Decision Clause */}
              <div className="p-3.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20 space-y-2.5">
                <p className="text-[11.5px]">
                  Me siento libre, sin coacción ni manipulación, para decidir de acuerdo con mis valores e intereses y me declaro competente para tomar las decisiones que correspondan. En tal sentido:
                </p>
                <div className="flex flex-wrap gap-4 font-bold">
                  <label className="flex items-center gap-2 cursor-pointer text-emerald-700 dark:text-emerald-300">
                    <input
                      type="radio"
                      name="consentDecision"
                      checked={formState.consentDecision === 'consiento'}
                      onChange={() => setFormState((prev) => ({ ...prev, consentDecision: 'consiento' }))}
                      className="text-emerald-600"
                    />
                    <span>DOY MI CONSENTIMIENTO AL FACULTATIVO</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-300">
                    <input
                      type="radio"
                      name="consentDecision"
                      checked={formState.consentDecision === 'no_consiento'}
                      onChange={() => setFormState((prev) => ({ ...prev, consentDecision: 'no_consiento' }))}
                      className="text-rose-600"
                    />
                    <span>NO CONSIENTO</span>
                  </label>
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Con el buen entendido de que puedo retirar este consentimiento por escrito cuando así lo desee, sin represalia ni penalidad alguna.
                </p>
              </div>
            </div>
          )}

          {/* Información / Cláusulas Adicionales (Siempre visible y editable en cualquier formato) */}
          <div className="p-4 rounded-xl bg-sky-50/40 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-900 space-y-3">
            <h4 className="font-bold text-sky-900 dark:text-sky-200 text-xs flex items-center gap-1.5">
              <FilePlus2 className="w-4 h-4 text-sky-600" />
              <span>Información, Cláusulas y Observaciones Adicionales</span>
            </h4>

            {formState.customClauses.length > 0 && (
              <ul className="space-y-1.5">
                {formState.customClauses.map((clause, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-2 text-[11.5px] text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 rounded-lg border border-sky-100 dark:border-slate-800"
                  >
                    <div className="flex items-start gap-2">
                      <span className="font-bold text-sky-600">•</span>
                      <span>{clause}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) => ({
                          ...prev,
                          customClauses: prev.customClauses.filter((_, i) => i !== idx)
                        }))
                      }
                      className="no-print text-slate-400 hover:text-rose-600 p-0.5"
                      title="Quitar cláusula"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="no-print flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newClauseDraft}
                onChange={(e) => setNewClauseDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddClause();
                  }
                }}
                placeholder="Ej. El paciente autoriza toma fotográfica clínica de control evolutivo..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <button
                type="button"
                onClick={handleAddClause}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar cláusula</span>
              </button>
            </div>

            <label className="space-y-1 block">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
                Notas o información adicional específica del caso (se incluye en el PDF):
              </span>
              <textarea
                rows={2}
                value={formState.additionalNotes}
                onChange={(e) => setFormState((prev) => ({ ...prev, additionalNotes: e.target.value }))}
                placeholder="Agregue aquí detalles adicionales: piezas dentales, aclaratorias de presupuesto, indicaciones particulares o acuerdos con el paciente..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-sky-500"
              />
            </label>
          </div>

          {/* Optional Witness Name + Signature Zone */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="no-print">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <span>Nombre del Testigo (opcional):</span>
                <input
                  type="text"
                  value={formState.witnessName}
                  onChange={(e) => setFormState((prev) => ({ ...prev, witnessName: e.target.value }))}
                  placeholder="Nombre completo del testigo si aplica"
                  className="flex-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
              {/* Doctor Signature */}
              <div className="text-center p-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                <div className="h-16 flex items-center justify-center italic text-sky-700 dark:text-sky-400 text-sm font-bold">
                  {resolvedDoctor.name}
                </div>
                <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                  {resolvedDoctor.name}
                </div>
                <div className="text-[10px] font-mono text-sky-700 dark:text-sky-300 font-semibold">
                  {resolvedDoctor.colegiado} · {resolvedDoctor.mpps}
                </div>
              </div>

              {/* Patient Signature Display */}
              <div className="text-center p-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                <div className="h-16 flex items-center justify-center">
                  {signatureData ? (
                    <img src={signatureData} alt="Firma del paciente" className="max-h-14 object-contain" />
                  ) : (
                    <span className="text-slate-400 text-[11px] italic">
                      Pendiente de firma en el panel lateral →
                    </span>
                  )}
                </div>
                <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 uppercase">
                  {selectedPatient.name}
                </div>
                <div className="text-[10px] text-slate-400">
                  Firma del Paciente o Representante Legal (C.I.: {selectedPatient.cedula})
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Signature Pad + Saved Consents */}
        <div className="lg:col-span-4 space-y-6 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <PenTool className="w-4 h-4 text-sky-600" />
                <span>Panel de Firma Digital</span>
              </h3>
              <button
                type="button"
                onClick={clearSignature}
                className="text-xs text-slate-400 hover:text-red-500 transition flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Indique al paciente que trace su firma en el recuadro usando el dedo, lápiz óptico o mouse:
            </p>

            <div className="border-2 border-sky-200 dark:border-sky-900 rounded-xl bg-white overflow-hidden shadow-inner flex justify-center">
              <canvas
                ref={canvasRef}
                width={320}
                height={160}
                className="cursor-crosshair touch-none w-full max-w-[320px] bg-white"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Trazo sensible al tacto</span>
              <span className="font-mono">Respaldo MPPS / COV</span>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleSaveConsentForm}
                disabled={!signatureData}
                className="w-full py-2.5 px-4 text-xs font-bold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
              >
                {editingConsentRecord ? (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Guardar Cambios en Consentimiento</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Aceptar y Guardar en Historia</span>
                  </>
                )}
              </button>

              {editingConsentRecord && (
                <button
                  type="button"
                  onClick={handleCancelEditingSaved}
                  className="w-full py-2 px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Cancelar edición y crear nuevo
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadCurrentPdf}
                className="w-full py-2 px-4 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 border border-sky-200 dark:border-sky-800 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Descargar Consentimiento PDF</span>
              </button>
            </div>

            {patientSigned && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>¡Consentimiento guardado satisfactoriamente!</span>
              </div>
            )}
          </div>

          {/* Saved Consents List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
              Documentos Guardados ({patientConsents.length})
            </h4>

            {patientConsents.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No hay consentimientos previos archivados.</p>
            ) : (
              <div className="space-y-2">
                {patientConsents.map((c) => {
                  const isBeingEdited = editingConsentId === c.id;
                  const isConfirmingDelete = confirmDeleteConsentId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition ${
                        isBeingEdited
                          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {c.procedureTitle}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {c.folio} · {c.signedDate}
                        </div>
                        {c.updatedAt && (
                          <div className="text-[9.5px] text-amber-700 dark:text-amber-300 font-medium">
                            Editado: {c.updatedAt}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedConsentForEdit(c)}
                          title="Editar y agregar información"
                          className="p-1.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 hover:bg-amber-200"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSavedPdf(c)}
                          title="Descargar PDF de este consentimiento"
                          className="p-1.5 rounded bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 hover:bg-sky-200"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => {
                              deleteConsent(c.id);
                              setConfirmDeleteConsentId(null);
                              if (editingConsentId === c.id) {
                                handleCancelEditingSaved();
                              }
                            }}
                            className="px-1.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold"
                          >
                            Eliminar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteConsentId(c.id)}
                            title="Eliminar consentimiento guardado"
                            className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: Crear / Editar Consentimiento Personalizado */}
      {showCustomModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Consentimiento Informado Personalizado"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600" />
                  <span>
                    {customDraft.id
                      ? 'Editar Consentimiento Personalizado'
                      : 'Nuevo Consentimiento Informado Personalizado'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Crea plantillas reutilizables para tratamientos especiales de la clínica.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomModal} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                    Nombre del consentimiento (botón) *
                  </span>
                  <input
                    type="text"
                    required
                    value={customDraft.shortLabel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomDraft((prev) => ({
                        ...prev,
                        shortLabel: val,
                        title:
                          !prev.title || prev.title.startsWith('CONSENTIMIENTO INFORMADO · ')
                            ? val.trim()
                              ? `CONSENTIMIENTO INFORMADO · ${val.trim().toUpperCase()}`
                              : ''
                            : prev.title
                      }));
                    }}
                    placeholder="Ej. Bichectomía, Carillas, Frenilectomía..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">Sección:</span>
                  <select
                    value={customDraft.group}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({
                        ...prev,
                        group: e.target.value as ConsentTemplateGroup
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="personalizado">Personalizados</option>
                    <option value="cirugia">Cirugía e Implantes</option>
                    <option value="general">Otras Especialidades</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                    Título oficial del documento:
                  </span>
                  <input
                    type="text"
                    value={customDraft.title}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="CONSENTIMIENTO INFORMADO · ..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                    Especialidad / Etiqueta:
                  </span>
                  <input
                    type="text"
                    value={customDraft.specialtyBadge}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, specialtyBadge: e.target.value }))}
                    placeholder="Ej. Armonización Orofacial / Estética"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-bold text-slate-700 dark:text-slate-300 block">Subtítulo (opcional):</span>
                <input
                  type="text"
                  value={customDraft.subtitle}
                  onChange={(e) => setCustomDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder="Descripción breve del alcance del consentimiento"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-bold text-slate-700 dark:text-slate-300 block">
                  Texto legal / Declaración principal *:
                </span>
                <textarea
                  rows={4}
                  required
                  value={customDraft.text}
                  onChange={(e) => setCustomDraft((prev) => ({ ...prev, text: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>

              <div className="space-y-2">
                <span className="font-bold text-slate-700 dark:text-slate-300 block">
                  Riesgos y posibles complicaciones:
                </span>
                <div className="space-y-1.5">
                  {customDraft.risks.map((risk, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={risk}
                        onChange={(e) => {
                          const next = [...customDraft.risks];
                          next[idx] = e.target.value;
                          setCustomDraft((prev) => ({ ...prev, risks: next }));
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCustomDraft((prev) => ({
                            ...prev,
                            risks: prev.risks.filter((_, i) => i !== idx)
                          }))
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={modalNewRisk}
                      onChange={(e) => setModalNewRisk(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (!modalNewRisk.trim()) return;
                          setCustomDraft((prev) => ({
                            ...prev,
                            risks: [...prev.risks, modalNewRisk.trim()]
                          }));
                          setModalNewRisk('');
                        }
                      }}
                      placeholder="Escribir nuevo riesgo y presionar Agregar..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-dashed border-sky-400 bg-white dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!modalNewRisk.trim()) return;
                        setCustomDraft((prev) => ({
                          ...prev,
                          risks: [...prev.risks, modalNewRisk.trim()]
                        }));
                        setModalNewRisk('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold"
                    >
                      + Agregar
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                    Diagnóstico sugerido:
                  </span>
                  <input
                    type="text"
                    value={customDraft.defaultDiagnosis}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, defaultDiagnosis: e.target.value }))}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                    Tratamiento propuesto sugerido:
                  </span>
                  <input
                    type="text"
                    value={customDraft.defaultTreatment}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, defaultTreatment: e.target.value }))}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                    Alternativas sugeridas:
                  </span>
                  <input
                    type="text"
                    value={customDraft.defaultAlternatives}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, defaultAlternatives: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                    Beneficios esperados sugeridos:
                  </span>
                  <input
                    type="text"
                    value={customDraft.defaultBenefits}
                    onChange={(e) => setCustomDraft((prev) => ({ ...prev, defaultBenefits: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                  Información adicional por defecto (opcional):
                </span>
                <textarea
                  rows={2}
                  value={customDraft.additionalNotes}
                  onChange={(e) => setCustomDraft((prev) => ({ ...prev, additionalNotes: e.target.value }))}
                  placeholder="Indicaciones o cláusulas extra predeterminadas para esta plantilla"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Consentimiento Personalizado</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
