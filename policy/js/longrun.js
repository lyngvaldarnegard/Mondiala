import { get, getWithOverride } from './data.js';
import { ageCounts, groups, cutoff } from './pension.js';
import { revenueByDecile } from './tax.js';
import { nationalGrantTotal, coefficients } from './municipal.js';
import { foodCardCost } from './foodcard.js';
import { barnetrygdCost, stipendCost } from './welfare.js';
import { computeIncome, computeExpenditure, expenditureTotal, lvt } from './budget.js';

export function horizon() {
  return get('longRun.horizon');
}

export function yearList() {
  const h = horizon();
  const out = [];
  for (let y = h.from; y <= h.to; y++) out.push(y);
  return out;
}

export function populationAt(year) {
  const years = get('population.projections.years');
  const totals = get('population.projections.totals');
  const h = horizon();
  const y = Math.min(Math.max(year, h.from), h.to);
  if (y <= years[0]) return totals[0];
  for (let i = 1; i < years.length; i++) {
    if (y <= years[i]) {
      return totals[i - 1] + (y - years[i - 1]) / (years[i] - years[i - 1]) * (totals[i] - totals[i - 1]);
    }
  }
  return totals[totals.length - 1];
}

export function ageingPresets() {
  return get('longRun.ageingPresets');
}

export function share80plus(bins = get('population.ageDistribution.bins')) {
  return bins.filter(b => b.to >= 200).reduce((s, b) => s + b.share, 0);
}

export function shareOfCohort(bins, lo, hi) {
  let s = 0;
  for (const b of bins) {
    const from = Math.max(b.from, lo);
    const to = Math.min(b.to, hi);
    if (to >= from) s += b.share * (to - from + 1) / (b.to - b.from + 1);
  }
  return s;
}

export function share80plusAt(year, presetIndex) {
  const h = horizon();
  const presets = ageingPresets();
  const preset = presets[presetIndex] || presets[0];
  const target = preset.share80plusEnd ?? share80plus();
  const t = (Math.min(Math.max(year, h.from), h.to) - h.from) / Math.max(1, h.to - h.from);
  return share80plus() + t * (target - share80plus());
}

export function binsAt(year, presetIndex) {
  const bins = get('population.ageDistribution.bins').map(b => ({ ...b }));
  const delta = share80plusAt(year, presetIndex) - share80plus();
  if (Math.abs(delta) < 1e-12) return bins;
  const rest = bins.filter(b => b.to < 200).reduce((s, b) => s + b.share, 0);
  for (const b of bins) {
    if (b.to >= 200) b.share += delta;
    else b.share -= delta * (b.share / rest);
  }
  return bins;
}

export function incomeTaxRevenue(variant, population, productivity, year) {
  return revenueByDecile(variant, {
    incomeScale: Math.pow(1 + productivity, year - horizon().from),
    personsScale: population / get('population.total')
  }).reduce((s, r) => s + r.revenue, 0);
}

export function studentsAt(population, bins) {
  const baseBins = get('population.ageDistribution.bins');
  const baseCohort = get('population.total') * shareOfCohort(baseBins, 18, 24);
  return get('welfare.studentFteCount') * (population * shareOfCohort(bins, 18, 24)) / baseCohort;
}

export function planAt(plan, year) {
  const G = get('G');
  const population0 = get('population.total');
  const gdp0 = get('budget.gdpNOK');
  const productivity = plan.productivity || 0;
  const growth = Math.pow(1 + productivity, year - horizon().from);
  const population = populationAt(year);
  const bins = binsAt(year, plan.ageing);
  const counts = ageCounts(population, bins);
  const census = cutoff(false, counts);
  const bands = groups(counts);
  const students = studentsAt(population, bins);
  const computed = {
    pension: census.P * plan.pensionLevelG * G,
    foodcard: foodCardCost(population),
    barnetrygd: barnetrygdCost(counts),
    stipend: stipendCost(students),
    municipal: nationalGrantTotal(counts, students)
  };
  const gdp = population * (gdp0 / population0) * growth;
  const gni = gdp * (get('budget.gniNOK') / gdp0);
  const settings = { on: plan.foodCard === false ? { foodcard: false } : {} };
  const expenditure = computeExpenditure(settings, { gdp, gni, computed });
  const expenditureNOK = expenditureTotal(expenditure);
  const revenueByPlan = {};
  for (const variant of ['A', 'B', 'C']) revenueByPlan[variant] = incomeTaxRevenue(variant, population, productivity, year);
  const income = computeIncome(plan.variant, {}, {
    economyScale: gdp / gdp0,
    incomeTax: revenueByPlan[plan.variant],
    sinScale: population / population0
  });
  const incomeNOK = income.reduce((s, i) => s + i.value, 0);
  const landBase = get('budget.income.lvtBaseNOK') * growth;
  const valve = lvt(expenditureNOK, incomeNOK, landBase);
  return {
    year, population, bins, counts, students, gdp, gni, growth, landBase,
    children: shareOfCohort(bins, 0, 17) * population,
    young: shareOfCohort(bins, 18, 24) * population,
    workforce: bands.V,
    elderly: bands.E,
    dependedOn: bands.U,
    carried: census.P,
    exitVirtual: census.cutoff,
    exitActual: census.cutoffActual,
    pension: computed.pension,
    foodCard: computed.foodcard,
    barnetrygd: computed.barnetrygd,
    stipend: computed.stipend,
    municipal: computed.municipal,
    expenditure, expenditureNOK,
    income, incomeNOK,
    revenueByPlan,
    incomeTax: revenueByPlan[plan.variant],
    valve
  };
}

export function project(plan) {
  return yearList().map(year => planAt(plan, year));
}

function planKey(plan) {
  const c = coefficients();
  return [plan.variant, plan.pensionLevelG, plan.productivity, plan.ageing, plan.foodCard,
    getWithOverride('income.decile1ThresholdNOK'),
    c.a, c.b, c.c, c.d, c.e, c.f, c.g, c.h, c.i].join('|');
}

let cachedKey = null;
let cachedRows = null;

export function rowsFor(plan) {
  const key = planKey(plan);
  if (key !== cachedKey) {
    cachedKey = key;
    cachedRows = project(plan);
  }
  return cachedRows;
}

export function balanceGap(row) {
  return row.expenditureNOK - row.incomeNOK - row.valve.amount;
}

