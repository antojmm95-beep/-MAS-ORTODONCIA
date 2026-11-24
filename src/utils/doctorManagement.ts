import type { Doctor } from '../types/dental';

export interface CreateDoctorInput {
  name: string;
  specialty: string;
  colegiado: string;
  mpps: string;
  rif: string;
  email: string;
  phone: string;
  commissionPercentage: number;
  assignedBox?: Doctor['assignedBox'];
  status: Doctor['status'];
}

export function createDoctorRecord(
  input: CreateDoctorInput,
  id = `doc-${Date.now()}`
): Doctor {
  return {
    ...input,
    name: input.name.trim(),
    specialty: input.specialty.trim() || 'Odontología General',
    colegiado: input.colegiado.trim() || 'COV-Pendiente',
    mpps: input.mpps.trim() || 'MPPS-Pendiente',
    rif: input.rif.trim() || 'V-',
    id,
    patientsTreatedCount: 0,
    monthlyProduction: 0
  };
}

export function updateDoctorRecord(doctors: Doctor[], updated: Doctor): Doctor[] {
  return doctors.map(d => (d.id === updated.id ? updated : d));
}

export function ensureValidActiveDoctor(
  doctors: Doctor[],
  currentActive: Doctor | null | undefined
): Doctor | null {
  if (doctors.length === 0) return null;
  if (currentActive) {
    const matched = doctors.find(d => d.id === currentActive.id);
    if (matched) return matched;
  }
  return doctors[0];
}

export function deleteDoctorAndReassignActive(
  doctors: Doctor[],
  currentActive: Doctor | null | undefined,
  doctorIdToDelete: string
): {
  nextDoctors: Doctor[];
  nextActiveDoctor: Doctor | null;
  removedDoctor: Doctor | null;
} {
  const removedDoctor = doctors.find(d => d.id === doctorIdToDelete) || null;
  const nextDoctors = doctors.filter(d => d.id !== doctorIdToDelete);
  const nextActiveDoctor =
    currentActive && currentActive.id === doctorIdToDelete
      ? nextDoctors[0] || null
      : ensureValidActiveDoctor(nextDoctors, currentActive);

  return {
    nextDoctors,
    nextActiveDoctor,
    removedDoctor
  };
}

export function addDoctorAndResolveActive(
  doctors: Doctor[],
  currentActive: Doctor | null | undefined,
  newDoctor: Doctor
): {
  nextDoctors: Doctor[];
  nextActiveDoctor: Doctor;
} {
  const nextDoctors = [...doctors, newDoctor];
  const nextActiveDoctor = currentActive
    ? ensureValidActiveDoctor(nextDoctors, currentActive) || newDoctor
    : newDoctor;

  return {
    nextDoctors,
    nextActiveDoctor
  };
}

export function resolveFallbackDoctorName(
  doctors: Doctor[],
  activeDoctor: Doctor | null | undefined,
  clinicName = '+ Ortodoncia'
): string {
  return activeDoctor?.name || doctors[0]?.name || clinicName || 'Odontólogo Tratante';
}

export function computeSpecialistPaymentsSummary(
  doctors: Doctor[],
  completedTreatments: Array<{ doctorName: string; total: number }>
): Array<{
  doctorId: string;
  doctorName: string;
  specialty: string;
  commissionRate: number;
  treatmentsCount: number;
  totalProduced: number;
  doctorCommission: number;
  clinicShare: number;
}> {
  return doctors.map(doc => {
    const cleanName = doc.name.replace(/^(dr\.?|dra\.?)\s+/i, '').trim().toLowerCase();
    const docTreatments = completedTreatments.filter(t => {
      const target = (t.doctorName || '').toLowerCase();
      return (
        target === doc.name.toLowerCase() ||
        (cleanName.length > 0 && target.includes(cleanName))
      );
    });
    const totalProduced = Math.round(docTreatments.reduce((acc, t) => acc + t.total, 0) * 100) / 100;
    const rateFraction = (Number(doc.commissionPercentage) || 0) / 100;
    const doctorCommission = Math.round(totalProduced * rateFraction * 100) / 100;
    const clinicShare = Math.round((totalProduced - doctorCommission) * 100) / 100;

    return {
      doctorId: doc.id,
      doctorName: doc.name,
      specialty: doc.specialty,
      commissionRate: doc.commissionPercentage,
      treatmentsCount: docTreatments.length,
      totalProduced,
      doctorCommission,
      clinicShare
    };
  });
}
