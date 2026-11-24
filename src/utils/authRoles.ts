import type { Role, UserAccountRole } from '../types/dental';

export const USER_ACCOUNT_ROLES: Array<{
  id: UserAccountRole;
  label: string;
  description: string;
}> = [
  {
    id: 'doctor',
    label: 'Doctor(a)',
    description: 'Agenda, historia clínica, odontograma, récipes, consentimientos y liquidación propia.'
  },
  {
    id: 'secretaria',
    label: 'Secretaria',
    description: 'Recepción, citas, agendas, cobros, recibos, presupuestos y recordatorios.'
  },
  {
    id: 'administradora',
    label: 'Administradora',
    description: 'Acceso total: doctores, usuarios, claves, rendimiento, finanzas y configuración.'
  }
];

export function mapUserAccountRoleToAppRole(role: UserAccountRole): Role {
  if (role === 'administradora') return 'admin';
  if (role === 'doctor') return 'doctor';
  return 'recepcion';
}

export function getUserRoleLabel(role: UserAccountRole): string {
  if (role === 'administradora') return 'Administradora';
  if (role === 'doctor') return 'Doctor(a)';
  return 'Secretaria';
}
