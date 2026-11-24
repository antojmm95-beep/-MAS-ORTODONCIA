import React, { useState } from 'react';
import { useDental } from '../context/DentalContext';
import { EquipmentItem, DescartableProduct, ProcedureCostTemplate } from '../types/dental';
import {
  calculateTreatmentFinancialBreakdown,
  calculateCostPerUse,
  buildEquipmentDepreciationItem,
} from '../utils/rendimientoCalc';
import {
  Cpu,
  Clock,
  DollarSign,
  Plus,
  Calculator,
  Layers,
  Package,
  CheckSquare,
  Square,
  Search,
  Pencil,
  Trash2,
  BookmarkPlus,
  Stethoscope,
  Building2,
  X,
} from 'lucide-react';

const TEMPLATE_BADGE_STYLES: Record<string, string> = {
  sky: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 hover:bg-sky-100',
  purple: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 hover:bg-purple-100',
  rose: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100',
  indigo: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100',
  amber: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100',
  teal: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800 hover:bg-teal-100',
};

const EQUIPMENT_CATEGORIES: Array<{ value: EquipmentItem['category']; label: string }> = [
  { value: 'unidad_dental', label: 'Unidad Dental / Sillón' },
  { value: 'compresor', label: 'Compresor Grado Médico' },
  { value: 'rayos_x', label: 'Rayos X / Sensor Digital' },
  { value: 'autoclave', label: 'Autoclave / Esterilización' },
  { value: 'lampara_fotocurado', label: 'Lámpara de Fotocurado' },
  { value: 'pieza_mano', label: 'Pieza de Mano / Micromotor' },
  { value: 'otro', label: 'Otro Equipamiento Clínico' },
];

export const RendimientoView: React.FC = () => {
  const {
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
    expenses,
    exchangeRate,
  } = useDental();

  // Tab: 'costo_sillon' | 'descartables' | 'depreciacion'
  const [activeTab, setActiveTab] = useState<'costo_sillon' | 'descartables' | 'depreciacion'>('costo_sillon');

  // Calculator params
  const [monthlyHours, setMonthlyHours] = useState<number>(160);
  const [numberOfChairs, setNumberOfChairs] = useState<number>(3);

  // Simulator params (Tab 1)
  const [simDurationMinutes, setSimDurationMinutes] = useState<number>(45);
  const [simMaterialCost, setSimMaterialCost] = useState<number>(12);
  const [simDoctorFeePercent, setSimDoctorFeePercent] = useState<number>(30);
  const [simClinicUtilityPercent, setSimClinicUtilityPercent] = useState<number>(25);

  // Descartables & Template Costing State (Tab 2)
  const [searchDescartable, setSearchDescartable] = useState<string>('');
  const [activeTemplateId, setActiveTemplateId] = useState<string>('tpl-resina-z350');
  const [procDurationMinutes, setProcDurationMinutes] = useState<number>(45);
  const [procDoctorFeePercent, setProcDoctorFeePercent] = useState<number>(30);
  const [procClinicUtilityPercent, setProcClinicUtilityPercent] = useState<number>(25);
  const [selectedItemsForProcedure, setSelectedItemsForProcedure] = useState<Record<string, number>>({
    'desc-1': 1,
    'desc-3': 1,
    'desc-5': 1,
    'desc-6': 1,
    'desc-7': 1,
    'desc-8': 1,
    'desc-10': 1,
    'desc-11': 1,
    'desc-12': 1,
    'desc-19': 1,
  });

  // Modal: Crear / Editar Descartable
  const [showDescartableModal, setShowDescartableModal] = useState<boolean>(false);
  const [editingDescartableId, setEditingDescartableId] = useState<string | null>(null);
  const [descCodeInput, setDescCodeInput] = useState<string>('');
  const [descNameInput, setDescNameInput] = useState<string>('');
  const [descBrandInput, setDescBrandInput] = useState<string>('');
  const [descSpecInput, setDescSpecInput] = useState<string>('');
  const [descPriceInput, setDescPriceInput] = useState<number>(10);
  const [descAppsInput, setDescAppsInput] = useState<number>(1);
  const [descStockInput, setDescStockInput] = useState<string>('Disponible');

  // Modal: Crear / Editar Plantilla Personalizada
  const [showTemplateModal, setShowTemplateModal] = useState<boolean>(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplNameInput, setTplNameInput] = useState<string>('');
  const [tplColorInput, setTplColorInput] = useState<ProcedureCostTemplate['badgeColor']>('indigo');
  const [tplDurationInput, setTplDurationInput] = useState<number>(45);
  const [tplDoctorPctInput, setTplDoctorPctInput] = useState<number>(30);
  const [tplClinicPctInput, setTplClinicPctInput] = useState<number>(25);

  // Modal: Crear / Editar Equipo (Depreciación)
  const [showEquipmentModal, setShowEquipmentModal] = useState<boolean>(false);
  const [editingEquipmentId, setEditingEquipmentId] = useState<string | null>(null);
  const [eqName, setEqName] = useState<string>('');
  const [eqCategory, setEqCategory] = useState<EquipmentItem['category']>('unidad_dental');
  const [eqPurchaseDate, setEqPurchaseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [eqPrice, setEqPrice] = useState<number>(3500);
  const [eqYears, setEqYears] = useState<number>(5);

  // Financial calculations (Rentabilidad y Costo Hora-Sillón)
  const safeMonthlyHours = Math.max(1, monthlyHours || 160);
  const safeChairs = Math.max(1, numberOfChairs || 1);
  const monthlyFixedExpenses = expenses.reduce((acc, curr) => acc + curr.amountUsd, 0);
  const totalEquipmentDepreciationMonthly = equipment.reduce((acc, curr) => acc + curr.monthlyDepreciationUsd, 0);

  const totalOperatingCostPerMonth = monthlyFixedExpenses + totalEquipmentDepreciationMonthly;
  const clinicCostPerHour = totalOperatingCostPerMonth / safeMonthlyHours;
  const chairCostPerHour = clinicCostPerHour / safeChairs;
  const chairCostPerMinute = chairCostPerHour / 60;

  // Simulator breakdown (Tab 1)
  const simChairCost = chairCostPerMinute * simDurationMinutes;
  const simBreakdown = calculateTreatmentFinancialBreakdown({
    materialsCost: simMaterialCost,
    chairCost: simChairCost,
    doctorFeePercent: simDoctorFeePercent,
    clinicUtilityPercent: simClinicUtilityPercent,
  });

  // Procedure Template & Descartables breakdown (Tab 2)
  const procSelectedProductsCount = Object.values(selectedItemsForProcedure).filter(q => q > 0).length;
  const procSelectedUnitsCount = Object.values(selectedItemsForProcedure).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const procMaterialsCost = Object.entries(selectedItemsForProcedure).reduce((sum, [id, qty]) => {
    if (qty <= 0) return sum;
    const it = descartables.find(d => d.id === id);
    return sum + (it ? it.costPerUse * qty : 0);
  }, 0);
  const procChairCost = chairCostPerMinute * procDurationMinutes;
  const procBreakdown = calculateTreatmentFinancialBreakdown({
    materialsCost: procMaterialsCost,
    chairCost: procChairCost,
    doctorFeePercent: procDoctorFeePercent,
    clinicUtilityPercent: procClinicUtilityPercent,
  });

  const activeTemplate = procedureTemplates.find(t => t.id === activeTemplateId);

  // Handlers: Descartables Modal
  const openCreateDescartableModal = () => {
    setEditingDescartableId(null);
    setDescCodeInput('');
    setDescNameInput('');
    setDescBrandInput('');
    setDescSpecInput('');
    setDescPriceInput(12);
    setDescAppsInput(1);
    setDescStockInput('Disponible');
    setShowDescartableModal(true);
  };

  const openEditDescartableModal = (item: DescartableProduct) => {
    setEditingDescartableId(item.id);
    setDescCodeInput(String(item.code));
    setDescNameInput(item.name);
    setDescBrandInput(item.brand);
    setDescSpecInput(item.specification);
    setDescPriceInput(item.price);
    setDescAppsInput(item.applications);
    setDescStockInput(item.inventory || 'Disponible');
    setShowDescartableModal(true);
  };

  const handleDescartableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!descNameInput.trim()) return;
    saveDescartable({
      id: editingDescartableId || undefined,
      code: descCodeInput ? parseInt(descCodeInput, 10) : undefined,
      name: descNameInput,
      brand: descBrandInput || 'Genérico',
      specification: descSpecInput || 'Presentación clínica',
      price: Number(descPriceInput) || 0,
      applications: Math.max(1, Number(descAppsInput) || 1),
      inventory: descStockInput || 'Disponible',
    });
    setShowDescartableModal(false);
  };

  // Handlers: Templates
  const handleSelectTemplate = (tpl: ProcedureCostTemplate) => {
    setActiveTemplateId(tpl.id);
    setSelectedItemsForProcedure({ ...tpl.items });
    setProcDurationMinutes(tpl.durationMinutes || 45);
    if (tpl.doctorFeePercent !== undefined) setProcDoctorFeePercent(tpl.doctorFeePercent);
    if (tpl.clinicUtilityPercent !== undefined) setProcClinicUtilityPercent(tpl.clinicUtilityPercent);
  };

  const openCreateTemplateModal = () => {
    setEditingTemplateId(null);
    setTplNameInput('');
    setTplColorInput('indigo');
    setTplDurationInput(procDurationMinutes);
    setTplDoctorPctInput(procDoctorFeePercent);
    setTplClinicPctInput(procClinicUtilityPercent);
    setShowTemplateModal(true);
  };

  const openEditTemplateModal = (tpl: ProcedureCostTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplNameInput(tpl.name);
    setTplColorInput(tpl.badgeColor || 'indigo');
    setTplDurationInput(tpl.durationMinutes);
    setTplDoctorPctInput(tpl.doctorFeePercent ?? procDoctorFeePercent);
    setTplClinicPctInput(tpl.clinicUtilityPercent ?? procClinicUtilityPercent);
    setShowTemplateModal(true);
  };

  const handleSaveTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplNameInput.trim()) return;
    const saved = saveProcedureTemplate({
      id: editingTemplateId || undefined,
      name: tplNameInput,
      badgeColor: tplColorInput,
      durationMinutes: tplDurationInput,
      doctorFeePercent: tplDoctorPctInput,
      clinicUtilityPercent: tplClinicPctInput,
      items: selectedItemsForProcedure,
      isCustom: editingTemplateId ? activeTemplate?.isCustom : true,
    });
    setActiveTemplateId(saved.id);
    setProcDurationMinutes(saved.durationMinutes);
    if (saved.doctorFeePercent !== undefined) setProcDoctorFeePercent(saved.doctorFeePercent);
    if (saved.clinicUtilityPercent !== undefined) setProcClinicUtilityPercent(saved.clinicUtilityPercent);
    setShowTemplateModal(false);
  };

  // Handlers: Equipment Modal
  const openCreateEquipmentModal = () => {
    setEditingEquipmentId(null);
    setEqName('');
    setEqCategory('unidad_dental');
    setEqPurchaseDate(new Date().toISOString().split('T')[0]);
    setEqPrice(3500);
    setEqYears(5);
    setShowEquipmentModal(true);
  };

  const openEditEquipmentModal = (eq: EquipmentItem) => {
    setEditingEquipmentId(eq.id);
    setEqName(eq.name);
    setEqCategory(eq.category);
    setEqPurchaseDate(eq.purchaseDate);
    setEqPrice(eq.purchasePriceUsd);
    setEqYears(eq.usefulLifeYears);
    setShowEquipmentModal(true);
  };

  const handleEquipmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim() || eqPrice <= 0 || eqYears <= 0) return;

    if (editingEquipmentId) {
      updateEquipment({
        id: editingEquipmentId,
        name: eqName,
        category: eqCategory,
        purchasePriceUsd: eqPrice,
        purchaseDate: eqPurchaseDate,
        usefulLifeYears: eqYears,
      });
    } else {
      addEquipment({
        name: eqName,
        category: eqCategory,
        purchasePriceUsd: eqPrice,
        purchaseDate: eqPurchaseDate,
        usefulLifeYears: eqYears,
      });
    }
    setShowEquipmentModal(false);
  };

  const previewEquipmentDep = buildEquipmentDepreciationItem({
    id: 'preview',
    name: eqName || 'Equipo',
    category: eqCategory,
    purchasePriceUsd: eqPrice,
    purchaseDate: eqPurchaseDate,
    usefulLifeYears: eqYears,
  });

  const previewCostPerUse = calculateCostPerUse(descPriceInput, descAppsInput);

  return (
    <div className="space-y-6">
      {/* Banner Rentabilidad */}
      <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-blue-900 text-white rounded-2xl p-6 shadow-md border border-sky-900/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[10px] font-black tracking-widest uppercase bg-sky-500/20 text-sky-300 border border-sky-400/30 rounded">
              RENTABILIDAD Y COSTEO CLÍNICO
            </span>
            <span className="text-xs text-sky-200">· Honorarios, Utilidad & Depreciación</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black tracking-tight mt-1">
            Rendimiento Clínico & Costo Hora-Sillón
          </h1>
          <p className="text-xs text-sky-200/80 max-w-2xl mt-1">
            Fórmula integral de costeo: Depreciación de activos + Gastos fijos + Insumos descartables + Honorarios Profesionales + Utilidad Neta de la Clínica.
          </p>
        </div>

        {/* Navigation tabs within module */}
        <div className="flex flex-wrap items-center gap-1.5 bg-black/30 p-1.5 rounded-xl border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('costo_sillon')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'costo_sillon'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-sky-200 hover:text-white hover:bg-white/5'
            }`}
          >
            Costo Hora-Sillón
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('descartables')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === 'descartables'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-sky-200 hover:text-white hover:bg-white/5'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Inventario Descartables</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('depreciacion')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'depreciacion'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-sky-200 hover:text-white hover:bg-white/5'
            }`}
          >
            Depreciación Equipos
          </button>
        </div>
      </div>

      {/* TAB 1: COSTO HORA-SILLÓN & HONORARIOS + UTILIDAD CLÍNICA */}
      {activeTab === 'costo_sillon' && (
        <div className="space-y-6">
          {/* Key Metric Gauges */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Costo Operativo por Minuto</span>
                <Clock className="w-4 h-4 text-sky-600" />
              </div>
              <div className="mt-2 text-2xl font-black text-sky-600 dark:text-sky-400 font-mono tabular-nums">
                ${chairCostPerMinute.toFixed(2)} USD/min
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                ≈ Bs. {(chairCostPerMinute * exchangeRate).toFixed(2)} / minuto
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                Por cada sillón activo ({safeChairs} consultorios)
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Costo Hora-Sillón</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                ${chairCostPerHour.toFixed(2)} USD/hora
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                ≈ Bs. {(chairCostPerHour * exchangeRate).toFixed(2)} / hora
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                Base: {safeMonthlyHours} horas productivas/mes
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Gastos Fijos + Depreciación</span>
                <Layers className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
                ${totalOperatingCostPerMonth.toFixed(2)} USD
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                Fijo: ${monthlyFixedExpenses.toFixed(0)} | Deprec: ${totalEquipmentDepreciationMonthly.toFixed(2)}
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                Gasto global mensual de la clínica
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Capacidad Instalada</span>
                <Cpu className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={numberOfChairs}
                  onChange={(e) => setNumberOfChairs(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  aria-label="Número de consultorios"
                  className="w-16 px-2 py-1 text-lg font-black font-mono text-amber-600 dark:text-amber-400 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">Consultorios</span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                <span>Hrs/mes:</span>
                <input
                  type="number"
                  min={40}
                  max={400}
                  step={10}
                  value={monthlyHours}
                  onChange={(e) => setMonthlyHours(Math.max(40, parseInt(e.target.value, 10) || 160))}
                  aria-label="Horas productivas mensuales"
                  className="w-16 px-1.5 py-0.5 font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                />
                <span>({safeMonthlyHours * safeChairs}h totales)</span>
              </div>
            </div>
          </div>

          {/* SIMULADOR DE PRESUPUESTO & HONORARIOS / UTILIDAD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-sky-600" />
                  <span>Calculadora de Rentabilidad, Honorarios y Utilidad</span>
                </h3>
                <span className="text-[11px] font-mono text-sky-600 bg-sky-50 dark:bg-sky-950 px-2 py-0.5 rounded">
                  Costeo Clínico
                </span>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Duración Estimada en Sillón (minutos):
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="15"
                      max="180"
                      step="5"
                      value={simDurationMinutes}
                      onChange={(e) => setSimDurationMinutes(parseInt(e.target.value, 10))}
                      className="flex-1"
                    />
                    <span className="w-20 px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded text-center font-mono font-bold text-slate-900 dark:text-white">
                      {simDurationMinutes} min
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Costo de Materiales / Insumos Dentales ($ USD):
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={simMaterialCost}
                    onChange={(e) => setSimMaterialCost(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg outline-none font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Resina, fresas, anestesia, baberos, eyector o importe calculado desde Descartables.
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20">
                    <label className="font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5 mb-1.5">
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>Honorarios Profesionales (%)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min="0"
                        max="70"
                        step="5"
                        value={simDoctorFeePercent}
                        onChange={(e) => setSimDoctorFeePercent(parseInt(e.target.value, 10))}
                        className="flex-1"
                      />
                      <span className="w-14 px-2 py-1 bg-white dark:bg-slate-800 rounded text-center font-mono font-black text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                        {simDoctorFeePercent}%
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20">
                    <label className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 mb-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Utilidad de la Clínica (%)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min="0"
                        max="70"
                        step="5"
                        value={simClinicUtilityPercent}
                        onChange={(e) => setSimClinicUtilityPercent(parseInt(e.target.value, 10))}
                        className="flex-1"
                      />
                      <span className="w-14 px-2 py-1 bg-white dark:bg-slate-800 rounded text-center font-mono font-black text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                        {simClinicUtilityPercent}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Results breakdown */}
            <div className="bg-gradient-to-br from-sky-50 to-white dark:from-slate-800/80 dark:to-slate-900 border border-sky-200/70 dark:border-sky-900/40 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold text-sky-800 dark:text-sky-300 uppercase tracking-wider">
                  Desglose Financiero: Costo + Honorarios + Utilidad
                </span>

                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-sky-200/60 dark:border-slate-700">
                    <span className="text-slate-600 dark:text-slate-400">Costo de Tiempo en Sillón ({simDurationMinutes} min):</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">${simBreakdown.chairCost.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-sky-200/60 dark:border-slate-700">
                    <span className="text-slate-600 dark:text-slate-400">Costo de Insumos / Materiales:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">${simBreakdown.materialsCost.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-sky-200/60 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-300 font-bold">Costo Real Directo (Punto de Equilibrio):</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400">${simBreakdown.breakEvenCost.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-sky-200/60 dark:border-slate-700">
                    <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                      Honorarios Profesionales ({simBreakdown.doctorFeePercent}%):
                    </span>
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      ${simBreakdown.doctorFeeUsd.toFixed(2)} USD
                      <span className="text-[10px] text-slate-400 ml-1">
                        (Bs. {(simBreakdown.doctorFeeUsd * exchangeRate).toFixed(2)})
                      </span>
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-sky-200/60 dark:border-slate-700">
                    <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      Utilidad Neta de la Clínica ({simBreakdown.clinicUtilityPercent}%):
                    </span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      ${simBreakdown.clinicUtilityUsd.toFixed(2)} USD
                      <span className="text-[10px] text-slate-400 ml-1">
                        (Bs. {(simBreakdown.clinicUtilityUsd * exchangeRate).toFixed(2)})
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 p-4 bg-white dark:bg-slate-800 rounded-xl border border-sky-200 dark:border-slate-700">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Precio de Venta Sugerido al Paciente:</span>
                  <span className="font-bold text-sky-700 dark:text-sky-300">
                    Margen Total {simBreakdown.totalMarginPercent}% ({simBreakdown.doctorFeePercent}% Hon. + {simBreakdown.clinicUtilityPercent}% Clín.)
                  </span>
                </div>
                <div className="text-3xl font-black text-sky-700 dark:text-sky-300 font-mono mt-1">
                  ${simBreakdown.suggestedPrice.toFixed(2)} USD
                </div>
                <div className="text-xs font-mono text-slate-500 mt-0.5">
                  ≈ Bs. {(simBreakdown.suggestedPrice * exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVENTARIO DE INSUMOS & LO DESCARTABLE + PLANTILLAS PERSONALIZADAS */}
      {activeTab === 'descartables' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            {/* Title + Action Buttons */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Package className="w-4 h-4 text-sky-600" />
                  <span>Catálogo de Insumos & Lo Descartable</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Agregue productos, ajuste precios de empaque y arme plantillas clínicas personalizadas con cálculo de Honorarios y Utilidad.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openCreateDescartableModal}
                  className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar Producto / Insumo</span>
                </button>

                <button
                  type="button"
                  onClick={openCreateTemplateModal}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs transition"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>+ Crear Plantilla Personalizada</span>
                </button>
              </div>
            </div>

            {/* Plantillas Predefinidas y Personalizadas */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Plantillas Clínicas ({procedureTemplates.length}):
                </span>
                {activeTemplate && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-slate-500">Activa: <strong className="text-slate-800 dark:text-white">{activeTemplate.name}</strong></span>
                    <button
                      type="button"
                      onClick={() => openEditTemplateModal(activeTemplate)}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 font-semibold flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Actualizar Plantilla</span>
                    </button>
                    {activeTemplate.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          deleteProcedureTemplate(activeTemplate.id);
                          setActiveTemplateId('');
                        }}
                        className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 hover:bg-rose-100 font-semibold flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Eliminar</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {procedureTemplates.map((tpl) => {
                  const isActive = tpl.id === activeTemplateId;
                  const badgeStyle = TEMPLATE_BADGE_STYLES[tpl.badgeColor || 'sky'] || TEMPLATE_BADGE_STYLES.sky;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`px-2.5 py-1.5 text-[11px] font-bold border rounded-lg transition flex items-center gap-1.5 ${badgeStyle} ${
                        isActive ? 'ring-2 ring-sky-500 ring-offset-1 dark:ring-offset-slate-900 shadow-xs' : ''
                      }`}
                    >
                      <span>{tpl.name}</span>
                      {tpl.isCustom && (
                        <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-white/70 dark:bg-black/30">
                          Custom
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Controls for Procedure Duration + Honorarios + Utilidad Clínica */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700 text-xs">
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Duración Sillón en Plantilla (min):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={300}
                    step={5}
                    value={procDurationMinutes}
                    onChange={(e) => setProcDurationMinutes(Math.max(5, parseInt(e.target.value, 10) || 45))}
                    className="w-24 px-2.5 py-1.5 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <span className="text-[11px] text-slate-500 font-mono">
                    @ ${chairCostPerHour.toFixed(2)}/h
                  </span>
                </div>
              </div>

              <div>
                <label className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1 mb-1">
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>Honorarios Profesionales (%):</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step={1}
                    value={procDoctorFeePercent}
                    onChange={(e) => setProcDoctorFeePercent(Math.max(0, Math.min(80, parseFloat(e.target.value) || 0)))}
                    className="w-24 px-2.5 py-1.5 border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 rounded-lg font-mono font-bold text-indigo-700 dark:text-indigo-300"
                  />
                  <span className="text-[11px] text-slate-500">Comisión odontólogo</span>
                </div>
              </div>

              <div>
                <label className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mb-1">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Utilidad de la Clínica (%):</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step={1}
                    value={procClinicUtilityPercent}
                    onChange={(e) => setProcClinicUtilityPercent(Math.max(0, Math.min(80, parseFloat(e.target.value) || 0)))}
                    className="w-24 px-2.5 py-1.5 border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 rounded-lg font-mono font-bold text-emerald-700 dark:text-emerald-300"
                  />
                  <span className="text-[11px] text-slate-500">Margen neto clínica</span>
                </div>
              </div>
            </div>

            {/* Cost Summary Box for Current Selected Procedure */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 bg-sky-50/70 dark:bg-sky-950/30 rounded-xl border border-sky-100 dark:border-sky-900/40 text-xs">
              <div>
                <span className="text-[11px] text-sky-800 dark:text-sky-300 font-medium block">Costo Directo Insumos:</span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  ${procBreakdown.materialsCost.toFixed(2)} USD
                </span>
                <span className="text-[10px] text-slate-500 block">
                  {procSelectedProductsCount} productos ({procSelectedUnitsCount} unds)
                </span>
              </div>

              <div>
                <span className="text-[11px] text-sky-800 dark:text-sky-300 font-medium block">
                  Costo Sillón ({procDurationMinutes} min) + Directo:
                </span>
                <span className="text-lg font-black text-rose-600 dark:text-rose-400 font-mono">
                  ${procBreakdown.breakEvenCost.toFixed(2)} USD
                </span>
                <span className="text-[10px] text-slate-500 block">
                  Sillón: ${procBreakdown.chairCost.toFixed(2)} (Punto equilibrio)
                </span>
              </div>

              <div>
                <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-bold block">
                  Honorarios Profesionales ({procBreakdown.doctorFeePercent}%):
                </span>
                <span className="text-lg font-black text-indigo-700 dark:text-indigo-300 font-mono">
                  ${procBreakdown.doctorFeeUsd.toFixed(2)} USD
                </span>
                <span className="text-[10px] text-slate-500 block">
                  ≈ Bs. {(procBreakdown.doctorFeeUsd * exchangeRate).toFixed(2)}
                </span>
              </div>

              <div>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold block">
                  Utilidad Clínica ({procBreakdown.clinicUtilityPercent}%):
                </span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  ${procBreakdown.clinicUtilityUsd.toFixed(2)} USD
                </span>
                <span className="text-[10px] text-slate-500 block">
                  ≈ Bs. {(procBreakdown.clinicUtilityUsd * exchangeRate).toFixed(2)}
                </span>
              </div>

              <div className="bg-sky-600 text-white p-3 rounded-lg flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100 block">
                    Precio Final Sugerido:
                  </span>
                  <span className="text-xl font-black font-mono">
                    ${procBreakdown.suggestedPrice.toFixed(2)} USD
                  </span>
                </div>
                <span className="text-[10px] text-sky-100 mt-0.5 font-mono">
                  ≈ Bs. {(procBreakdown.suggestedPrice * exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Filter and Search */}
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar insumo por nombre, marca (3M, Morelli, Ethicon, Septodont...) o especificación..."
                  value={searchDescartable}
                  onChange={(e) => setSearchDescartable(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-xl outline-none focus:border-sky-500"
                />
              </div>

              <button
                type="button"
                onClick={() => setSelectedItemsForProcedure({})}
                className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
              >
                Limpiar Selección
              </button>
            </div>

            {/* Table of Descartables */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-800/80 font-bold text-slate-700 dark:text-slate-300">
                  <tr>
                    <th className="p-3 w-12 text-center">Sel.</th>
                    <th className="p-3">Código</th>
                    <th className="p-3">Producto / Insumo</th>
                    <th className="p-3">Marca</th>
                    <th className="p-3">Especificación / Presentación</th>
                    <th className="p-3 text-right">Precio Empaque ($)</th>
                    <th className="p-3 text-center">Rendimiento / Usos</th>
                    <th className="p-3 text-right font-black text-sky-700 dark:text-sky-300">Costo Directo x Uso</th>
                    <th className="p-3 text-center">Cant.</th>
                    <th className="p-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                  {descartables
                    .filter(d =>
                      !searchDescartable ||
                      d.name.toLowerCase().includes(searchDescartable.toLowerCase()) ||
                      d.brand.toLowerCase().includes(searchDescartable.toLowerCase()) ||
                      d.specification.toLowerCase().includes(searchDescartable.toLowerCase()) ||
                      String(d.code).includes(searchDescartable)
                    )
                    .map((item) => {
                      const qty = selectedItemsForProcedure[item.id] || 0;
                      const isSelected = qty > 0;
                      return (
                        <tr
                          key={item.id}
                          className={`transition ${isSelected ? 'bg-sky-50/50 dark:bg-sky-950/20' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'}`}
                        >
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedItemsForProcedure(prev => ({
                                  ...prev,
                                  [item.id]: isSelected ? 0 : 1,
                                }));
                              }}
                              className="text-sky-600 hover:scale-110 transition"
                            >
                              {isSelected ? <CheckSquare className="w-4 h-4 text-sky-600" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </button>
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-500">#{item.code}</td>
                          <td className="p-3 font-bold text-slate-900 dark:text-white">
                            {item.name}
                            {item.isCustom && (
                              <span className="ml-1.5 px-1.5 py-0.5 text-[9px] font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 rounded">
                                Personalizado
                              </span>
                            )}
                          </td>
                          <td className="p-3 font-semibold text-sky-700 dark:text-sky-300">{item.brand}</td>
                          <td className="p-3 text-slate-600 dark:text-slate-400">{item.specification}</td>
                          <td className="p-3 text-right font-mono font-semibold">${item.price.toFixed(2)}</td>
                          <td className="p-3 text-center">
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800">
                              {item.applications} {item.applications === 1 ? 'uso' : 'aplicaciones'}
                            </span>
                          </td>
                          <td className="p-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            ${item.costPerUse.toFixed(2)}
                          </td>
                          <td className="p-3 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedItemsForProcedure(prev => ({
                                  ...prev,
                                  [item.id]: Math.max(0, (prev[item.id] || 0) - 1),
                                }))}
                                className="w-6 h-6 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-xs"
                              >
                                -
                              </button>
                              <span className="w-7 text-center font-mono font-bold">{qty}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedItemsForProcedure(prev => ({
                                  ...prev,
                                  [item.id]: (prev[item.id] || 0) + 1,
                                }))}
                                className="w-6 h-6 rounded bg-sky-600 text-white flex items-center justify-center font-bold text-xs"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="p-3 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditDescartableModal(item)}
                                title="Editar producto y precio"
                                aria-label={`Editar ${item.name}`}
                                className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  deleteDescartable(item.id);
                                  setSelectedItemsForProcedure(prev => {
                                    const copy = { ...prev };
                                    delete copy[item.id];
                                    return copy;
                                  });
                                }}
                                title="Eliminar producto"
                                aria-label={`Eliminar ${item.name}`}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DEPRECIACIÓN DE EQUIPOS */}
      {activeTab === 'depreciacion' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-600" />
                <span>Inventario & Depreciación de Equipos Odontológicos</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cálculo de alícuota mensual y por hora. Puede agregar nuevos activos o modificar los precios y vida útil existentes.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateEquipmentModal}
              className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo Equipo</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/80 dark:bg-slate-800/80 font-bold text-slate-700 dark:text-slate-300">
                <tr>
                  <th className="p-3">Equipo / Activo</th>
                  <th className="p-3">Categoría</th>
                  <th className="p-3">Fecha Compra</th>
                  <th className="p-3 text-right">Precio Compra ($)</th>
                  <th className="p-3 text-center">Vida Útil</th>
                  <th className="p-3 text-right">Deprec. Mensual ($)</th>
                  <th className="p-3 text-right">Deprec. Hora ($)</th>
                  <th className="p-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                {equipment.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-semibold">{eq.name}</td>
                    <td className="p-3 text-slate-500 uppercase text-[10px] font-bold">{eq.category.replace(/_/g, ' ')}</td>
                    <td className="p-3 font-mono text-[11px]">{eq.purchaseDate}</td>
                    <td className="p-3 text-right font-mono font-bold">${eq.purchasePriceUsd.toFixed(2)}</td>
                    <td className="p-3 text-center font-bold text-sky-600">{eq.usefulLifeYears} años</td>
                    <td className="p-3 text-right font-mono font-bold text-amber-600">${eq.monthlyDepreciationUsd.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-600">${eq.hourlyDepreciationUsd.toFixed(2)}/h</td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditEquipmentModal(eq)}
                          title="Editar precio y vida útil"
                          aria-label={`Editar equipo ${eq.name}`}
                          className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteEquipment(eq.id)}
                          title="Eliminar equipo"
                          aria-label={`Eliminar equipo ${eq.name}`}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                <tr>
                  <td colSpan={5} className="p-3 text-right uppercase text-[11px]">Total Depreciación de Equipos:</td>
                  <td className="p-3 text-right font-mono font-black text-amber-600 text-sm">
                    ${totalEquipmentDepreciationMonthly.toFixed(2)}/mes
                  </td>
                  <td className="p-3 text-right font-mono font-black text-emerald-600 text-sm">
                    ${(totalEquipmentDepreciationMonthly / safeMonthlyHours).toFixed(2)}/h
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: AGREGAR / EDITAR PRODUCTO DESCARTABLE */}
      {showDescartableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-xl">
            <div className="p-4 bg-sky-600 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingDescartableId ? 'Modificar Producto / Precio en Inventario' : 'Agregar Nuevo Producto Descartable'}
              </h3>
              <button type="button" onClick={() => setShowDescartableModal(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleDescartableSubmit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Nombre del Producto / Insumo:</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Arco NiTi Superelástico .016"
                    value={descNameInput}
                    onChange={(e) => setDescNameInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Código # (opc.):</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Auto"
                    value={descCodeInput}
                    onChange={(e) => setDescCodeInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Marca / Fabricante:</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. 3M ESPE, Morelli, Ethicon"
                    value={descBrandInput}
                    onChange={(e) => setDescBrandInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Stock / Inventario:</label>
                  <input
                    type="text"
                    placeholder="Ej. 15 cajas"
                    value={descStockInput}
                    onChange={(e) => setDescStockInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Especificación / Presentación:</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Paquete x 10 unidades / Jeringa 4g"
                  value={descSpecInput}
                  onChange={(e) => setDescSpecInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Precio Empaque ($ USD):</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={descPriceInput}
                    onChange={(e) => setDescPriceInput(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Rendimiento (Usos / Aplicaciones):</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={descAppsInput}
                    onChange={(e) => setDescAppsInput(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">Costo Directo Calculado x Uso:</span>
                <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400">
                  ${previewCostPerUse.toFixed(2)} USD
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDescartableModal(false)}
                  className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl"
                >
                  {editingDescartableId ? 'Guardar Cambios' : 'Agregar Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREAR / EDITAR PLANTILLA PERSONALIZADA */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-indigo-600 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingTemplateId ? 'Actualizar Plantilla de Costeo' : 'Guardar Nueva Plantilla Personalizada'}
              </h3>
              <button type="button" onClick={() => setShowTemplateModal(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTemplateSubmit} className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl text-indigo-800 dark:text-indigo-200">
                Se guardarán los <strong>{procSelectedProductsCount} productos ({procSelectedUnitsCount} unidades)</strong> seleccionados actualmente en la tabla.
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Nombre de la Plantilla:</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Ortodoncia Autoligado Estética"
                  value={tplNameInput}
                  onChange={(e) => setTplNameInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Duración Sillón (min):</label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    step={5}
                    required
                    value={tplDurationInput}
                    onChange={(e) => setTplDurationInput(parseInt(e.target.value, 10) || 45)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Color de Etiqueta:</label>
                  <select
                    value={tplColorInput}
                    onChange={(e) => setTplColorInput(e.target.value as ProcedureCostTemplate['badgeColor'])}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="indigo">Índigo</option>
                    <option value="sky">Azul Clínico</option>
                    <option value="emerald">Esmeralda</option>
                    <option value="purple">Púrpura</option>
                    <option value="rose">Rosa</option>
                    <option value="amber">Ámbar</option>
                    <option value="teal">Turquesa</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Honorarios Profesionales (%):</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={tplDoctorPctInput}
                    onChange={(e) => setTplDoctorPctInput(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Utilidad Clínica (%):</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={tplClinicPctInput}
                    onChange={(e) => setTplClinicPctInput(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(false)}
                  className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl"
                >
                  {editingTemplateId ? 'Actualizar Plantilla' : 'Guardar Plantilla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR / EDITAR EQUIPO ODONTOLÓGICO */}
      {showEquipmentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-sky-600 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingEquipmentId ? 'Modificar Equipo y Precio de Compra' : 'Registrar Nuevo Equipo Odontológico'}
              </h3>
              <button type="button" onClick={() => setShowEquipmentModal(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEquipmentSubmit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Nombre del Equipo:</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Sillón Dental Gnatus G3"
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Categoría:</label>
                  <select
                    value={eqCategory}
                    onChange={(e) => setEqCategory(e.target.value as EquipmentItem['category'])}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {EQUIPMENT_CATEGORIES.map(cat => (
                      <option key={cat.value} value={cat.value}>{cat.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Fecha Compra:</label>
                  <input
                    type="date"
                    required
                    value={eqPurchaseDate}
                    onChange={(e) => setEqPurchaseDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Precio Compra ($ USD):</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={eqPrice}
                    onChange={(e) => setEqPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Vida Útil (Años):</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    required
                    value={eqYears}
                    onChange={(e) => setEqYears(Math.max(1, parseInt(e.target.value, 10) || 5))}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl flex items-center justify-between">
                <span className="font-semibold text-amber-800 dark:text-amber-300">Depreciación Estimada:</span>
                <span className="font-black font-mono text-amber-700 dark:text-amber-300">
                  ${previewEquipmentDep.monthlyDepreciationUsd.toFixed(2)}/mes (${previewEquipmentDep.hourlyDepreciationUsd.toFixed(2)}/h)
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEquipmentModal(false)}
                  className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl"
                >
                  {editingEquipmentId ? 'Guardar Cambios' : 'Guardar Equipo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
