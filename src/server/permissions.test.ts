import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOTSTRAP_COLLECTIONS,
  COLLECTION_PERMISSIONS,
  SINGLETON_PERMISSIONS,
  authorizeWrite,
  permissionsForRole,
  resolvePermissionMatrix
} from './permissions';
import { DEFAULT_ROLE_PERMISSIONS } from '../data/mockData';

const FULL = resolvePermissionMatrix(DEFAULT_ROLE_PERMISSIONS);

test('la administradora nunca se bloquea, aunque la matriz diga lo contrario', () => {
  const matrix = resolvePermissionMatrix({
    admin: { cobrar_caja_seniat: false, configurar_clinica: false }
  });
  const verdict = authorizeWrite({ role: 'administradora', matrix, collection: 'rolePermissions' });
  assert.equal(verdict.allowed, true);
});

test('las escrituras de sistema (siembra, kiosco) siempre pasan', () => {
  const verdict = authorizeWrite({
    role: 'system',
    matrix: resolvePermissionMatrix({}),
    collection: 'cualquiera'
  });
  assert.equal(verdict.allowed, true);
});

test('la secretaria cobra pero no edita la historia clínica', () => {
  const cobrar = authorizeWrite({ role: 'secretaria', matrix: FULL, collection: 'payments' });
  assert.equal(cobrar.allowed, true);

  const historia = authorizeWrite({ role: 'secretaria', matrix: FULL, collection: 'patients' });
  assert.equal(historia.allowed, false);
  assert.equal(historia.permission, 'editar_historia');
});

test('el doctor edita la historia pero no la caja', () => {
  const historia = authorizeWrite({ role: 'doctor', matrix: FULL, collection: 'patients' });
  assert.equal(historia.allowed, true);

  const caja = authorizeWrite({ role: 'doctor', matrix: FULL, collection: 'payments' });
  assert.equal(caja.allowed, false);
  assert.equal(caja.permission, 'cobrar_caja_seniat');
});

test('solo la administradora puede reescribir la matriz de permisos', () => {
  for (const role of ['doctor', 'secretaria'] as const) {
    const verdict = authorizeWrite({ role, matrix: FULL, collection: 'rolePermissions' });
    assert.equal(verdict.allowed, false, `${role} no debe poder editar rolePermissions`);
    assert.equal(verdict.permission, 'configurar_clinica');
  }
});

test('una colección desconocida se deniega (lista blanca cerrada)', () => {
  const verdict = authorizeWrite({ role: 'doctor', matrix: FULL, collection: 'coleccion_nueva' });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.permission, undefined);
});

test('una matriz guardada incompleta hereda los valores por defecto', () => {
  const partial = resolvePermissionMatrix({ recepcion: { cobrar_caja_seniat: true } });
  assert.equal(partial.recepcion.cobrar_caja_seniat, true);
  // `editar_historia` no venía en lo guardado: se toma del default (false).
  assert.equal(partial.recepcion.editar_historia, false);
  // Los roles no mencionados conservan íntegros sus defaults.
  assert.deepEqual(partial.doctor, DEFAULT_ROLE_PERMISSIONS.doctor);
});

test('permissionsForRole traduce el rol de cuenta al vocabulario de la matriz', () => {
  const recepcion = permissionsForRole('secretaria', FULL);
  assert.equal(recepcion.gestionar_agendas, true);
  assert.equal(recepcion.ver_liquidaciones, false);
});

test('cada colección mapeada apunta a una clave de permiso real', () => {
  const known = new Set(Object.keys(DEFAULT_ROLE_PERMISSIONS.admin));
  for (const [collection, permission] of Object.entries(COLLECTION_PERMISSIONS)) {
    assert.ok(known.has(permission), `${collection} apunta a un permiso inexistente`);
  }
  for (const [key, permission] of Object.entries(SINGLETON_PERMISSIONS)) {
    assert.ok(known.has(permission), `${key} apunta a un permiso inexistente`);
  }
});

test('la excepción de siembra solo cubre catálogos, nunca datos clínicos ni financieros', () => {
  const prohibidas = [
    'patients',
    'evolutions',
    'prescriptions',
    'consents',
    'clinicalImages',
    'payments',
    'charges',
    'seniatInvoices',
    'cashClosings',
    'expenses',
    'budgets',
    'liquidations'
  ];
  for (const collection of prohibidas) {
    assert.equal(
      BOOTSTRAP_COLLECTIONS.has(collection),
      false,
      `${collection} no debe poder escribirse sin permiso aunque la colección esté vacía`
    );
  }
});

test('las colecciones de siembra son catálogos y existen en el mapa de permisos', () => {
  for (const collection of BOOTSTRAP_COLLECTIONS) {
    assert.ok(
      COLLECTION_PERMISSIONS[collection],
      `${collection} debe tener un permiso asignado para cuando ya haya datos`
    );
  }
});
