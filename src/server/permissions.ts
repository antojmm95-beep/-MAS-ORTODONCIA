import type { Role, RolePermissionMatrix, UserAccountRole } from '../types/dental.ts';
import { DEFAULT_ROLE_PERMISSIONS } from '../data/mockData.ts';
import { mapUserAccountRoleToAppRole } from '../utils/authRoles.ts';

/**
 * Política de permisos del servidor.
 *
 * El cliente ya no es la única barrera: cada escritura que llega por
 * `/api/workspace/sync` se valida aquí contra la matriz `rolePermissions`
 * vigente en la base.
 *
 * Lista blanca cerrada: una colección que no aparezca en los mapas de abajo se
 * **deniega**. Al añadir una colección nueva hay que mapearla explícitamente;
 * el error devuelto ya nombra la colección, así que el fallo es fácil de
 * localizar en desarrollo.
 */

export type PermissionKey =
  | 'ver_tablero'
  | 'gestionar_agendas'
  | 'editar_historia'
  | 'odontograma_3d'
  | 'crear_presupuestos'
  | 'cobrar_caja_seniat'
  | 'gestionar_cuotas'
  | 'editar_tabulador'
  | 'ver_liquidaciones'
  | 'configurar_clinica';

/** Permiso mínimo para escribir en cada colección de dominio. */
export const COLLECTION_PERMISSIONS: Record<string, PermissionKey> = {
  patients: 'editar_historia',
  evolutions: 'editar_historia',
  prescriptions: 'editar_historia',
  consents: 'editar_historia',
  customConsentTemplates: 'editar_historia',
  clinicalImages: 'editar_historia',
  odontogramControls: 'editar_historia',
  secuenciaTratamientos: 'editar_historia',
  specialtyHistories: 'editar_historia',
  intakeSubmissions: 'editar_historia',

  appointments: 'gestionar_agendas',
  blockedSlots: 'gestionar_agendas',
  waReminders: 'gestionar_agendas',

  budgets: 'crear_presupuestos',

  payments: 'cobrar_caja_seniat',
  charges: 'cobrar_caja_seniat',
  seniatInvoices: 'cobrar_caja_seniat',
  cashClosings: 'cobrar_caja_seniat',

  installmentPlans: 'gestionar_cuotas',

  catalogItems: 'editar_tabulador',
  vademecumItems: 'editar_tabulador',

  liquidations: 'ver_liquidaciones',

  doctors: 'configurar_clinica',
  equipment: 'configurar_clinica',
  descartables: 'configurar_clinica',
  procedureTemplates: 'configurar_clinica',
  intakeTemplates: 'configurar_clinica',
  rateHistory: 'configurar_clinica'
};

/**
 * Permiso mínimo para escribir cada singleton. `rolePermissions` exige
 * `configurar_clinica`: sin esto, cualquier rol podría elevar sus propios
 * permisos reescribiendo la matriz.
 */
export const SINGLETON_PERMISSIONS: Record<string, PermissionKey> = {
  rolePermissions: 'configurar_clinica',
  clinicConfig: 'configurar_clinica',
  rates: 'cobrar_caja_seniat',
  odontograms: 'odontograma_3d'
};

/**
 * Colecciones que el navegador trae sembradas de fábrica (`mockData`) y que se
 * empujan solas en la primera carga. Solo estas pueden escribirse sin permiso
 * mientras el servidor no tenga datos, para que el primer usuario con rol
 * limitado no se quede sin catálogos.
 *
 * NUNCA incluir aquí datos de pacientes, clínicos ni financieros: una colección
 * vacía no debe abrirse a cualquier rol.
 */
export const BOOTSTRAP_COLLECTIONS = new Set(['catalogItems', 'vademecumItems', 'intakeTemplates']);

/**
 * Fusiona la matriz guardada con los valores por defecto, igual que hace el
 * cliente al hidratar. Sin esto, una matriz guardada incompleta dejaría roles
 * sin claves y todo se denegaría.
 */
export function resolvePermissionMatrix(stored: unknown): RolePermissionMatrix {
  const matrix = (stored && typeof stored === 'object' ? stored : {}) as Partial<
    Record<Role, Record<string, boolean>>
  >;
  const resolved: RolePermissionMatrix = { ...DEFAULT_ROLE_PERMISSIONS };
  for (const role of Object.keys(DEFAULT_ROLE_PERMISSIONS) as Role[]) {
    resolved[role] = {
      ...DEFAULT_ROLE_PERMISSIONS[role],
      ...(matrix[role] || {})
    };
  }
  return resolved;
}

/** Permisos efectivos de una cuenta, ya traducidos al vocabulario de la matriz. */
export function permissionsForRole(
  role: UserAccountRole,
  matrix: RolePermissionMatrix
): Record<string, boolean> {
  return matrix[mapUserAccountRoleToAppRole(role)] || {};
}

export interface WriteAuthorization {
  allowed: boolean;
  /** Permiso que faltaba, cuando `allowed` es `false`. */
  permission?: PermissionKey;
}

/**
 * Autoriza una escritura sobre una colección o singleton.
 *
 * La administradora siempre pasa: si dependiera de la matriz podría quitarse a
 * sí misma el permiso de configuración y dejar la clínica sin administración.
 */
export function authorizeWrite(input: {
  role: UserAccountRole | 'system';
  matrix: RolePermissionMatrix;
  collection: string;
}): WriteAuthorization {
  if (input.role === 'system' || input.role === 'administradora') return { allowed: true };

  const required =
    SINGLETON_PERMISSIONS[input.collection] ?? COLLECTION_PERMISSIONS[input.collection];
  if (!required) return { allowed: false };

  const granted = permissionsForRole(input.role, input.matrix);
  if (granted[required] === true) return { allowed: true };
  return { allowed: false, permission: required };
}
