import type { DescartableProduct, EquipmentItem, ProcedureCostTemplate } from '../types/dental';

const round2 = (n: number): number => {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
};

const clamp = (n: number, min: number, max: number): number => {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
};

export function calculateCostPerUse(price: number, applications: number): number {
  const safePrice = Number.isFinite(price) && price > 0 ? price : 0;
  const safeApps = Number.isFinite(applications) && applications >= 1 ? Math.floor(applications) : 1;
  return round2(safePrice / safeApps);
}

export interface EquipmentInput {
  id?: string;
  name: string;
  category: EquipmentItem['category'];
  purchasePriceUsd: number;
  purchaseDate?: string;
  usefulLifeYears: number;
}

export function buildEquipmentDepreciationItem(
  input: EquipmentInput,
  monthlyOperatingHours = 160
): EquipmentItem {
  const safePrice = Number.isFinite(input.purchasePriceUsd) && input.purchasePriceUsd > 0
    ? round2(input.purchasePriceUsd)
    : 0;
  const safeYears = Number.isFinite(input.usefulLifeYears) && input.usefulLifeYears >= 1
    ? Math.min(50, Math.round(input.usefulLifeYears))
    : 1;
  const safeHours = Number.isFinite(monthlyOperatingHours) && monthlyOperatingHours >= 1
    ? monthlyOperatingHours
    : 160;

  const monthlyDep = round2(safePrice / (safeYears * 12));
  const hourlyDep = round2(monthlyDep / safeHours);

  return {
    id: input.id || `eq-${Date.now()}`,
    name: input.name.trim(),
    category: input.category,
    purchasePriceUsd: safePrice,
    purchaseDate: input.purchaseDate || new Date().toISOString().split('T')[0],
    usefulLifeYears: safeYears,
    monthlyDepreciationUsd: monthlyDep,
    hourlyDepreciationUsd: hourlyDep,
  };
}

export interface TreatmentFinancialInput {
  materialsCost: number;
  chairCost: number;
  doctorFeePercent: number;
  clinicUtilityPercent: number;
}

export interface TreatmentFinancialBreakdown {
  materialsCost: number;
  chairCost: number;
  breakEvenCost: number;
  doctorFeePercent: number;
  clinicUtilityPercent: number;
  totalMarginPercent: number;
  doctorFeeUsd: number;
  clinicUtilityUsd: number;
  suggestedPrice: number;
}

export function calculateTreatmentFinancialBreakdown(
  input: TreatmentFinancialInput
): TreatmentFinancialBreakdown {
  const materialsCost = round2(Math.max(0, Number.isFinite(input.materialsCost) ? input.materialsCost : 0));
  const chairCost = round2(Math.max(0, Number.isFinite(input.chairCost) ? input.chairCost : 0));
  const breakEvenCost = round2(materialsCost + chairCost);

  const rawDoctorPct = clamp(input.doctorFeePercent, 0, 85);
  const rawClinicPct = clamp(input.clinicUtilityPercent, 0, 85);

  let doctorFeePercent = rawDoctorPct;
  let clinicUtilityPercent = rawClinicPct;

  const rawSum = rawDoctorPct + rawClinicPct;
  if (rawSum > 90) {
    // Escala proporcional para mantener suma <= 90% y evitar precios infinitos
    const factor = 90 / rawSum;
    doctorFeePercent = round2(rawDoctorPct * factor);
    clinicUtilityPercent = round2(90 - doctorFeePercent);
  }

  const totalMarginPercent = round2(doctorFeePercent + clinicUtilityPercent);

  if (breakEvenCost <= 0) {
    return {
      materialsCost,
      chairCost,
      breakEvenCost: 0,
      doctorFeePercent,
      clinicUtilityPercent,
      totalMarginPercent,
      doctorFeeUsd: 0,
      clinicUtilityUsd: 0,
      suggestedPrice: 0,
    };
  }

  const suggestedPrice = totalMarginPercent > 0
    ? round2(breakEvenCost / (1 - totalMarginPercent / 100))
    : breakEvenCost;

  const doctorFeeUsd = round2(suggestedPrice * (doctorFeePercent / 100));
  const clinicUtilityUsd = Math.max(0, round2(suggestedPrice - breakEvenCost - doctorFeeUsd));

  return {
    materialsCost,
    chairCost,
    breakEvenCost,
    doctorFeePercent,
    clinicUtilityPercent,
    totalMarginPercent,
    doctorFeeUsd,
    clinicUtilityUsd,
    suggestedPrice,
  };
}

export interface DescartableInput {
  id?: string;
  code?: number;
  name: string;
  brand: string;
  specification: string;
  price: number;
  applications: number;
  inventory: string;
  isCustom?: boolean;
}

export function upsertDescartableProduct(
  list: DescartableProduct[],
  input: DescartableInput
): { nextList: DescartableProduct[]; item: DescartableProduct } {
  const safePrice = round2(Math.max(0, Number.isFinite(input.price) ? input.price : 0));
  const safeApps = Number.isFinite(input.applications) && input.applications >= 1
    ? Math.floor(input.applications)
    : 1;
  const costPerUse = calculateCostPerUse(safePrice, safeApps);

  const existing = input.id ? list.find(d => d.id === input.id) : undefined;
  if (existing) {
    const updated: DescartableProduct = {
      ...existing,
      code: input.code && input.code > 0 ? Math.floor(input.code) : existing.code,
      name: input.name.trim(),
      brand: input.brand.trim(),
      specification: input.specification.trim(),
      price: safePrice,
      applications: safeApps,
      inventory: input.inventory.trim() || existing.inventory,
      costPerUse,
    };
    return {
      nextList: list.map(d => (d.id === existing.id ? updated : d)),
      item: updated,
    };
  }

  const maxCode = list.reduce((max, d) => (d.code > max ? d.code : max), 100);
  const created: DescartableProduct = {
    id: input.id || `desc-custom-${Date.now()}`,
    code: input.code && input.code > 0 ? Math.floor(input.code) : maxCode + 1,
    name: input.name.trim(),
    brand: input.brand.trim() || 'Genérico',
    specification: input.specification.trim() || 'Presentación clínica',
    price: safePrice,
    applications: safeApps,
    inventory: input.inventory.trim() || 'Disponible',
    costPerUse,
    isCustom: input.isCustom !== undefined ? input.isCustom : true,
  };

  return {
    nextList: [created, ...list],
    item: created,
  };
}

export function removeDescartableProduct(
  list: DescartableProduct[],
  id: string
): DescartableProduct[] {
  return list.filter(d => d.id !== id);
}

export function upsertEquipmentItem(
  list: EquipmentItem[],
  input: EquipmentInput,
  monthlyOperatingHours = 160
): { nextList: EquipmentItem[]; item: EquipmentItem } {
  const built = buildEquipmentDepreciationItem(input, monthlyOperatingHours);
  const exists = list.some(e => e.id === built.id);
  if (exists) {
    return {
      nextList: list.map(e => (e.id === built.id ? built : e)),
      item: built,
    };
  }
  return {
    nextList: [...list, built],
    item: built,
  };
}

export function removeEquipmentItem(list: EquipmentItem[], id: string): EquipmentItem[] {
  return list.filter(e => e.id !== id);
}

export function cleanTemplateItems(items: Record<string, number>): Record<string, number> {
  const cleaned: Record<string, number> = {};
  Object.entries(items).forEach(([key, qty]) => {
    const safeQty = Math.floor(qty);
    if (Number.isFinite(safeQty) && safeQty > 0) {
      cleaned[key] = safeQty;
    }
  });
  return cleaned;
}

export interface ProcedureTemplateInput {
  id?: string;
  name: string;
  badgeColor?: ProcedureCostTemplate['badgeColor'];
  durationMinutes: number;
  items: Record<string, number>;
  doctorFeePercent?: number;
  clinicUtilityPercent?: number;
  isCustom?: boolean;
}

export function upsertProcedureTemplate(
  list: ProcedureCostTemplate[],
  input: ProcedureTemplateInput
): { nextList: ProcedureCostTemplate[]; template: ProcedureCostTemplate } {
  const existing = input.id ? list.find(t => t.id === input.id) : undefined;
  const safeDuration = clamp(Math.round(input.durationMinutes || 45), 5, 480);
  const cleanedItems = cleanTemplateItems(input.items);

  if (existing) {
    const updated: ProcedureCostTemplate = {
      ...existing,
      name: input.name.trim(),
      badgeColor: input.badgeColor || existing.badgeColor || 'sky',
      durationMinutes: safeDuration,
      items: cleanedItems,
      doctorFeePercent: input.doctorFeePercent ?? existing.doctorFeePercent,
      clinicUtilityPercent: input.clinicUtilityPercent ?? existing.clinicUtilityPercent,
    };
    return {
      nextList: list.map(t => (t.id === existing.id ? updated : t)),
      template: updated,
    };
  }

  const created: ProcedureCostTemplate = {
    id: input.id || `tpl-custom-${Date.now()}`,
    name: input.name.trim(),
    badgeColor: input.badgeColor || 'indigo',
    durationMinutes: safeDuration,
    items: cleanedItems,
    doctorFeePercent: input.doctorFeePercent ?? 30,
    clinicUtilityPercent: input.clinicUtilityPercent ?? 25,
    isCustom: input.isCustom !== undefined ? input.isCustom : true,
  };

  return {
    nextList: [...list, created],
    template: created,
  };
}

export function removeProcedureTemplate(
  list: ProcedureCostTemplate[],
  id: string
): ProcedureCostTemplate[] {
  return list.filter(t => t.id !== id);
}

export function mergeSeededById<T extends { id: string }>(
  stored: T[],
  defaults: T[]
): T[] {
  const existingIds = new Set(stored.map(item => item.id));
  const missingDefaults = defaults.filter(item => !existingIds.has(item.id));
  return [...stored, ...missingDefaults];
}
