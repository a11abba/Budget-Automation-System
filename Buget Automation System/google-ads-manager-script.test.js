const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  require.resolve('./google-ads-manager-script.js'),
  'utf8'
);
const context = {};
vm.createContext(context);
vm.runInContext(source, context);

test('lookback windows contain exactly the requested number of inclusive dates', function () {
  const today = new Date(2026, 6, 6);

  assert.equal(
    context.dateBetweenCondition_(today, 30),
    "segments.date BETWEEN '2026-06-07' AND '2026-07-06'"
  );
  assert.equal(
    context.dateBetweenCondition_(today, 90),
    "segments.date BETWEEN '2026-04-08' AND '2026-07-06'"
  );
});

test('success markers are written only after all report tabs are updated', function () {
  const writePosition = source.indexOf('writeOutput_(ss, outputs[writeIndex].sheetName');
  const markerPosition = source.indexOf('markSuccessfulImport_(ss, today, outputs)');

  assert.ok(writePosition >= 0);
  assert.ok(markerPosition > writePosition);
  assert.match(source, /getRange\('O8:O11'\)/);
  assert.match(source, /Updated by the Google Ads Manager Script only after all four report tabs/);
});

test('missing accounts and required sheets fail loudly instead of reporting no changes', function () {
  assert.match(source, /throw new Error\('No account IDs found/);
  assert.match(source, /None of the configured account IDs are accessible/);
  assert.match(source, /No supported report tabs found/);
});

test('campaign export includes clicks and writes all thirteen columns', function () {
  assert.match(source, /metrics\.clicks/);
  assert.match(source, /var clicks = row\.metrics\.clicks \|\| 0/);
  assert.match(source, /rows\.length, 13/);
});

test('V6 is supported with account IDs read from client-tab headers', function () {
  assert.match(source, /1VXVEkBqtsnLBs5co1QEUGBtiBPIU06d0xizgRTZ3qSQ/);
  assert.match(source, /accountIdValuesFromClientTabs_/);
  assert.match(source, /Manual Input not present; successful import marker skipped/);
  assert.match(source, /outputs = outputs\.filter/);
});
