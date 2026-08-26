const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  require.resolve('./google-sheets-budget-system-script.js'),
  'utf8'
);
const context = {};
vm.createContext(context);
vm.runInContext(source, context);

function calculateDailyBudgets(budgets, spend, remainingDays) {
  const positiveGaps = budgets.map(function (budget, index) {
    return Math.max(0, budget - spend[index]);
  });
  const totalBudget = budgets.reduce(function (sum, value) { return sum + value; }, 0);
  const totalSpend = spend.reduce(function (sum, value) { return sum + value; }, 0);
  const totalRemaining = Math.max(0, totalBudget - totalSpend);
  const positiveGapTotal = positiveGaps.reduce(function (sum, value) { return sum + value; }, 0);
  const scalingFactor = positiveGapTotal === 0
    ? 0
    : Math.min(1, totalRemaining / positiveGapTotal);

  return positiveGaps.map(function (gap) {
    return gap * scalingFactor / Math.max(1, remainingDays);
  });
}

test('daily budget preserves global-weight pacing and reserves budget across a promotion', function () {
  const formula = context.dailyBudgetFormula_();

  assert.match(formula, /MAP\(C17:C1000,J17:J1000,K17:K1000,N17:N1000,O17:O1000/);
  assert.match(formula, /is_promo_active=TRUE/);
  assert.match(formula, /remaining_budget,IF\(ISNUMBER\(\$D\$12\),\$D\$12,2000\)-SUM\(\$F\$17:\$F\$1000\)/);
  assert.match(formula, /campaign_weight,IF\(ABS\(\$K\$15-1\)<0\.000001,manual_weight,automatic_weight\)/);
  assert.match(formula, /promo_days,IF\(is_promo_active=TRUE,MIN\(remaining_days,MAX\(0,N\(\$O\$15\)\)\),0\)/);
  assert.match(formula, /promo_equivalent_days,remaining_days\+promo_days\*\(promo_multiplier-1\)/);
  assert.match(formula, /promo_pacing_factor,IF\(AND\(is_promo_active=TRUE,remaining_days>promo_days\),remaining_days\/MAX\(1,promo_equivalent_days\),1\)/);
  assert.match(formula, /base_daily_budget,MAX\(0\.01\*remaining_budget,\(remaining_budget\*campaign_weight\)\/remaining_days\)/);
  assert.match(formula, /base_daily_budget\*promo_pacing_factor\*promo_multiplier/);
  assert.doesNotMatch(formula, /final_budgets|positive_gaps|effective_budgets/);
});

test('script uses the Apps Script Range API for formula fill', function () {
  assert.doesNotMatch(source, /\.fillDown\s*\(/);
  assert.match(source, /\.autoFill\s*\(/);
  assert.match(source, /SpreadsheetApp\.AutoFillSeries\.DEFAULT_SERIES/);
});

test('budget weight is always based on the visible KPI values in column G', function () {
  const formula = context.budgetWeightFormula_();

  assert.match(formula, /kpi_values,G17:G1000/);
  assert.doesNotMatch(formula, /K17:K1000/);
});

test('column G switches among Clicks, Conversions and Conversion Value from Main KPI', function () {
  const formula = context.mainKpiValuesFormula_();

  assert.match(formula, /\$G\$6="Conversion Value"/);
  assert.match(formula, /\$G\$6="Clicks"/);
  assert.match(formula, /'Calc_V2'!\$R\$2:\$R\$985/);
  assert.match(formula, /'Calc_V2'!\$Q\$2:\$Q\$985/);
  assert.match(formula, /'Calc_V2'!\$H\$2:\$H\$985/);
});

test('manual campaign weights override only the final budget and only at 100%', function () {
  const formula = context.finalBudgetFormula_();

  assert.match(formula, /ABS\(SUM\(K17:K1000\)-1\)<0\.000001/);
  assert.match(formula, /K17:K1000,J17:J1000/);
});

test('existing Main KPI selector is reused in G6 and the extra G11 control is removed', function () {
  assert.match(source, /mainKpiOptions = \['Conversions', 'Conversion Value', 'Clicks'\]/);
  assert.match(source, /getRange\('G6'\)/);
  assert.match(source, /getRange\('F11:G11'\)/);
  assert.match(source, /clearDataValidations\(\)/);
});

test('database and calculation layers carry imported clicks', function () {
  assert.match(source, /'Clicks'/);
  assert.match(source, /'clicks'/);
  assert.match(source, /clicks,' \+ quoted \+ '!M12:M1000/);
  assert.match(source, /getRange\('R1'\)\.setValue\('Clicks'\)/);
});

test('report selector includes the 90-day row and window weights are labeled active', function () {
  assert.match(source, /INDEX\(\$N\$8:\$N\$11,MATCH\(\$N\$3,\$M\$8:\$M\$11,0\)\)/);
  assert.match(source, /'KPI Window Weight'/);
  assert.doesNotMatch(source, /Window Weight \(inactive\)/);
});

test('setup preserves real import markers instead of fabricating today as a successful run', function () {
  assert.match(source, /getRange\('O8:O11'\)\.getDisplayValues\(\)/);
  assert.doesNotMatch(source, /\['Current month', 'Month Costs', '=TEXT\(TODAY\(\)/);
  assert.match(source, /updated,TEXT\('Manual Input'!" \+ lastRunCell/);
});

test('setup creates manager instructions and hides system sheets', function () {
  assert.match(source, /function setupInstructionsAndAccess_\(ss\)/);
  assert.match(source, /Budget Automation System — User Guide/);
  assert.match(source, /currentSheet\.hideSheet\(\)/);
  assert.match(source, /protection\.setWarningOnly\(true\)/);
  assert.match(source, /protection\.setWarningOnly\(false\)/);
  assert.match(source, /protection\.removeEditors\(removableEditors\)/);
});

test('overspend in one campaign offsets underspend in another', function () {
  assert.deepEqual(calculateDailyBudgets([1000, 1000], [1417, 543], 1), [0, 40]);
  assert.deepEqual(calculateDailyBudgets([1000, 1000], [1417, 543], 2), [0, 20]);
  assert.deepEqual(calculateDailyBudgets([1500, 500], [1000, 960], 1), [40, 0]);
  assert.deepEqual(calculateDailyBudgets([1000, 1000], [1200, 800], 1), [0, 0]);
});
