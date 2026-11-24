import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCostPerUse,
  buildEquipmentDepreciationItem,
  calculateTreatmentFinancialBreakdown,
  upsertDescartableProduct,
  removeDescartableProduct,
  upsertEquipmentItem,
  removeEquipmentItem,
  upsertProcedureTemplate,
  removeProcedureTemplate,
  mergeSeededById,
} from './rendimientoCalc';
import { DEFAULT_PROCEDURE_TEMPLATES, INITIAL_DESCARTABLES, INITIAL_EQUIPMENT } from '../data/mockData';

describe('rendimientoCalc - Descartables & Cost Per Use', () => {
  it('calculates cost per use accurately and guards against zero applications', () => {
    assert.equal(calculateCostPerUse(38, 30), 1.27);
    assert.equal(calculateCostPerUse(45, 60), 0.75);
    assert.equal(calculateCostPerUse(10, 0), 10);
    assert.equal(calculateCostPerUse(-5, 4), 0);
  });

  it('adds a new disposable product with auto-incremented code and calculated costPerUse', () => {
    const { nextList, item } = upsertDescartableProduct(INITIAL_DESCARTABLES, {
      name: 'Banda Matriz Metálica Automatrix',
      brand: 'Dentsply Sirona',
      specification: 'Caja 24 bandas',
      price: 48,
      applications: 24,
      inventory: '3 cajas',
    });

    assert.equal(nextList.length, INITIAL_DESCARTABLES.length + 1);
    assert.equal(item.code, 137);
    assert.equal(item.costPerUse, 2);
    assert.equal(item.isCustom, true);
  });

  it('updates an existing disposable product price and applications and recalculates costPerUse', () => {
    const target = INITIAL_DESCARTABLES[4]; // Resina Z350: $38 / 30 apps
    const { nextList, item } = upsertDescartableProduct(INITIAL_DESCARTABLES, {
      id: target.id,
      name: target.name,
      brand: target.brand,
      specification: target.specification,
      price: 60,
      applications: 25,
      inventory: '20 jeringas',
    });

    assert.equal(nextList.length, INITIAL_DESCARTABLES.length);
    assert.equal(item.price, 60);
    assert.equal(item.applications, 25);
    assert.equal(item.costPerUse, 2.4);
  });

  it('removes a disposable product by id', () => {
    const filtered = removeDescartableProduct(INITIAL_DESCARTABLES, 'desc-1');
    assert.equal(filtered.length, INITIAL_DESCARTABLES.length - 1);
    assert.equal(filtered.some(d => d.id === 'desc-1'), false);
  });
});

describe('rendimientoCalc - Depreciación de Equipos', () => {
  it('computes monthly and hourly depreciation from price and useful life', () => {
    const eq = buildEquipmentDepreciationItem({
      id: 'eq-test',
      name: 'Escáner Intraoral 3D',
      category: 'otro',
      purchasePriceUsd: 9600,
      purchaseDate: '2026-01-01',
      usefulLifeYears: 5,
    });

    // 9600 / (5 * 12) = 160/mes; 160 / 160h = 1.00/h
    assert.equal(eq.monthlyDepreciationUsd, 160);
    assert.equal(eq.hourlyDepreciationUsd, 1);
  });

  it('updates an existing equipment price and useful life cleanly', () => {
    const first = INITIAL_EQUIPMENT[0]; // eq-1: 4800, 10 years
    const { nextList, item } = upsertEquipmentItem(INITIAL_EQUIPMENT, {
      id: first.id,
      name: 'Unidad Dental Actualizada',
      category: first.category,
      purchasePriceUsd: 7200,
      purchaseDate: first.purchaseDate,
      usefulLifeYears: 6,
    });

    assert.equal(nextList.length, INITIAL_EQUIPMENT.length);
    assert.equal(item.monthlyDepreciationUsd, 100); // 7200 / 72 = 100
    assert.equal(item.hourlyDepreciationUsd, 0.63); // 100 / 160 = 0.625 -> 0.63
  });

  it('removes an equipment item cleanly', () => {
    const next = removeEquipmentItem(INITIAL_EQUIPMENT, 'eq-2');
    assert.equal(next.length, INITIAL_EQUIPMENT.length - 1);
    assert.equal(next.some(e => e.id === 'eq-2'), false);
  });
});

describe('rendimientoCalc - Honorarios Profesionales y Utilidad de la Clínica', () => {
  it('breaks down direct costs, honorarios profesionales, and clinic utility summing exactly to suggestedPrice', () => {
    const res = calculateTreatmentFinancialBreakdown({
      materialsCost: 4.65,
      chairCost: 3.26,
      doctorFeePercent: 30,
      clinicUtilityPercent: 25,
    });

    // breakEven = 7.91, totalMargin = 55% => 7.91 / 0.45 = 17.58
    assert.equal(res.breakEvenCost, 7.91);
    assert.equal(res.totalMarginPercent, 55);
    assert.equal(res.suggestedPrice, 17.58);
    assert.equal(res.doctorFeeUsd, 5.27);
    assert.equal(res.clinicUtilityUsd, 4.4);
    assert.equal(
      Math.round((res.breakEvenCost + res.doctorFeeUsd + res.clinicUtilityUsd) * 100) / 100,
      res.suggestedPrice
    );
  });

  it('caps combined percentages at 90% to prevent division by zero', () => {
    const res = calculateTreatmentFinancialBreakdown({
      materialsCost: 10,
      chairCost: 10,
      doctorFeePercent: 60,
      clinicUtilityPercent: 60,
    });

    assert.equal(res.totalMarginPercent, 90);
    assert.equal(res.suggestedPrice, 200);
    assert.equal(
      Math.round((res.breakEvenCost + res.doctorFeeUsd + res.clinicUtilityUsd) * 100) / 100,
      res.suggestedPrice
    );
  });

  it('returns zero breakdown when costs are zero', () => {
    const res = calculateTreatmentFinancialBreakdown({
      materialsCost: 0,
      chairCost: 0,
      doctorFeePercent: 35,
      clinicUtilityPercent: 25,
    });
    assert.equal(res.suggestedPrice, 0);
    assert.equal(res.doctorFeeUsd, 0);
    assert.equal(res.clinicUtilityUsd, 0);
  });
});

describe('rendimientoCalc - Plantillas de Procedimientos (Predefinidas y Personalizadas)', () => {
  it('includes the 3 newly requested specialty templates with valid item references', () => {
    const names = DEFAULT_PROCEDURE_TEMPLATES.map(t => t.name);
    assert.ok(names.includes('Ortodoncia Convencional Metálica'));
    assert.ok(names.includes('Cirugía de Terceros Molares'));
    assert.ok(names.includes('Implantes Dentales'));

    const validIds = new Set(INITIAL_DESCARTABLES.map(d => d.id));
    for (const tpl of DEFAULT_PROCEDURE_TEMPLATES) {
      for (const itemId of Object.keys(tpl.items)) {
        assert.ok(validIds.has(itemId), `Missing descartable ${itemId} for template ${tpl.name}`);
      }
    }
  });

  it('creates, updates, and deletes a custom procedure template while stripping zero-quantity items', () => {
    const { nextList, template } = upsertProcedureTemplate(DEFAULT_PROCEDURE_TEMPLATES, {
      name: 'Diseño de Sonrisa Carillas x6',
      durationMinutes: 120,
      doctorFeePercent: 35,
      clinicUtilityPercent: 30,
      items: {
        'desc-1': 2,
        'desc-5': 3,
        'desc-99': 0,
      },
    });

    assert.equal(nextList.length, DEFAULT_PROCEDURE_TEMPLATES.length + 1);
    assert.equal(template.isCustom, true);
    assert.deepEqual(template.items, { 'desc-1': 2, 'desc-5': 3 });

    const { nextList: updatedList, template: updated } = upsertProcedureTemplate(nextList, {
      id: template.id,
      name: 'Diseño de Sonrisa Carillas x8',
      durationMinutes: 150,
      items: { 'desc-1': 2, 'desc-5': 4 },
    });
    assert.equal(updatedList.length, nextList.length);
    assert.equal(updated.name, 'Diseño de Sonrisa Carillas x8');

    const afterRemove = removeProcedureTemplate(updatedList, template.id);
    assert.equal(afterRemove.length, DEFAULT_PROCEDURE_TEMPLATES.length);
  });

  it('merges newly added default templates or supplies with stored state without duplicates', () => {
    const legacyStored = DEFAULT_PROCEDURE_TEMPLATES.slice(0, 4);
    const merged = mergeSeededById(legacyStored, DEFAULT_PROCEDURE_TEMPLATES);
    assert.equal(merged.length, DEFAULT_PROCEDURE_TEMPLATES.length);
  });
});
