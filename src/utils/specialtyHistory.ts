import type {
  EndodonticCanalMeasurement,
  EndodonticCaseRecord,
  OralSurgeryImplantsSubHistory,
  OrthodonticControlLog,
  OrthodonticSubHistory,
  PatientSpecialtyHistories,
  SurgeryImplantRecord
} from '../types/dental';

export const ORTHO_HABITS_OPTIONS = [
  'Respirador bucal',
  'Deglución atípica',
  'Succión digital',
  'Bruxismo',
  'Onicofagia',
  'Interposición labial'
] as const;

export const ENDO_IRRIGANTS_OPTIONS = [
  'Hipoclorito de Sodio 2.5%',
  'Hipoclorito de Sodio 5.25%',
  'EDTA 17%',
  'Clorhexidina 2%',
  'Suero Fisiológico'
] as const;

export function createDefaultOrthodonticHistory(
  doctorName = 'Dr. Antonio Morera'
): OrthodonticSubHistory {
  const today = new Date().toISOString().split('T')[0];
  return {
    motivoEsteticoFuncional: '',
    tipoAparatologia: 'Brackets Estéticos / Zafiro',
    fechaInicio: today,
    duracionEstimadaMeses: '18',
    ortodoncistaTratante: doctorName,
    faseActual: 'Estudio y Diagnóstico',
    patronFacial: 'Mesofacial',
    perfilFacial: 'Recto',
    competenciaLabial: 'Competente',
    habitosParafuncionales: [],
    atmHallazgos: 'Sin chasquidos ni dolor articular',
    claseAngleDerecha: 'Clase I',
    claseAngleIzquierda: 'Clase I',
    claseCanina: 'Clase I bilateral',
    overjetMm: '2',
    overbiteMm: '2',
    lineaMedia: 'Centrada',
    mordidaCruzada: 'No presenta',
    apinhiamientoSuperior: 'Leve',
    apinhiamientoInferior: 'Leve',
    cefalometria: {
      sna: '82°',
      snb: '80°',
      anb: '2°',
      planoMandibular: '32°'
    },
    planExtracciones: 'Sin extracciones terapéuticas',
    retenedoresIndicados: 'Fijo inferior + Acetato superior nocturno',
    observaciones: '',
    controles: []
  };
}

export function createDefaultCanalMeasurement(
  nombreConducto = 'Único',
  idSuffix = Date.now().toString()
): EndodonticCanalMeasurement {
  return {
    id: `canal-${idSuffix}-${Math.floor(Math.random() * 1000)}`,
    nombreConducto,
    longitudTrabajoMm: '21.0',
    puntoReferencia: 'Cúspide / Borde incisal',
    limaMaestraApical: '#35',
    conoPrincipal: '35 .04'
  };
}

export function createDefaultEndodonticCase(
  piezaDental = '16',
  doctorName = 'Dr. Antonio Morera',
  idSuffix = Date.now().toString()
): EndodonticCaseRecord {
  const today = new Date().toISOString().split('T')[0];
  return {
    id: `endo-${idSuffix}-${Math.floor(Math.random() * 1000)}`,
    piezaDental,
    fechaAtencion: today,
    especialista: doctorName,
    dolorEspontaneo: 'Moderado',
    estimuloDolor: 'Frío / Masticación',
    tumefaccionFistula: 'No presenta',
    vitalidadFrio: 'Aumentada / Prolongada',
    vitalidadCalor: 'Normal',
    percusionVertical: 'Positiva (+)',
    percusionHorizontal: 'Negativa',
    movilidadGrado: '0 - Normal',
    diagnosticoPulpar: 'Pulpitis Irreversible Sintomática',
    diagnosticoPeriapical: 'Periodontitis Apical Sintomática',
    anestesiaTecnica: 'Infiltrativa / Troncular Lidocaína 2% 1:100.000',
    aislamientoAbsoluto: true,
    conductos: [
      createDefaultCanalMeasurement('Mesio-Vestibular (MV)', `${idSuffix}-1`),
      createDefaultCanalMeasurement('Disto-Vestibular (DV)', `${idSuffix}-2`),
      createDefaultCanalMeasurement('Palatino (P)', `${idSuffix}-3`)
    ],
    irrigantes: ['Hipoclorito de Sodio 2.5%', 'EDTA 17%'],
    medicacionIntracanal: 'Hidróxido de Calcio',
    tecnicaObturacion: 'Compactación Lateral',
    selladorUtilizado: 'Cemento Resinoso / Biocerámico',
    restauracionPostEndo: 'Sellado provisional + Indicada reconstrucción coronaria',
    observaciones: ''
  };
}

export function createDefaultSurgeryImplantRecord(
  doctorName = 'Dr. Antonio Morera',
  idSuffix = Date.now().toString()
): SurgeryImplantRecord {
  const today = new Date().toISOString().split('T')[0];
  return {
    id: `cir-${idSuffix}-${Math.floor(Math.random() * 1000)}`,
    fechaCirugia: today,
    cirujano: doctorName,
    tipoProcedimiento: 'Colocación de Implante Dental',
    piezasZonas: '',
    clasificacionTercerMolar: '',
    calidadOseaMisch: 'D2 (Cortical gruesa / trabeculado denso)',
    anestesiaUtilizada: 'Articaína 4% con Epinefrina 1:100.000',
    implanteMarcaSistema: '',
    implanteDiametroMm: '4.0',
    implanteLongitudMm: '10.0',
    implanteLote: '',
    torqueInsercionNcm: '35',
    protocoloCarga: 'Tapa de cicatrización (1 fase)',
    biometarialesInjertoMembrana: 'Ninguno',
    tipoSutura: 'Nylon 4-0 puntos simples',
    hemostasiaYComplicaciones: 'Hemostasia lograda sin complicaciones intraoperatorias',
    fechaRetiroPuntos: '',
    observaciones: ''
  };
}

export function createDefaultOralSurgeryHistory(): OralSurgeryImplantsSubHistory {
  return {
    clasificacionASA: 'ASA I (Paciente Sano)',
    tensionArterial: '120/80 mmHg',
    frecuenciaCardiaca: '74 lpm',
    glicemiaCapilar: '92 mg/dL',
    riesgoTabaquismo: 'No fuma',
    anticoagulantesOBisfosfonatos: 'Niega uso',
    estudiosImagen: {
      panoramica: true,
      periapical: false,
      cbct3d: false,
      laboratorios: false
    },
    evaluacionPreoperatoriaNotas: '',
    procedures: []
  };
}

export function createDefaultSpecialtyHistories(
  doctorName = 'Dr. Antonio Morera'
): PatientSpecialtyHistories {
  return {
    ortodoncia: createDefaultOrthodonticHistory(doctorName),
    endodoncia: { cases: [] },
    cirugiaImplantes: createDefaultOralSurgeryHistory()
  };
}

export function addOrthodonticControlLog(
  history: OrthodonticSubHistory,
  log: Omit<OrthodonticControlLog, 'id'>,
  idSuffix = Date.now().toString()
): OrthodonticSubHistory {
  const created: OrthodonticControlLog = {
    ...log,
    id: `ortho-ctrl-${idSuffix}`
  };
  return {
    ...history,
    controles: [created, ...(history.controles || [])],
    updatedAt: new Date().toISOString()
  };
}

export function removeOrthodonticControlLog(
  history: OrthodonticSubHistory,
  logId: string
): OrthodonticSubHistory {
  return {
    ...history,
    controles: (history.controles || []).filter((c) => c.id !== logId),
    updatedAt: new Date().toISOString()
  };
}

export function upsertEndodonticCase(
  cases: EndodonticCaseRecord[],
  record: EndodonticCaseRecord
): EndodonticCaseRecord[] {
  const normalized: EndodonticCaseRecord = {
    ...record,
    piezaDental: (record.piezaDental || '').trim() || '16',
    updatedAt: new Date().toISOString()
  };
  const idx = cases.findIndex((c) => c.id === normalized.id);
  if (idx >= 0) {
    const next = [...cases];
    next[idx] = normalized;
    return next;
  }
  return [normalized, ...cases];
}

export function removeEndodonticCase(
  cases: EndodonticCaseRecord[],
  caseId: string
): EndodonticCaseRecord[] {
  return cases.filter((c) => c.id !== caseId);
}

export function upsertSurgeryRecord(
  procedures: SurgeryImplantRecord[],
  record: SurgeryImplantRecord
): SurgeryImplantRecord[] {
  const normalized: SurgeryImplantRecord = {
    ...record,
    piezasZonas: (record.piezasZonas || '').trim() || 'Zona por definir',
    updatedAt: new Date().toISOString()
  };
  const idx = procedures.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) {
    const next = [...procedures];
    next[idx] = normalized;
    return next;
  }
  return [normalized, ...procedures];
}

export function removeSurgeryRecord(
  procedures: SurgeryImplantRecord[],
  recordId: string
): SurgeryImplantRecord[] {
  return procedures.filter((p) => p.id !== recordId);
}

export function summarizeSpecialtyHistories(histories?: PatientSpecialtyHistories): {
  ortodonciaCount: number;
  endodonciaCount: number;
  cirugiaCount: number;
  hasAnySaved: boolean;
} {
  const orthoSaved = histories?.ortodoncia?.updatedAt
    ? 1 + (histories.ortodoncia.controles?.length || 0)
    : histories?.ortodoncia?.controles?.length || 0;
  const endoCount = histories?.endodoncia?.cases?.length || 0;
  const cirCount = histories?.cirugiaImplantes?.procedures?.length || 0;
  return {
    ortodonciaCount: orthoSaved,
    endodonciaCount: endoCount,
    cirugiaCount: cirCount,
    hasAnySaved: orthoSaved > 0 || endoCount > 0 || cirCount > 0 || Boolean(histories?.cirugiaImplantes?.updatedAt)
  };
}
