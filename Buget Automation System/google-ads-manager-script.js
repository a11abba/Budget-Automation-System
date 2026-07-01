/**
 * Google Ads Manager Script (MCM)
 *
 * Run from the Google Ads Manager account.
 * Reads account IDs from Manual Input!C1 and writes campaign metrics to:
 * - Month Costs
 * - Sheet KPI Table - 30 Days
 * - Sheet KPI Table - 60 Days
 * - Sheet KPI Table - 90 Days
 */

function main() {
  var SPREADSHEET_URLS = [
    'https://docs.google.com/spreadsheets/d/16PUOFeuXx8TjEookr3vYhoJCJghamDX6oTlTw0oOs98/edit'
    // To add another spreadsheet, put a comma after the line above and add:
    // 'https://docs.google.com/spreadsheets/d/NEW_SPREADSHEET_ID/edit'
  ];

  for (var spreadsheetIndex = 0; spreadsheetIndex < SPREADSHEET_URLS.length; spreadsheetIndex++) {
    processSpreadsheet_(SPREADSHEET_URLS[spreadsheetIndex]);
  }

  Logger.log('All spreadsheet imports completed successfully.');
}

function processSpreadsheet_(spreadsheetUrl) {
  var ss = SpreadsheetApp.openByUrl(spreadsheetUrl);
  var accountIds = getAccountIds_(ss);
  if (accountIds.length === 0) {
    Logger.log('No account IDs found in Manual Input!C1 for ' + spreadsheetUrl);
    return;
  }

  Logger.log('Processing spreadsheet: ' + ss.getName());
  Logger.log('Accounts to process: ' + accountIds.join(', '));

  var today = new Date();
  var outputs = [
    {
      sheetName: 'Month Costs',
      dateCondition: 'segments.date DURING THIS_MONTH'
    },
    {
      sheetName: 'Sheet KPI Table - 30 Days',
      dateCondition: dateBetweenCondition_(today, 30)
    },
    {
      sheetName: 'Sheet KPI Table - 60 Days',
      dateCondition: dateBetweenCondition_(today, 60)
    },
    {
      sheetName: 'Sheet KPI Table - 90 Days',
      dateCondition: dateBetweenCondition_(today, 90)
    }
  ];

  for (var i = 0; i < outputs.length; i++) {
    outputs[i].rows = [];
  }

  var accountIterator = AdsManagerApp.accounts().withIds(accountIds).get();

  while (accountIterator.hasNext()) {
    var account = accountIterator.next();
    AdsManagerApp.select(account);
    Logger.log('Processing account: ' + account.getName() + ' (' + account.getCustomerId() + ')');

    for (var outputIndex = 0; outputIndex < outputs.length; outputIndex++) {
      appendCampaignRows_(outputs[outputIndex].rows, outputs[outputIndex].dateCondition);
    }
  }

  for (var writeIndex = 0; writeIndex < outputs.length; writeIndex++) {
    writeOutput_(ss, outputs[writeIndex].sheetName, outputs[writeIndex].rows);
  }

  Logger.log('Import completed successfully for ' + ss.getName() + '.');
}

function getAccountIds_(ss) {
  var ids = [];
  var manualInput = ss.getSheetByName('Manual Input');
  if (!manualInput) {
    return ids;
  }

  var values = manualInput.getRange('C1:C2').getDisplayValues();
  for (var row = 0; row < values.length; row++) {
    var text = String(values[row][0] || '').trim();
    var matches = text.match(/\d{3}-\d{3}-\d{4}/g);
    if (!matches) {
      continue;
    }

    for (var matchIndex = 0; matchIndex < matches.length; matchIndex++) {
      if (ids.indexOf(matches[matchIndex]) === -1) {
        ids.push(matches[matchIndex]);
      }
    }
  }

  return ids;
}

function appendCampaignRows_(rows, dateCondition) {
  var query =
    'SELECT ' +
    'campaign.status, ' +
    'campaign.name, ' +
    'campaign_budget.name, ' +
    'campaign_budget.amount_micros, ' +
    'campaign_budget.type, ' +
    'customer.currency_code, ' +
    'metrics.cost_micros, ' +
    'metrics.conversions_value, ' +
    'metrics.conversions ' +
    'FROM campaign ' +
    'WHERE metrics.impressions > 0 AND ' + dateCondition;

  var report = AdsApp.search(query);

  while (report.hasNext()) {
    var row = report.next();
    var currencyCode = row.customer && row.customer.currencyCode ? row.customer.currencyCode : '';
    var budgetMicros = row.campaignBudget && row.campaignBudget.amountMicros ? row.campaignBudget.amountMicros : 0;
    var budget = budgetMicros / 1000000;
    var budgetName = row.campaignBudget && row.campaignBudget.name ? row.campaignBudget.name : '';
    var budgetType = row.campaignBudget && row.campaignBudget.type ? row.campaignBudget.type : '';
    var cost = (row.metrics.costMicros || 0) / 1000000;
    var convValue = row.metrics.conversionsValue || 0;
    var conversions = row.metrics.conversions || 0;
    var campaignStatus = row.campaign.status || '';

    rows.push([
      campaignStatus,
      row.campaign.name,
      budgetName,
      currencyCode,
      budget,
      budgetType,
      currencyCode,
      campaignStatus,
      '',
      cost,
      convValue,
      conversions
    ]);
  }
}

function writeOutput_(ss, sheetName, rows) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log("Sheet '" + sheetName + "' not found.");
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow >= 12) {
    sheet.getRange(12, 1, lastRow - 11, 12).clearContent();
  }

  if (rows.length > 0) {
    sheet.getRange(12, 1, rows.length, 12).setValues(rows);
  }

  Logger.log(sheetName + ' updated with ' + rows.length + ' rows.');
}

function dateBetweenCondition_(today, daysBack) {
  var start = new Date(today.getTime());
  start.setDate(start.getDate() - daysBack);
  return "segments.date BETWEEN '" + formatDate_(start) + "' AND '" + formatDate_(today) + "'";
}

function formatDate_(date) {
  var year = date.getFullYear();
  var month = ('0' + (date.getMonth() + 1)).slice(-2);
  var day = ('0' + date.getDate()).slice(-2);
  return year + '-' + month + '-' + day;
}
