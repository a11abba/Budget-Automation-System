/**
 * Google Sheets Apps Script
 *
 * Paste this script in the spreadsheet Apps Script editor.
 * It prepares the import tabs and rewires the budget model formulas used by
 * the Google Ads Manager import script.
 */

var IMPORT_HEADERS = [
  'Campaign status',
  'Campaign',
  'Budget name',
  'Currency code',
  'Budget',
  'Budget type',
  'Currency',
  'Status',
  'Status reasons',
  'Cost',
  'Value',
  'Conversions',
  'Clicks'
];

var IMPORT_SHEETS = [
  'Month Costs',
  'Sheet KPI Table - 30 Days',
  'Sheet KPI Table - 60 Days',
  'Sheet KPI Table - 90 Days'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Budget System')
    .addItem('Setup / Refresh formulas', 'setupBudgetSystem')
    .addToUi();
}

function setupBudgetSystem() {
  var ss = SpreadsheetApp.getActive();
  var windowOptions = ['monthly', '30 days', '60 days', '90 days'];
  var manualInputSheet = ss.getSheetByName('Manual Input');
  var savedManualInputs = manualInputSheet
    ? captureManualInputs_(manualInputSheet, windowOptions)
    : null;

  ensureImportSheets_(ss);
  setupSettings_(ss);
  setupDatabase_(ss);
  SpreadsheetApp.flush();
  setupCalc_(ss);
  SpreadsheetApp.flush();
  setupManualInput_(ss, savedManualInputs);
  // Recalculate Calc_V2 after the selected-window inputs are restored.
  setupCalc_(ss);
  setupInstructionsAndAccess_(ss);

  SpreadsheetApp.flush();
}

function ensureImportSheets_(ss) {
  for (var i = 0; i < IMPORT_SHEETS.length; i++) {
    var sheet = ss.getSheetByName(IMPORT_SHEETS[i]);
    if (!sheet) {
      sheet = ss.insertSheet(IMPORT_SHEETS[i]);
    }

    if (sheet.getMaxColumns() < IMPORT_HEADERS.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), IMPORT_HEADERS.length - sheet.getMaxColumns());
    }

    if (sheet.getMaxRows() < 1000) {
      sheet.insertRowsAfter(sheet.getMaxRows(), 1000 - sheet.getMaxRows());
    }

    sheet.setFrozenRows(11);
    sheet.getRange(11, 1, 1, IMPORT_HEADERS.length).setValues([IMPORT_HEADERS]);
    sheet.getRange(11, 1, 1, IMPORT_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#d9ead3');
    sheet.getRange('E12:E').setNumberFormat('$#,##0.00');
    sheet.getRange('J12:K').setNumberFormat('$#,##0.00');
    sheet.getRange('L12:L').setNumberFormat('0.00');
    sheet.getRange('M12:M').setNumberFormat('0');

    if (sheet.getFilter()) {
      sheet.getFilter().remove();
    }
    sheet.getRange(11, 1, sheet.getMaxRows() - 10, IMPORT_HEADERS.length).createFilter();
  }
}

function setupSettings_(ss) {
  var sheet = ss.getSheetByName('Settings_V2');
  if (!sheet) {
    return;
  }

  sheet.getRange('A15').setFormula('=IFERROR(REGEXEXTRACT(\'Manual Input\'!$C$1,"\\d{3}-\\d{3}-\\d{4}"),"")');
  sheet.getRange('B15').setFormula('=\'Manual Input\'!$C$2');
}

function setupManualInput_(ss, savedInputs) {
  var sheet = ss.getSheetByName('Manual Input');
  if (!sheet) {
    return;
  }

  var windowOptions = ['monthly', '30 days', '60 days', '90 days'];
  savedInputs = savedInputs || captureManualInputs_(sheet, windowOptions);

  setupMainKpiSelector_(sheet);

  // Clear old per-row formulas before installing spill formulas. Without this,
  // ARRAYFORMULA/MAP cannot expand and the first cell returns #REF!.
  sheet.getRange('A17:T1000').clearContent().clearDataValidations();
  sheet.getRange('C16:T16').clearContent();
  sheet.getRange('Q16:T1000').clearFormat();

  sheet.getRange('C16:P16').setValues([[
    'Campaign Name',
    'Current Budget',
    'Selected Window',
    'Spend',
    'Conversions',
    'CPA',
    'Calc Suggested Budget',
    'Budget Weight',
    'Manual Budget Weight',
    'Notes',
    'Final Budget',
    'Promo Multiplier',
    'PROMO ACTIVE?',
    'Daily Budget'
  ]]);
  sheet.getRange('G16').setFormula('=IF($G$6="Clicks","Clicks",IF($G$6="Conversion Value","Conversion Value","Conversions"))');

  setManualInputSourceFormulas_(sheet, savedInputs.calcSuggestedFormula);
  SpreadsheetApp.flush();
  restoreManualInputs_(sheet, savedInputs, windowOptions);

  var lastImportDates = sheet.getRange('O8:O11').getDisplayValues();
  sheet.getRange('M7:P12').clearContent().clearNote();
  sheet.getRange('M7:P11').setValues([
    ['Report tab', 'Source', 'Last run', 'KPI Window Weight'],
    ['Current month', 'Month Costs', lastImportDates[0][0], 0.4],
    ['30 days', 'Sheet KPI Table - 30 Days', lastImportDates[1][0], 0.3],
    ['60 days', 'Sheet KPI Table - 60 Days', lastImportDates[2][0], 0.2],
    ['90 days', 'Sheet KPI Table - 90 Days', lastImportDates[3][0], 0.1]
  ]);
  sheet.getRange('O8:O11').setNote('Last successful import date. Updated by the Google Ads Manager Script only after all four report tabs are written successfully.');
  var selectedPeriodRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['monthly', '30 days', '60 days', '90 days'], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange('N3').setDataValidation(selectedPeriodRule);
  sheet.getRange('N4').setFormula('=IFERROR(INDEX($N$8:$N$11,MATCH($N$3,$M$8:$M$11,0)),"Invalid period")');
  sheet.getRange('N5').setFormula('=IFERROR(INDEX($O$8:$O$11,MATCH($N$3,$M$8:$M$11,0)),"")');
  sheet.getRange('M12').setValue('Weight total');
  sheet.getRange('P12').setFormula('=SUM(P8:P11)');
  sheet.getRange('P8:P12').setNumberFormat('0%');
  sheet.getRange('P7').setNote('Active in Calc_V2. These weights blend the four KPI windows used by Calc Suggested Budget. Budget Weight in column J is a separate KPI relevance measure.');

  sheet.getRange('M13:O13').setValues([[
    'Import rule',
    'Month Costs = current month. KPI tables = 30/60/90 day windows from Google Ads Manager Script.',
    'KPI Window Weights feed Calc Suggested Budget. Each campaign Selected Window feeds Spend, KPI, CPA, and Budget Weight.'
  ]]);

  sheet.getRange('D6').setFormula('=MAX(0,NETWORKDAYS.INTL(TODAY(),EOMONTH(TODAY(),0),1))');
  sheet.getRange('E6').setFormula('=MAX(0,EOMONTH(TODAY(),0)-TODAY()+1)');
  sheet.getRange('J15').setValue('Manual Weight Total');
  sheet.getRange('K15').setFormula('=SUM(K17:K1000)').setNumberFormat('0.00%');
  sheet.getRange('N15').setValue('Promo Period');
  var promoPeriodCell = sheet.getRange('O15');
  if (!isFinite(Number(promoPeriodCell.getValue())) || Number(promoPeriodCell.getValue()) <= 0) {
    promoPeriodCell.setValue(7);
  }
  promoPeriodCell
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireNumberBetween(1, 31)
        .setAllowInvalid(false)
        .setHelpText('Enter the number of promotional days remaining.')
        .build()
    )
    .setNumberFormat('0')
    .setNote('Promotional days remaining. The Daily Budget formula reserves budget for the days after the promotion.');
  sheet.getRange('D13')
    .setFormula('=SUM(P17:P)')
    .setNote('Total Daily Budget. Uses the current-month global remaining budget, even when a campaign KPI window is changed.');
  sheet.getRange('J17:J1000').clearContent();
  sheet.getRange('M17:M1000').clearContent();
  sheet.getRange('P17:P1000').clearContent();
  sheet.getRange('J17').setFormula(budgetWeightFormula_());
  sheet.getRange('M17').setFormula(finalBudgetFormula_());
  sheet.getRange('P17').setFormula(dailyBudgetFormula_());

  setupManualInputFormatting_(sheet);
}

function setupInstructionsAndAccess_(ss) {
  var sheetName = 'Instructions';
  var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName, 0);
  sheet.showSheet();
  ss.setActiveSheet(sheet);
  ss.moveActiveSheet(1);

  sheet.getRange('A1:F35').breakApart().clear();
  sheet.setHiddenGridlines(true);
  sheet.setFrozenRows(2);
  sheet.setTabColor('#1f4e78');

  sheet.getRange('A1:F1').merge().setValue('Budget Automation System — User Guide');
  sheet.getRange('A2:F2').merge().setValue('Daily workflow for managers. Edit only the controls and yellow cells on the Manual Input tab.');

  var sections = [
    { row: 4, title: '1. Daily workflow' },
    { row: 13, title: '2. Colors and editable fields' },
    { row: 19, title: '3. How weights work' },
    { row: 25, title: '4. Promotions' },
    { row: 30, title: '5. Alerts and maintenance' }
  ];
  for (var i = 0; i < sections.length; i++) {
    sheet.getRange(sections[i].row, 1, 1, 6).merge().setValue(sections[i].title);
  }

  sheet.getRange('A5:C11').setValues([
    ['Step', 'What to do', 'Where'],
    ['1', 'Confirm the account, total budget, and remaining days.', 'Manual Input — C1:E14'],
    ['2', 'Choose Conversions or Conversion Value. Column G and Budget Weight will recalculate.', 'Main KPI — G6'],
    ['3', 'Choose the KPI window for each campaign when needed.', 'Selected Window — column E'],
    ['4', 'Review Calc Suggested Budget, Budget Weight, Final Budget, and Daily Budget.', 'Columns I, J, M, and P'],
    ['5', 'To override automatic distribution, enter Manual Budget Weights until the total reaches 100%.', 'Column K / total K15'],
    ['6', 'Add notes and, when applicable, apply the promotional multiplier described in section 4.', 'Columns L, N, and O']
  ]);

  sheet.getRange('A14:C17').setValues([
    ['Color', 'Meaning', 'Examples'],
    ['Yellow', 'Manager input', 'Selected Window, Manual Budget Weight, Notes, Promo Multiplier, and PROMO ACTIVE?'],
    ['Blue', 'Automatic data or formulas', 'Spend, KPI, CPA, and Daily Budget'],
    ['Green', 'Calculated output', 'Final Budget']
  ]);

  sheet.getRange('A20:C23').setValues([
    ['Layer', 'Status', 'How it affects the model'],
    ['KPI Window Weight — P8:P11', 'ACTIVE', 'Blends Current month, 30, 60, and 90 days to calculate Calc Suggested Budget.'],
    ['Budget Weight — column J', 'ACTIVE', 'Shows campaign relevance based on the Main KPI in column G and distributes Final Budget.'],
    ['Manual Budget Weight — column K', 'OPTIONAL', 'Overrides Budget Weight in Final Budget only when the manual total is exactly 100%.']
  ]);

  sheet.getRange('A26:C28').setValues([
    ['Action', 'How to use it', 'Result'],
    ['Set period and multiplier', 'Enter promotional days remaining in O15 and a positive multiplier such as 1.25x, 1.50x, or 2.00x in column N.', 'The multiplier remains inactive while the campaign checkbox is unchecked.'],
    ['Activate promotion', 'Check PROMO ACTIVE? in column O for the same campaign.', 'Daily Budget applies the multiplier to a promotion-adjusted base and reserves budget for the post-promotion days.']
  ]);

  sheet.getRange('A31:C34').setValues([
    ['Situation', 'What it means', 'Action'],
    ['Invalid period', 'The selected period does not match one of the four allowed windows.', 'Choose monthly, 30 days, 60 days, or 90 days from the dropdown.'],
    ['Daily Budget equals zero', 'The campaign has spent its available budget or has no positive remaining gap.', 'Review Spend, Final Budget, and remaining days.'],
    ['Hidden tabs', 'These contain system sources, settings, and calculations.', 'Do not unhide or edit them. Imports and formulas depend on these tabs.']
  ]);

  sheet.getRange('A1:F1').setBackground('#1f4e78').setFontColor('#ffffff').setFontWeight('bold').setFontSize(16).setHorizontalAlignment('left');
  sheet.getRange('A2:F2').setBackground('#d9eaf7').setFontColor('#1f1f1f').setFontStyle('italic');
  for (var j = 0; j < sections.length; j++) {
    sheet.getRange(sections[j].row, 1, 1, 6).setBackground('#b7e1cd').setFontWeight('bold').setFontSize(12);
  }
  sheet.getRangeList(['A5:C5', 'A14:C14', 'A20:C20', 'A26:C26', 'A31:C31'])
    .setBackground('#d9eaf7')
    .setFontWeight('bold');
  sheet.getRangeList(['A15:C15', 'A16:C16', 'A17:C17', 'A21:C23', 'A27:C28'])
    .setWrap(true);
  sheet.getRange('A1:F35').setVerticalAlignment('top').setWrap(true);
  sheet.setColumnWidth(1, 150);
  sheet.setColumnWidth(2, 520);
  sheet.setColumnWidth(3, 330);
  sheet.setColumnWidths(4, 3, 80);
  sheet.setRowHeight(1, 34);
  sheet.setRowHeight(2, 28);

  var dailySheets = { Instructions: true, 'Manual Input': true };
  var managerScriptSources = {
    'Month Costs': true,
    'Sheet KPI Table - 30 Days': true,
    'Sheet KPI Table - 60 Days': true,
    'Sheet KPI Table - 90 Days': true
  };
  var allSheets = ss.getSheets();
  for (var k = 0; k < allSheets.length; k++) {
    var currentSheet = allSheets[k];
    if (dailySheets[currentSheet.getName()]) {
      currentSheet.showSheet();
      continue;
    }

    var description = 'System sheet — hidden from daily manager workflow';
    var protections = currentSheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    var protection = null;
    for (var p = 0; p < protections.length; p++) {
      if (protections[p].getDescription() === description) {
        protection = protections[p];
        break;
      }
    }
    if (!protection) {
      protection = currentSheet.protect().setDescription(description);
    }
    if (managerScriptSources[currentSheet.getName()]) {
      // Keep import tabs writable by the scheduled Manager Script.
      protection.setWarningOnly(true);
    } else {
      // Lock calculation/configuration tabs for daily spreadsheet editors.
      protection.setWarningOnly(false);
      var currentUser = Session.getEffectiveUser();
      var currentEmail = currentUser.getEmail();
      protection.addEditor(currentUser);
      var editors = protection.getEditors();
      var removableEditors = [];
      for (var e = 0; e < editors.length; e++) {
        if (editors[e].getEmail() !== currentEmail) {
          removableEditors.push(editors[e]);
        }
      }
      if (removableEditors.length) {
        protection.removeEditors(removableEditors);
      }
      if (protection.canDomainEdit()) {
        protection.setDomainEdit(false);
      }
    }
    currentSheet.hideSheet();
  }
}

function setupMainKpiSelector_(sheet) {
  var mainKpiOptions = ['Conversions', 'Conversion Value', 'Clicks'];
  var selectedMainKpi = String(sheet.getRange('G6').getDisplayValue() || '').trim();
  if (selectedMainKpi === 'Conv. Value') {
    selectedMainKpi = 'Conversion Value';
  }
  if (mainKpiOptions.indexOf(selectedMainKpi) === -1) {
    selectedMainKpi = 'Conversions';
  }

  var mainKpiRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(mainKpiOptions, true)
    .setAllowInvalid(false)
    .setHelpText('Choose the primary account KPI shown in column G and used to calculate Budget Weight.')
    .build();

  sheet.getRange('F6')
    .setValue('Main KPI')
    .setNote('The selected metric is displayed in column G and is the basis for Budget Weight.');
  sheet.getRange('G6')
    .setValue(selectedMainKpi)
    .setDataValidation(mainKpiRule)
    .setNote('Conversions uses conversion count. Conversion Value uses imported conversion value. Clicks uses traffic volume imported from Google Ads.');

  sheet.getRange('F11:G11')
    .clearContent()
    .clearDataValidations()
    .clearNote()
    .setBackground(null)
    .setFontWeight('normal');
}

function captureManualInputs_(sheet, windowOptions) {
  var lastColumn = 20;
  var headers = sheet.getRange(16, 1, 1, lastColumn).getDisplayValues()[0];
  var values = sheet.getRange(17, 1, 984, lastColumn).getValues();
  var displayValues = sheet.getRange(17, 1, 984, lastColumn).getDisplayValues();
  var selectedWindowColumn = findHeaderColumn_(headers, ['selected_window']);
  var notesColumn = findHeaderColumn_(headers, ['notes']);
  var promoMultiplierColumn = findHeaderColumn_(headers, ['promo_multiplier']);
  var promoActiveColumn = findHeaderColumn_(headers, ['promo_active']);
  var manualAdjustmentColumn = findHeaderColumn_(headers, [
    'manual_budget_adjustment',
    'manual_budget_weight'
  ]);
  var calcSuggestedColumn = findHeaderColumn_(headers, ['calc_suggested_budget']);
  var calcSuggestedFormula = calcSuggestedColumn >= 0
    ? sheet.getRange(17, calcSuggestedColumn + 1).getFormula()
    : '';
  var saved = {};
  var savedByCampaign = {};

  for (var row = 0; row < values.length; row++) {
    var account = String(displayValues[row][0] || '').trim();
    var campaign = String(displayValues[row][2] || '').trim();
    if (!campaign) {
      continue;
    }

    var selectedWindow = selectedWindowColumn >= 0
      ? String(displayValues[row][selectedWindowColumn] || '').trim()
      : 'monthly';
    if (selectedWindow === 'Current month') {
      selectedWindow = 'monthly';
    }
    if (windowOptions.indexOf(selectedWindow) === -1) {
      selectedWindow = 'monthly';
    }

    var item = {
      selectedWindow: selectedWindow,
      notes: notesColumn >= 0 ? values[row][notesColumn] : '',
      manualBudgetAdjustment: manualAdjustmentColumn >= 0
        ? normalizeAllocation_(values[row][manualAdjustmentColumn])
        : '',
      promoMultiplier: promoMultiplierColumn >= 0
        ? normalizePromoMultiplier_(values[row][promoMultiplierColumn])
        : '',
      promoActive: promoActiveColumn >= 0 && values[row][promoActiveColumn] === true
    };

    saved[manualInputKey_(account, campaign)] = item;
    if (!savedByCampaign[campaign]) {
      savedByCampaign[campaign] = item;
    }
  }

  return {
    byKey: saved,
    byCampaign: savedByCampaign,
    calcSuggestedFormula: isSpillFormula_(calcSuggestedFormula) ? calcSuggestedFormula : ''
  };
}

function restoreManualInputs_(sheet, savedInputs, windowOptions) {
  var identities = sheet.getRange('A17:C1000').getDisplayValues();
  var selectedWindows = [];
  var manualBudgetAdjustments = [];
  var notes = [];
  var promoMultipliers = [];
  var promoActive = [];

  for (var row = 0; row < identities.length; row++) {
    var account = String(identities[row][0] || '').trim();
    var campaign = String(identities[row][2] || '').trim();
    var saved = savedInputs.byKey[manualInputKey_(account, campaign)] ||
      savedInputs.byCampaign[campaign] || null;

    selectedWindows.push([campaign ? (saved ? saved.selectedWindow : 'monthly') : '']);
    manualBudgetAdjustments.push([
      campaign && saved ? saved.manualBudgetAdjustment : ''
    ]);
    notes.push([campaign && saved ? saved.notes : '']);
    promoMultipliers.push([campaign && saved ? saved.promoMultiplier : '']);
    promoActive.push([campaign && saved ? saved.promoActive : false]);
  }

  var selectedWindowRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(windowOptions, true)
    .setAllowInvalid(false)
    .build();
  var promoMultiplierRule = SpreadsheetApp.newDataValidation()
    .requireNumberGreaterThan(0)
    .setAllowInvalid(false)
    .setHelpText('Enter a positive multiplier, for example 1.25 or 1.5.')
    .build();
  var manualAdjustmentRule = SpreadsheetApp.newDataValidation()
    .requireNumberBetween(0, 1)
    .setAllowInvalid(false)
    .setHelpText('Enter each campaign weight as a percentage. All campaign weights together must total 100%.')
    .build();

  sheet.getRange('E17:E1000').setValues(selectedWindows).setDataValidation(selectedWindowRule);
  sheet.getRange('K17:K1000').setValues(manualBudgetAdjustments).setDataValidation(manualAdjustmentRule);
  sheet.getRange('L17:L1000').setValues(notes);
  sheet.getRange('N17:N1000').setValues(promoMultipliers).setDataValidation(promoMultiplierRule);
  sheet.getRange('O17:O1000').insertCheckboxes().setValues(promoActive);
}

function setManualInputSourceFormulas_(sheet, calcSuggestedFormula) {
  var formulas = {
    A17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$A$2:$A$985))',
    B17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$B$2:$B$985))',
    C17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$C$2:$C$985))',
    D17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$E$2:$E$985))',
    F17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$G$2:$G$985))',
    G17: mainKpiValuesFormula_(),
    H17: '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$I$2:$I$985))',
    I17: calcSuggestedFormula || '=ARRAYFORMULA(IF(Calc_V2!$C$2:$C$985="","",Calc_V2!$P$2:$P$985))'
  };

  for (var cell in formulas) {
    if (formulas.hasOwnProperty(cell)) {
      sheet.getRange(cell).setFormula(formulas[cell]);
    }
  }
}

function setupManualInputFormatting_(sheet) {
  var headerRange = sheet.getRange('C16:P16');
  headerRange
    .setFontWeight('bold')
    .setFontColor('#1f1f1f')
    .setBackground('#b7e1cd')
    .setWrap(true);

  sheet.getRange('C17:J1000').setBackground('#d9eaf7');
  sheet.getRange('K17:L1000').setBackground('#fff2cc');
  sheet.getRange('M17:M1000').setBackground('#d9ead3');
  sheet.getRange('N17:O1000').setBackground('#fff2cc');
  sheet.getRange('P17:P1000').setBackground('#d9eaf7');

  sheet.getRange('D17:D1000').setNumberFormat('$#,##0.00');
  sheet.getRange('F17:F1000').setNumberFormat('$#,##0.00');
  sheet.getRange('G17:G1000').setNumberFormat('0.00');
  sheet.getRange('H17:H1000').setNumberFormat('$#,##0.00');
  sheet.getRange('I17:I1000').setNumberFormat('$#,##0.00');
  sheet.getRange('J17:K1000').setNumberFormat('0.00%');
  sheet.getRange('M17:M1000').setNumberFormat('$#,##0.00');
  sheet.getRange('N17:N1000').setNumberFormat('0.00"x"');
  sheet.getRange('P17:P1000').setNumberFormat('$#,##0.00');

  sheet.getRange('G16').setNote('Displays the Main KPI selected in G6. Changing G6 changes these values and therefore the Budget Weight distribution.');
  sheet.getRange('J16').setNote('Reference-only campaign relevance based on the Main KPI values in column G. Manual inputs never overwrite this column.');
  sheet.getRange('K16').setNote('Optional manager input. When the entered campaign weights total exactly 100%, they override Budget Weight only in the Final Budget calculation.');
  sheet.getRange('M16').setNote('Calculated total budget distributed by Budget Weight. A valid 100% Manual Budget Weight total overrides the distribution without changing the total budget.');
  sheet.getRange('N16').setNote('Used only when PROMO ACTIVE? is checked for the same campaign. O15 defines the promotional days remaining.');
  sheet.getRange('P16').setNote('Uses the global remaining monthly budget and campaign weight, even when the campaign has exhausted its individual monthly allocation. During a promotion, the multiplier is applied to a promotion-adjusted base so budget remains available after the promotional period.');

  sheet.setFrozenRows(16);
  sheet.hideColumns(1, 2);
  sheet.setColumnWidth(3, 280);
  sheet.setColumnWidths(4, 2, 110);
  sheet.setColumnWidths(6, 4, 105);
  sheet.setColumnWidths(10, 2, 135);
  sheet.setColumnWidth(12, 220);
  sheet.setColumnWidths(13, 4, 120);

  if (sheet.getFilter()) {
    sheet.getFilter().remove();
  }
  sheet.getRange(16, 3, sheet.getMaxRows() - 15, 14).createFilter();

  var rules = sheet.getConditionalFormatRules();
  var keptRules = [];
  for (var i = 0; i < rules.length; i++) {
    var ranges = rules[i].getRanges();
    var targetsBudgetControl = false;
    for (var j = 0; j < ranges.length; j++) {
      var a1 = ranges[j].getA1Notation();
      if (a1 === 'K15' || a1 === 'K17:K1000' || a1 === 'M17:M1000') {
        targetsBudgetControl = true;
      }
    }
    if (!targetsBudgetControl) {
      keptRules.push(rules[i]);
    }
  }

  keptRules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(OR(ROW()=15,$C17<>""),COUNT($K$17:$K$1000)>0,ABS($K$15-1)<0.000001)')
      .setBackground('#b7e1cd')
      .setRanges([sheet.getRange('K15'), sheet.getRange('K17:K1000')])
      .build()
  );
  keptRules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(OR(ROW()=15,$C17<>""),COUNT($K$17:$K$1000)>0,ABS($K$15-1)>=0.000001)')
      .setBackground('#f4cccc')
      .setRanges([sheet.getRange('K15'), sheet.getRange('K17:K1000')])
      .build()
  );
  keptRules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($C17<>"",ABS($M17-(SUM($I$17:$I$1000)*$J17))<0.005)')
      .setBackground('#b7e1cd')
      .setRanges([sheet.getRange('M17:M1000')])
      .build()
  );
  keptRules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($C17<>"",ABS($M17-(SUM($I$17:$I$1000)*$J17))>=0.005)')
      .setBackground('#f4cccc')
      .setRanges([sheet.getRange('M17:M1000')])
      .build()
  );
  sheet.setConditionalFormatRules(keptRules);
}

function normalizeHeader_(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findHeaderColumn_(headers, acceptedNames) {
  for (var column = 0; column < headers.length; column++) {
    var normalized = normalizeHeader_(headers[column]);
    if (acceptedNames.indexOf(normalized) !== -1) {
      return column;
    }
  }
  return -1;
}

function manualInputKey_(account, campaign) {
  return String(account || '').trim() + '||' + String(campaign || '').trim();
}

function normalizePromoMultiplier_(value) {
  if (value === '' || value === null) {
    return '';
  }

  var normalized = Number(String(value).toLowerCase().replace(/x/g, '').trim());
  return isFinite(normalized) && normalized > 0 ? normalized : '';
}

function normalizeAllocation_(value) {
  if (value === '' || value === null) {
    return '';
  }

  var normalized = Number(value);
  return isFinite(normalized) && normalized >= 0 && normalized <= 1 ? normalized : '';
}

function isSpillFormula_(formula) {
  return /^=/.test(String(formula || '')) &&
    /\b(ARRAYFORMULA|MAP|BYROW|BYCOL|MAKEARRAY|SCAN|REDUCE)\s*\(/i.test(formula);
}

function setupCalc_(ss) {
  var sheet = ss.getSheetByName('Calc_V2');
  if (!sheet) {
    return;
  }

  var sourceRange = sheet.getRange('D2');
  sourceRange.setFormula('=IF($C2="","",LET(selected_window,INDEX(\'Manual Input\'!$E:$E,ROW()+15),IF(selected_window="","Current month",IF(selected_window="monthly","Current month",selected_window))))');
  sourceRange.autoFill(
    sheet.getRange('D2:D985'),
    SpreadsheetApp.AutoFillSeries.DEFAULT_SERIES
  );

  sheet.getRange('R1').setValue('Clicks');
  var clicksRange = sheet.getRange('R2');
  clicksRange.setFormula('=IF($C2="","",IFERROR(INDEX(FILTER(Database_V2!$M$2:$M,Database_V2!$F$2:$F=$C2,Database_V2!$D$2:$D=$D2),1),0))');
  clicksRange.autoFill(
    sheet.getRange('R2:R985'),
    SpreadsheetApp.AutoFillSeries.DEFAULT_SERIES
  );
}

function setupDatabase_(ss) {
  var sheet = ss.getSheetByName('Database_V2');
  if (!sheet) {
    return;
  }

  var headers = [
    'account_cid',
    'account_name',
    'report_tab',
    'lookback_window',
    'report_last_run',
    'campaign_name',
    'budget',
    'status',
    'status_reason',
    'cost',
    'conversions',
    'conv_value',
    'clicks',
    'daily_avg_spend',
    'campaign_status'
  ];

  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() < 4000) {
    sheet.insertRowsAfter(sheet.getMaxRows(), 4000 - sheet.getMaxRows());
  }

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(2, 1, sheet.getMaxRows() - 1, headers.length).clearContent();
  sheet.getRange('A2').setFormula(databaseFormula_());
}

function budgetWeightFormula_() {
  return '=ARRAYFORMULA(IF(C17:C1000="","",LET(' +
    'kpi_values,G17:G1000,' +
    'kpi_total,SUM(kpi_values),' +
    'IF(kpi_total=0,0,kpi_values/kpi_total)' +
  ')))';
}

function mainKpiValuesFormula_() {
  return '=ARRAYFORMULA(IF(\'Calc_V2\'!$C$2:$C$985="","",IF($G$6="Clicks",\'Calc_V2\'!$R$2:$R$985,IF($G$6="Conversion Value",\'Calc_V2\'!$Q$2:$Q$985,\'Calc_V2\'!$H$2:$H$985))))';
}

function finalBudgetFormula_() {
  return '=ARRAYFORMULA(IF(C17:C1000="","",SUM(I17:I1000)*IF(ABS(SUM(K17:K1000)-1)<0.000001,K17:K1000,J17:J1000)))';
}

function dailyBudgetFormula_() {
  return '=MAP(C17:C1000,J17:J1000,K17:K1000,N17:N1000,O17:O1000,' +
    'LAMBDA(campaign,automatic_weight,manual_weight,promo_input,is_promo_active,' +
      'IF(campaign="","",LET(' +
        'remaining_budget,IF(ISNUMBER($D$12),$D$12,2000)-SUM($F$17:$F$1000),' +
        'remaining_days,MAX(1,N($D$6)),' +
        'campaign_weight,IF(ABS($K$15-1)<0.000001,manual_weight,automatic_weight),' +
        'promo_multiplier,IF(AND(is_promo_active=TRUE,ISNUMBER(promo_input),promo_input>0),promo_input,1),' +
        'promo_days,IF(is_promo_active=TRUE,MIN(remaining_days,MAX(0,N($O$15))),0),' +
        'promo_equivalent_days,remaining_days+promo_days*(promo_multiplier-1),' +
        'promo_pacing_factor,IF(AND(is_promo_active=TRUE,remaining_days>promo_days),remaining_days/MAX(1,promo_equivalent_days),1),' +
        'base_daily_budget,MAX(0.01*remaining_budget,(remaining_budget*campaign_weight)/remaining_days),' +
        'base_daily_budget*promo_pacing_factor*promo_multiplier' +
      '))' +
    '))';
}

function databaseFormula_() {
  var blocks = [
    ["Month Costs", "Current month", "$O$8"],
    ["Sheet KPI Table - 30 Days", "30 days", "$O$9"],
    ["Sheet KPI Table - 60 Days", "60 days", "$O$10"],
    ["Sheet KPI Table - 90 Days", "90 days", "$O$11"]
  ];

  var formulas = [];
  for (var i = 0; i < blocks.length; i++) {
    formulas.push(databaseBlock_(blocks[i][0], blocks[i][1], blocks[i][2]));
  }

  return '=IFERROR(QUERY(VSTACK(' + formulas.join(',') + '),"SELECT * WHERE Col6 IS NOT NULL AND Col6 <> \'\'",0),"Sem Dados")';
}

function databaseBlock_(sheetName, windowName, lastRunCell) {
  var quoted = "'" + sheetName.replace(/'/g, "''") + "'";
  return 'IFERROR(LET(' +
    'campaigns,' + quoted + '!B12:B1000,' +
    'budget,' + quoted + '!E12:E1000,' +
    'status,' + quoted + '!H12:H1000,' +
    'campaign_status,' + quoted + '!A12:A1000,' +
    'status_reason,' + quoted + '!I12:I1000,' +
    'cost,' + quoted + '!J12:J1000,' +
    'conv_value,' + quoted + '!K12:K1000,' +
    'conversions,' + quoted + '!L12:L1000,' +
    'clicks,' + quoted + '!M12:M1000,' +
    'account,Settings_V2!$A$15,' +
    'account_name,Settings_V2!$B$15,' +
    "updated,TEXT('Manual Input'!" + lastRunCell + ',"yyyy-mm-dd"),' +
    'FILTER(HSTACK(' +
    'IF(campaigns<>"",account,""),' +
    'IF(campaigns<>"",account_name,""),' +
    'IF(campaigns<>"","' + sheetName + '",""),' +
    'IF(campaigns<>"","' + windowName + '",""),' +
    'IF(campaigns<>"",updated,""),' +
    'campaigns,budget,IF(status<>"",status,campaign_status),status_reason,cost,conversions,conv_value,clicks,IF(campaigns<>"","",""),campaign_status),' +
    'campaigns<>"")),{"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,"" ,""})';
}
