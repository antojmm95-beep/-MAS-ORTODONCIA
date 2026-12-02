import React, { useEffect, useState } from 'react';
import { useDental } from '../context/DentalContext';
import { AppUserPublic, Doctor, DoctorLiquidation, UserAccountRole } from '../types/dental';
import { calculateDoctorLiquidation } from '../utils/dentalCalc';
import { USER_ACCOUNT_ROLES, getUserRoleLabel } from '../utils/authRoles';
import { PASSWORD_MIN_LENGTH } from '../utils/passwordPolicy';
import { 
  Stethoscope, 
  Plus, 
  Percent, 
  Calendar, 
  Edit3, 
  Trash2,
  CheckCircle2, 
  FileText,
  Printer,
  X,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  Lock,
  Unlock
} from 'lucide-react';

export const DoctoresView: React.FC = () => {
  const {
    doctors,
    activeDoctor,
    setActiveDoctor,
    addDoctor,
    updateDoctor,
    deleteDoctor,
    setCurrentTab,
    liquidations,
    generateLiquidation,
    clinicConfig,
    exchangeRate,
    currentUser,
    managedUsers,
    createManagedUser,
    updateManagedUser,
    deleteManagedUser,
    showToast
  } = useDental();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // User accounts management state
  const isAdminUser = currentUser?.role === 'administradora';
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserAccountRole>('all');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUserPublic | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [userFormRole, setUserFormRole] = useState<UserAccountRole>('doctor');
  const [userFormFullName, setUserFormFullName] = useState('');
  const [userFormUsername, setUserFormUsername] = useState('');
  const [userFormPassword, setUserFormPassword] = useState('');
  const [userFormDoctorId, setUserFormDoctorId] = useState('');
  const [userFormActive, setUserFormActive] = useState(true);
  const [showUserFormPass, setShowUserFormPass] = useState(false);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userFormSaving, setUserFormSaving] = useState(false);

  // Doctor modal optional login creation
  const [createLoginForDoc, setCreateLoginForDoc] = useState(false);
  const [docUsername, setDocUsername] = useState('');
  const [docPassword, setDocPassword] = useState('');
  const [docLoginError, setDocLoginError] = useState<string | null>(null);

  // Liquidation form state
  const [liqDoctorId, setLiqDoctorId] = useState<string>(doctors[0]?.id || '');
  const [liqStart, setLiqStart] = useState<string>('2026-11-01');
  const [liqEnd, setLiqEnd] = useState<string>('2026-11-30');
  const [liqCollected, setLiqCollected] = useState<number>(doctors[0]?.monthlyProduction || 0);
  const [liqProcCount, setLiqProcCount] = useState<number>(doctors[0]?.patientsTreatedCount || 0);
  const [previewLiq, setPreviewLiq] = useState<DoctorLiquidation | null>(null);

  useEffect(() => {
    if (doctors.length === 0) {
      setLiqDoctorId('');
      setLiqCollected(0);
      setLiqProcCount(0);
      return;
    }
    const existing = doctors.find(d => d.id === liqDoctorId);
    if (!existing) {
      setLiqDoctorId(doctors[0].id);
      setLiqCollected(doctors[0].monthlyProduction);
      setLiqProcCount(doctors[0].patientsTreatedCount);
    }
  }, [doctors, liqDoctorId]);

  // Form state
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('Odontología General');
  const [colegiado, setColegiado] = useState('COV-');
  const [mpps, setMpps] = useState('MPPS-');
  const [rif, setRif] = useState('V-');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+58 ');
  const [commission, setCommission] = useState(65);

  const handleOpenAdd = () => {
    setEditingDoctor(null);
    setName('');
    setSpecialty('Odontología Integral & Prótesis');
    setColegiado('COV-2');
    setMpps('MPPS-');
    setRif('V-');
    setEmail('');
    setPhone('+58 424 ');
    setCommission(65);
    setCreateLoginForDoc(false);
    setDocUsername('');
    setDocPassword('');
    setDocLoginError(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = (doc: Doctor) => {
    setEditingDoctor(doc);
    setName(doc.name);
    setSpecialty(doc.specialty);
    setColegiado(doc.colegiado);
    setMpps(doc.mpps || '');
    setRif(doc.rif);
    setEmail(doc.email);
    setPhone(doc.phone);
    setCommission(doc.commissionPercentage);
    setCreateLoginForDoc(false);
    setDocUsername('');
    setDocPassword('');
    setDocLoginError(null);
    setShowAddModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    setDocLoginError(null);

    if (!editingDoctor && isAdminUser && createLoginForDoc) {
      if (docUsername.trim().length < 3) {
        setDocLoginError('El usuario de acceso del doctor debe tener al menos 3 caracteres.');
        return;
      }
      if (docPassword.length < 6) {
        setDocLoginError('La clave de acceso del doctor debe tener al menos 6 caracteres.');
        return;
      }
    }

    if (editingDoctor) {
      updateDoctor({
        ...editingDoctor,
        name,
        specialty,
        colegiado,
        mpps: mpps.trim() || 'MPPS-Pendiente',
        rif,
        email,
        phone,
        commissionPercentage: Number(commission),
        assignedBox: editingDoctor.assignedBox || ''
      });
      setShowAddModal(false);
    } else {
      const createdDoc = addDoctor({
        name,
        specialty,
        colegiado,
        mpps: mpps.trim() || 'MPPS-Pendiente',
        rif,
        email: email || `${name.toLowerCase().replace(/[^a-z]/g, '')}@masortodoncia.com`,
        phone,
        commissionPercentage: Number(commission),
        assignedBox: '',
        status: 'activo'
      });

      if (isAdminUser && createLoginForDoc) {
        try {
          await createManagedUser({
            username: docUsername.trim(),
            fullName: createdDoc.name,
            password: docPassword,
            role: 'doctor',
            doctorId: createdDoc.id,
            doctorName: createdDoc.name,
            active: true
          });
        } catch (err) {
          setDocLoginError(err instanceof Error ? err.message : 'Doctor creado, pero no se pudo crear su usuario.');
          return;
        }
      }
      setShowAddModal(false);
    }
  };

  const openCreateUserModal = (presetRole: UserAccountRole = 'doctor') => {
    setEditingUser(null);
    setUserFormRole(presetRole);
    setUserFormFullName('');
    setUserFormUsername('');
    setUserFormPassword('');
    setUserFormDoctorId('');
    setUserFormActive(true);
    setShowUserFormPass(false);
    setUserFormError(null);
    setShowUserModal(true);
  };

  const openEditUserModal = (usr: AppUserPublic) => {
    setEditingUser(usr);
    setUserFormRole(usr.role);
    setUserFormFullName(usr.fullName);
    setUserFormUsername(usr.username);
    setUserFormPassword('');
    setUserFormDoctorId(usr.doctorId || '');
    setUserFormActive(usr.active);
    setShowUserFormPass(false);
    setUserFormError(null);
    setShowUserModal(true);
  };

  const handleSaveUserModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);
    setUserFormSaving(true);
    const linkedDoc = userFormRole === 'doctor' ? doctors.find(d => d.id === userFormDoctorId) : undefined;
    try {
      if (editingUser) {
        await updateManagedUser(editingUser.id, {
          username: userFormUsername.trim(),
          fullName: userFormFullName.trim(),
          password: userFormPassword ? userFormPassword : undefined,
          role: userFormRole,
          doctorId: userFormRole === 'doctor' ? linkedDoc?.id || '' : '',
          doctorName: userFormRole === 'doctor' ? linkedDoc?.name || userFormFullName.trim() : '',
          active: userFormActive
        });
      } else {
        await createManagedUser({
          username: userFormUsername.trim(),
          fullName: userFormFullName.trim(),
          password: userFormPassword,
          role: userFormRole,
          doctorId: linkedDoc?.id,
          doctorName: linkedDoc?.name || (userFormRole === 'doctor' ? userFormFullName.trim() : undefined),
          active: userFormActive
        });
      }
      setShowUserModal(false);
    } catch (err) {
      setUserFormError(err instanceof Error ? err.message : 'Error al guardar el usuario.');
    } finally {
      setUserFormSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-sky-600" />
            <span>Equipo de Doctores y Especialistas</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Gestión de odontólogos, especialidades y comisiones por producción
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminUser && (
            <button
              type="button"
              onClick={() => openCreateUserModal('doctor')}
              className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 text-sky-700 dark:text-sky-200 border border-sky-200 dark:border-slate-700 rounded-xl font-semibold text-xs flex items-center gap-2 shadow-2xs transition"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Crear Usuario (Doctor / Secretaria / Admin)</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-semibold text-xs flex items-center gap-2 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>+ Agregar Doctor(a)</span>
          </button>
        </div>
      </div>

      {/* Active Doctor Banner */}
      {activeDoctor ? (
        <div className="p-4 bg-gradient-to-r from-[#FFF3F7] via-[#F7F1FE] to-[#FFF3F7] dark:from-slate-800 dark:via-slate-800/80 dark:to-slate-800 border border-rose-200 dark:border-slate-700 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#B3396C] text-white flex items-center justify-center font-bold text-lg shadow-sm">
              👨‍⚕️
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                Doctor(a) Activo en Sesión:
              </span>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {activeDoctor.name}
              </h3>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>{activeDoctor.specialty}</span>
                <span>·</span>
                <span className="font-mono">{activeDoctor.colegiado}</span>
                <span>·</span>
                <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">{activeDoctor.mpps}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentTab('agenda')}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400 flex items-center gap-1.5 transition"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-600" />
              <span>Ver Citas del Doctor</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentTab('reportes')}
              className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400 flex items-center gap-1.5 transition"
            >
              <Percent className="w-3.5 h-3.5 text-emerald-600" />
              <span>Liquidación {activeDoctor.commissionPercentage}%</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="doctors-empty-banner"
          className="p-5 bg-gradient-to-r from-[#FFF3F7] via-[#F7F1FE] to-[#FFF3F7] dark:from-slate-800 dark:via-slate-800/80 dark:to-slate-800 border border-rose-200 dark:border-slate-700 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-[#B3396C] flex items-center justify-center">
              <Stethoscope className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                Equipo Clínico Vacío (0 Doctores)
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                No hay doctores registrados todavía
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Agregue los especialistas de {clinicConfig.clinicName || '+ Ortodoncia'} para asignarlos a citas, récipes, presupuestos y liquidaciones.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-semibold text-xs flex items-center gap-2 shadow-xs transition shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar Primer Doctor(a)</span>
          </button>
        </div>
      )}

      {/* Grid of Specialists */}
      {doctors.length === 0 ? (
        <div
          data-testid="doctors-empty-state"
          className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3"
        >
          <Stethoscope className="w-8 h-8 text-sky-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Directorio de Especialistas Sin Registros
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Puede comenzar a cargar su equipo médico con su número de COV, registro MPPS, especialidad y porcentaje de comisión.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {doctors.map(doc => {
            const isActive = activeDoctor?.id === doc.id;
            const isConfirmingDelete = confirmDeleteId === doc.id;
            return (
              <div
                key={doc.id}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 space-y-4 transition-all shadow-xs ${
                  isActive 
                    ? 'border-sky-500 ring-2 ring-sky-500/20' 
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                      {doc.specialty}
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                      {doc.name}
                    </h4>
                  </div>
                  
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(doc)}
                      aria-label={`Editar datos de ${doc.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-slate-800 transition"
                      title="Editar datos del doctor"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : doc.id)}
                      aria-label={`Eliminar doctor ${doc.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                      title="Eliminar doctor del equipo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isConfirmingDelete && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-rose-800 dark:text-rose-200">
                      ¿Eliminar a {doc.name}?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteDoctor(doc.id);
                          setConfirmDeleteId(null);
                        }}
                        aria-label={`Confirmar eliminar ${doc.name}`}
                        className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-bold"
                      >
                        Sí, eliminar
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 text-xs font-mono border-t border-slate-100 dark:border-slate-800 pt-3 text-slate-600 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span className="font-sans text-[11px] text-slate-400">Colegiado (COV):</span>
                    <span className="font-bold">{doc.colegiado}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-[11px] text-slate-400">Registro MPPS:</span>
                    <span className="font-bold text-sky-700 dark:text-sky-300">{doc.mpps || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-[11px] text-slate-400">RIF:</span>
                    <span>{doc.rif}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-[11px] text-slate-400">% Comisión:</span>
                    <span className="text-emerald-600 font-bold">{doc.commissionPercentage}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-[11px] text-slate-400">Producción Mes:</span>
                    <span className="text-slate-900 dark:text-white font-bold">${doc.monthlyProduction} USD</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  {isActive ? (
                    <span className="text-xs text-sky-600 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Seleccionado</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveDoctor(doc)}
                      className="w-full py-1.5 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-sky-700 text-xs font-semibold transition"
                    >
                      Activar en Sesión
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Usuarios y Accesos del Sistema (Doctores, Secretaria y Administradora) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-600" />
              <span>Usuarios y Claves de Acceso (Doctores, Secretaria y Administradora)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Administra quién puede ingresar al sistema con usuario y clave propios según su rol clínico o administrativo.
            </p>
          </div>

          {isAdminUser && (
            <button
              type="button"
              onClick={() => openCreateUserModal('doctor')}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Nuevo Usuario</span>
            </button>
          )}
        </div>

        {!isAdminUser ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-3">
            <div>
              Sesión activa como <strong>{currentUser?.fullName}</strong> ({currentUser ? getUserRoleLabel(currentUser.role) : '—'}). Solo una cuenta con rol <strong>Administradora</strong> puede crear, editar o eliminar usuarios y claves.
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `Todos (${managedUsers.length})` },
                  { id: 'doctor', label: `Doctores (${managedUsers.filter(u => u.role === 'doctor').length})` },
                  { id: 'secretaria', label: `Secretaria (${managedUsers.filter(u => u.role === 'secretaria').length})` },
                  { id: 'administradora', label: `Administradora (${managedUsers.filter(u => u.role === 'administradora').length})` }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUserRoleFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    userRoleFilter === tab.id
                      ? 'bg-sky-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {managedUsers.length === 0 ? (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                No hay usuarios registrados en la lista aún. Crea cuentas para Doctores, Secretaria o Administradora con el botón «+ Nuevo Usuario».
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2.5 px-3">Nombre Completo</th>
                      <th className="py-2.5 px-3">Usuario</th>
                      <th className="py-2.5 px-3">Rol</th>
                      <th className="py-2.5 px-3">Doctor Vinculado</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {managedUsers
                      .filter(u => userRoleFilter === 'all' || u.role === userRoleFilter)
                      .map(usr => {
                        const isSelf = currentUser?.id === usr.id;
                        const isConfirmDelete = confirmDeleteUserId === usr.id;
                        const rolePillClass =
                          usr.role === 'administradora'
                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200'
                            : usr.role === 'doctor'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200'
                            : 'bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-200';
                        return (
                          <tr key={usr.id} className="hover:bg-sky-50/30 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                              {usr.fullName}
                              {isSelf && (
                                <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-emerald-100 text-emerald-700 font-bold">
                                  Tú
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                              {usr.username}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${rolePillClass}`}>
                                {getUserRoleLabel(usr.role)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-500">
                              {usr.role === 'doctor' ? usr.doctorName || usr.fullName : '—'}
                            </td>
                            <td className="py-2.5 px-3">
                              {usr.active ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                  Activo
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">
                                  Suspendido
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditUserModal(usr)}
                                  title="Editar usuario o cambiar clave"
                                  className="px-2 py-1 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 font-semibold inline-flex items-center gap-1"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span>Editar / Clave</span>
                                </button>
                                {!isSelf && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await updateManagedUser(usr.id, { active: !usr.active });
                                      } catch (err) {
                                        showToast(err instanceof Error ? err.message : 'No se pudo cambiar el estado');
                                      }
                                    }}
                                    title={usr.active ? 'Suspender acceso' : 'Reactivar acceso'}
                                    className="p-1.5 rounded text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                                  >
                                    {usr.active ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>
                                )}
                                {!isSelf && (
                                  isConfirmDelete ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await deleteManagedUser(usr.id);
                                        } catch (err) {
                                          showToast(err instanceof Error ? err.message : 'No se pudo eliminar');
                                        } finally {
                                          setConfirmDeleteUserId(null);
                                        }
                                      }}
                                      className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold"
                                    >
                                      Confirmar
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(usr.id)}
                                      title="Eliminar usuario"
                                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Liquidaciones de Profesionales (Suiteexo) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-600" />
              <span>Liquidaciones de Honorarios a Especialistas</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cálculo automático según porcentaje de comisión pactado y emisión de comprobante de pago.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Histórico emitido: <strong>{liquidations.length}</strong>
          </span>
        </div>

        {/* Liquidation Generator Form */}
        {doctors.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
            Registre al menos un doctor para calcular y emitir liquidaciones de honorarios.
          </div>
        ) : (() => {
          const targetDoc = doctors.find(d => d.id === liqDoctorId) || doctors[0];
          const calc = calculateDoctorLiquidation(liqCollected, targetDoc?.commissionPercentage || 65);
          return (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!targetDoc) return;
                const created = generateLiquidation({
                  doctorId: targetDoc.id,
                  periodStart: liqStart,
                  periodEnd: liqEnd,
                  collectedUsd: Number(liqCollected),
                  proceduresCount: Number(liqProcCount)
                });
                if (created) setPreviewLiq(created);
              }}
              className="p-4 rounded-xl bg-sky-50/60 dark:bg-slate-800/50 border border-sky-100 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs"
            >
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Especialista
                <select
                  value={targetDoc?.id || ''}
                  onChange={e => {
                    const id = e.target.value;
                    setLiqDoctorId(id);
                    const found = doctors.find(d => d.id === id);
                    if (found) {
                      setLiqCollected(found.monthlyProduction);
                      setLiqProcCount(found.patientsTreatedCount);
                    }
                  }}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  {doctors.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.commissionPercentage}%)</option>
                  ))}
                </select>
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Desde
                <input
                  type="date"
                  value={liqStart}
                  onChange={e => setLiqStart(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Hasta
                <input
                  type="date"
                  value={liqEnd}
                  onChange={e => setLiqEnd(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </label>

              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Recaudado Bruto ($)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={liqCollected}
                  onChange={e => setLiqCollected(parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                />
              </label>

              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900">
                <span className="text-[10px] text-slate-500 block">Neto a Pagar ({targetDoc?.commissionPercentage}%):</span>
                <strong className="text-sm font-black text-emerald-600 tabular-nums">
                  ${calc.payoutUsd.toFixed(2)} USD
                </strong>
              </div>

              <button
                type="submit"
                className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-xs"
              >
                Generar Liquidación
              </button>
            </form>
          );
        })()}

        {/* Liquidations History Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Fecha Emisión</th>
                <th className="py-2.5 px-3">Especialista</th>
                <th className="py-2.5 px-3">Periodo</th>
                <th className="py-2.5 px-3 text-right">Recaudado ($)</th>
                <th className="py-2.5 px-3 text-center">% Com.</th>
                <th className="py-2.5 px-3 text-right">Pago Doctor ($)</th>
                <th className="py-2.5 px-3 text-right">Margen Clínica</th>
                <th className="py-2.5 px-3 text-right">Comprobante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {liquidations.map(liq => (
                <tr key={liq.id} className="hover:bg-sky-50/30 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-3 font-mono text-slate-500">{liq.createdAt}</td>
                  <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{liq.doctorName}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{liq.periodStart} al {liq.periodEnd}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">${liq.collectedUsd.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-sky-600">{liq.commissionPercent}%</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-emerald-600">
                    ${liq.payoutUsd.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    ${liq.clinicShareUsd.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setPreviewLiq(liq)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 text-slate-700 dark:text-slate-200 font-semibold"
                    >
                      <Printer className="w-3 h-3" /> Recibo
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Liquidation Modal */}
      {previewLiq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl text-xs print-area">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-sky-600">{clinicConfig.clinicName}</p>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Comprobante de Liquidación Médica</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLiq(null)}
                aria-label="Cerrar comprobante"
                className="text-slate-400 hover:text-slate-600 print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl">
              <div className="flex justify-between">
                <span className="text-slate-500">Especialista:</span>
                <strong className="text-slate-900 dark:text-white">{previewLiq.doctorName}</strong>
              </div>
              {(() => {
                const docInfo = doctors.find(d => d.id === previewLiq.doctorId);
                return docInfo ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Credenciales:</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">{docInfo.colegiado} · {docInfo.mpps}</span>
                  </div>
                ) : null;
              })()}
              <div className="flex justify-between">
                <span className="text-slate-500">Periodo Liquidado:</span>
                <strong className="font-mono">{previewLiq.periodStart} al {previewLiq.periodEnd}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Producción Recaudada:</span>
                <strong className="font-mono">${previewLiq.collectedUsd.toFixed(2)} USD</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Porcentaje Pactado:</span>
                <strong className="font-mono text-sky-600">{previewLiq.commissionPercent}%</strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="font-bold text-slate-700 dark:text-slate-200">Total a Liquidar (USD):</span>
                <strong className="text-base font-black text-emerald-600 tabular-nums">
                  ${previewLiq.payoutUsd.toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Equivalente en Bolívares:</span>
                <span className="font-mono tabular-nums">
                  Bs. {(previewLiq.payoutUsd * exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPreviewLiq(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimir Liquidación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Doctor */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-sky-600" />
                <span>{editingDoctor ? 'Modificar Datos del Doctor' : 'Registrar Nuevo Doctor(a)'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Nombre Completo:
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Dra. Sofía Ramírez"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none focus:border-sky-500 font-medium"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Especialidad:
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Cirugía Bucal & Implantología"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="doc-cov" className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Colegio Odontólogos (COV):
                  </label>
                  <input
                    id="doc-cov"
                    type="text"
                    required
                    value={colegiado}
                    onChange={(e) => setColegiado(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="doc-mpps" className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Registro MPPS:
                  </label>
                  <input
                    id="doc-mpps"
                    type="text"
                    required
                    placeholder="Ej. MPPS-98412"
                    value={mpps}
                    onChange={(e) => setMpps(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="doc-rif" className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  RIF Profesional:
                </label>
                <input
                  id="doc-rif"
                  type="text"
                  required
                  value={rif}
                  onChange={(e) => setRif(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  % Comisión Ganancia:
                </label>
                <input
                  type="number"
                  min="10"
                  max="100"
                  value={commission}
                  onChange={(e) => setCommission(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none font-mono font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Teléfono Celular:
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Correo Electrónico:
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none"
                  />
                </div>
              </div>

              {!editingDoctor && isAdminUser && (
                <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-sky-900 dark:text-sky-200">
                    <input
                      type="checkbox"
                      checked={createLoginForDoc}
                      onChange={(e) => setCreateLoginForDoc(e.target.checked)}
                      className="rounded text-sky-600"
                    />
                    <span>Crear usuario y clave de ingreso al sistema para este doctor(a)</span>
                  </label>

                  {createLoginForDoc && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Usuario *
                        </label>
                        <input
                          type="text"
                          value={docUsername}
                          onChange={(e) => setDocUsername(e.target.value)}
                          placeholder="Ej. dr.morera"
                          className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Clave (mín. 6) *
                        </label>
                        <input
                          type="password"
                          value={docPassword}
                          onChange={(e) => setDocPassword(e.target.value)}
                          placeholder="••••••"
                          className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {docLoginError && (
                    <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                      {docLoginError}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg shadow-xs"
                >
                  Guardar Especialista
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Crear / Editar Usuario de Acceso */}
      {showUserModal && isAdminUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Gestionar Usuario del Sistema"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-600" />
                <span>
                  {editingUser ? `Editar Usuario: ${editingUser.username}` : 'Crear Usuario y Clave de Acceso'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserModal} className="space-y-3.5">
              {userFormError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{userFormError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 block">
                  Tipo de Usuario / Rol *:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {USER_ACCOUNT_ROLES.map(r => {
                    const selected = userFormRole === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setUserFormRole(r.id)}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          selected
                            ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-300'
                        }`}
                      >
                        <div className="font-bold">{r.label}</div>
                        <div className={`text-[10px] mt-0.5 leading-snug ${selected ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'}`}>
                          {r.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {userFormRole === 'doctor' && doctors.length > 0 && (
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Vincular con Doctor(a) del equipo (opcional):
                  </span>
                  <select
                    value={userFormDoctorId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setUserFormDoctorId(id);
                      const doc = doctors.find(d => d.id === id);
                      if (doc && !userFormFullName.trim()) {
                        setUserFormFullName(doc.name);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                  >
                    <option value="">-- Sin vincular / usar nombre ingresado --</option>
                    {doctors.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.specialty})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Nombre Completo *:
                  </span>
                  <input
                    type="text"
                    required
                    value={userFormFullName}
                    onChange={(e) => setUserFormFullName(e.target.value)}
                    placeholder={
                      userFormRole === 'doctor'
                        ? 'Ej. Dr. Antonio Morera'
                        : userFormRole === 'secretaria'
                        ? 'Ej. Carolina Méndez'
                        : 'Ej. Dra. Administradora'
                    }
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Usuario de Acceso *:
                  </span>
                  <input
                    type="text"
                    required
                    value={userFormUsername}
                    onChange={(e) => setUserFormUsername(e.target.value)}
                    placeholder="Ej. secretaria1 / dr.morera"
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 font-mono"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {editingUser
                    ? 'Nueva Clave (dejar vacío para conservar la clave actual):'
                    : 'Clave de Acceso (mínimo 12 caracteres) *:'}
                </span>
                <div className="relative">
                  <input
                    type={showUserFormPass ? 'text' : 'password'}
                    required={!editingUser}
                    minLength={editingUser && !userFormPassword ? undefined : PASSWORD_MIN_LENGTH}
                    value={userFormPassword}
                    onChange={(e) => setUserFormPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full px-3 py-2 pr-9 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUserFormPass(p => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Mostrar clave"
                  >
                    {showUserFormPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={userFormActive}
                  onChange={(e) => setUserFormActive(e.target.checked)}
                  className="rounded text-sky-600"
                />
                <span>Cuenta activa (permitir inicio de sesión)</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={userFormSaving}
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg shadow-xs disabled:opacity-60"
                >
                  {userFormSaving
                    ? 'Guardando...'
                    : editingUser
                    ? 'Actualizar Usuario'
                    : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
