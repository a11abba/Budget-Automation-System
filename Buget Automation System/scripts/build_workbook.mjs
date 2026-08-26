import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const root = path.resolve(process.argv[2] || ".");
const outputPath = path.resolve(process.argv[3] || path.join(root, "outputs/local-budget-automation/budget_automation_system.xlsx"));
const previewDir = path.join(root, ".build/previews");

function parseCsv(text) {
  const rows = []; let row = []; let value = ""; let quoted = false;
  for (let i = 0; i < text.length; i += 1) { const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { value += '"'; i += 1; } else if (c === '"') quoted = false; else value += c; }
    else if (c === '"') quoted = true; else if (c === ",") { row.push(value); value = ""; }
    else if (c === "\n") { row.push(value.replace(/\r$/, "")); if (row.some((x) => x !== "")) rows.push(row); row = []; value = ""; } else value += c;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  const [headers, ...data] = rows; return data.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])));
}
const readCsv = async (file) => parseCsv(await fs.readFile(path.join(root, file), "utf8"));
const config = JSON.parse(await fs.readFile(path.join(root, "config/system.json"), "utf8"));
const accounts = await readCsv("config/accounts.csv");
const assignments = await readCsv("config/team_assignments.csv");
const recommendations = await readCsv("data/output/budget_recommendations.csv");
const overrides = await readCsv("data/input/campaign_overrides.csv");
const metrics = await readCsv("data/input/campaign_metrics_production.csv");
const modelEnd = recommendations.length + 1;

const wb = Workbook.create();
const names = ["Instructions", "Account Summary", "Accounts", "Campaign Overrides", "Budget Model", "Segment Split", "Source Data", "Team Assignments", "Settings"];
const sheets = Object.fromEntries(names.map((name) => [name, wb.worksheets.add(name)]));
const colors = { navy: "#1F4E78", header: "#B7E1CD", blue: "#D9EAF7", yellow: "#FFF2CC", green: "#D9EAD3", red: "#F4CCCC", gray: "#E7E6E6", white: "#FFFFFF" };
const title = (sheet, range, text) => { sheet.mergeCells(range); const r = sheet.getRange(range); r.values = [[text]]; r.format = { fill: colors.navy, font: { bold: true, color: colors.white, size: 16 }, verticalAlignment: "center" }; r.format.rowHeight = 32; };
const header = (range) => { range.format = { fill: colors.header, font: { bold: true }, wrapText: true, verticalAlignment: "center", borders: { preset: "outside", style: "thin", color: "#9EADAA" } }; range.format.rowHeight = 34; };
const body = (range) => { range.format.borders = { insideHorizontal: { style: "thin", color: "#D9E2E3" }, bottom: { style: "thin", color: "#D9E2E3" } }; };

const ins = sheets["Instructions"]; ins.showGridLines = false; title(ins, "A1:F1", "Budget Automation System — Multi-account Local Edition");
ins.getRange("A3:C3").values = [["Step", "Action", "Source"]]; header(ins.getRange("A3:C3"));
ins.getRange("A4:C9").values = [[1,"Update account budgets/settings","config/accounts.csv"],[2,"Import shared production tabs","python scripts/import_production_sheet.py"],[3,"Review manager overrides","data/input/campaign_overrides.csv"],[4,"Run allocation engine","powershell -File scripts/run_model.ps1"],[5,"Build workbook","node scripts/build_workbook.mjs"],[6,"Validate","python -m unittest discover -s tests -v"]]; body(ins.getRange("A4:C9"));
ins.getRange("A11:B14").values = [["Official automatic weight","Direct KPI share (Budget Weight)"],["Manager overwrite","Manual Budget Weight, valid only when the account totals 100%"],["Active campaign floor","US$ 1 minimum in final and daily budgets"],["Platform Split","Reserved for future work and excluded from calculations"]];
ins.getRange("A11:A14").format = { fill: colors.gray, font: { bold: true } }; body(ins.getRange("A11:B14")); ins.getRange("A:A").format.columnWidth = 26; ins.getRange("B:B").format.columnWidth = 58; ins.getRange("C:C").format.columnWidth = 48;

const summary = sheets["Account Summary"]; title(summary, "A1:J1", "Account Summary");
const activeAccounts = accounts.filter((a) => String(a.active).toLowerCase() === "true");
summary.getRange("A3:J3").values = [["Account Key","Account","CID","Monthly Budget","Campaigns","Recommended Total","Difference","Minimum Final","Minimum Daily","Status"]]; header(summary.getRange("A3:J3"));
const endSummary = activeAccounts.length + 3;
summary.getRange(`A4:D${endSummary}`).values = activeAccounts.map((a) => [a.account_key,a.account_name,a.account_cid,Number(a.monthly_budget)+Number(a.additional_budget||0)]);
for (let r = 4; r <= endSummary; r += 1) { summary.getRange(`E${r}`).formulas = [[`=COUNTIF('Budget Model'!$A$2:$A$${modelEnd},A${r})`]]; summary.getRange(`F${r}`).formulas = [[`=SUMIF('Budget Model'!$A$2:$A$${modelEnd},A${r},'Budget Model'!$R$2:$R$${modelEnd})`]]; summary.getRange(`G${r}`).formulas = [[`=F${r}-D${r}`]]; summary.getRange(`H${r}`).formulas = [[`=IF(E${r}=0,"",MINIFS('Budget Model'!$R$2:$R$${modelEnd},'Budget Model'!$A$2:$A$${modelEnd},A${r}))`]]; summary.getRange(`I${r}`).formulas = [[`=IF(E${r}=0,"",MINIFS('Budget Model'!$V$2:$V$${modelEnd},'Budget Model'!$A$2:$A$${modelEnd},A${r}))`]]; summary.getRange(`J${r}`).formulas = [[`=IF(E${r}=0,"No active data",IF(AND(ABS(G${r})<0.01,H${r}>=1,I${r}>=1),"OK","Review"))`]]; }
summary.getRange(`D4:I${endSummary}`).format.numberFormat = '"$"#,##0.00'; body(summary.getRange(`A4:J${endSummary}`)); summary.getRange("A:A").format.columnWidth=18; summary.getRange("B:B").format.columnWidth=24; summary.getRange("C:C").format.columnWidth=18; summary.getRange("D:I").format.columnWidth=16; summary.getRange("J:J").format.columnWidth=18; summary.freezePanes.freezeRows(3);

function writeObjects(sheet, rows, headers, labels, fill = colors.blue) { sheet.getRange(`A1:${String.fromCharCode(64+headers.length)}1`).values=[labels]; header(sheet.getRange(`A1:${String.fromCharCode(64+headers.length)}1`)); if(rows.length){ const end=rows.length+1; sheet.getRange(`A2:${String.fromCharCode(64+headers.length)}${end}`).values=rows.map((r)=>headers.map((h)=>r[h]??"")); sheet.getRange(`A2:${String.fromCharCode(64+headers.length)}${end}`).format.fill=fill; body(sheet.getRange(`A2:${String.fromCharCode(64+headers.length)}${end}`)); } sheet.freezePanes.freezeRows(1); }

writeObjects(sheets["Accounts"], accounts, ["account_key","account_cid","account_name","source_tab","campaign_pattern","monthly_budget","additional_budget","days_mode","distribution_model","main_kpi","minimum_campaign_budget","active"], ["Account Key","CID","Account","Legacy Tab","Campaign Pattern","Monthly Budget","Additional Budget","Days Mode","Distribution","Main KPI","Minimum","Active"], colors.yellow);
sheets["Accounts"].getRange("A:L").format.columnWidth=16; sheets["Accounts"].getRange("C:C").format.columnWidth=25; sheets["Accounts"].getRange("E:E").format.columnWidth=38;
if(accounts.length){ sheets["Accounts"].getRange(`J2:J${accounts.length+1}`).dataValidation={rule:{type:"list",values:["conversions","conv_value","clicks"]}}; }
writeObjects(sheets["Campaign Overrides"], overrides, ["account_key","campaign_name","selected_window","manual_budget_weight","notes","promo_multiplier","promo_active","last_reviewed"], ["Account Key","Campaign","Selected Window","Manual Budget Weight","Notes","Promo Multiplier","Promo Active","Last Reviewed"], colors.yellow);
sheets["Campaign Overrides"].getRange("A:A").format.columnWidth=18; sheets["Campaign Overrides"].getRange("B:B").format.columnWidth=55; sheets["Campaign Overrides"].getRange("C:H").format.columnWidth=18;

const modelHeaders=["Account Key","CID","Account","Campaign","Account Budget","Segment","Selected Window","Effective Window","Current Budget","Spend","Clicks","Conversions","Conversion Value","CPA","KPI","Budget Weight","Manual Weight","Final Budget","Promo Multiplier","Promo Active","Effective Weight","Daily Budget","Notes","Diagnostics"];
const modelKeys=["account_key","account_cid","account_name","campaign_name","account_budget","segment","selected_window","effective_window","current_budget","spend","clicks","conversions","conv_value","cpa","kpi_value","budget_weight","manual_budget_weight","final_budget","promo_multiplier","promo_active","effective_weight","daily_budget","notes","diagnostics"];
writeObjects(sheets["Budget Model"], recommendations, modelKeys, modelHeaders, colors.green);
sheets["Budget Model"].getRange(`E2:E${modelEnd}`).format.numberFormat='"$"#,##0.00'; sheets["Budget Model"].getRange(`I2:J${modelEnd}`).format.numberFormat='"$"#,##0.00'; sheets["Budget Model"].getRange(`K2:L${modelEnd}`).format.numberFormat='#,##0.00'; sheets["Budget Model"].getRange(`M2:O${modelEnd}`).format.numberFormat='"$"#,##0.00'; sheets["Budget Model"].getRange(`P2:Q${modelEnd}`).format.numberFormat="0.00%"; sheets["Budget Model"].getRange(`R2:R${modelEnd}`).format.numberFormat='"$"#,##0.00'; sheets["Budget Model"].getRange(`U2:U${modelEnd}`).format.numberFormat="0.00%"; sheets["Budget Model"].getRange(`V2:V${modelEnd}`).format.numberFormat='"$"#,##0.00'; sheets["Budget Model"].getRange("A:C").format.columnWidth=18; sheets["Budget Model"].getRange("D:D").format.columnWidth=55; sheets["Budget Model"].getRange("E:V").format.columnWidth=16; sheets["Budget Model"].getRange("W:X").format.columnWidth=36;

const segmentRows=[]; for(const account of activeAccounts){ const selected=recommendations.filter((r)=>r.account_key===account.account_key); const totals=new Map(); for(const row of selected) totals.set(row.segment,(totals.get(row.segment)||0)+Number(row.final_budget)); for(const [segment,budget] of totals) segmentRows.push({account_key:account.account_key,segment,budget}); }
writeObjects(sheets["Segment Split"], segmentRows, ["account_key","segment","budget"], ["Account Key","Segment","Recommended Budget"], colors.green); sheets["Segment Split"].getRange("A:C").format.columnWidth=24;
writeObjects(sheets["Source Data"], metrics, ["account_key","lookback_window","report_last_run","campaign_name","status","cost","clicks","conversions","conv_value","report_tab"], ["Account Key","Window","Last Run","Campaign","Status","Cost","Clicks","Conversions","Conversion Value","Source Tab"], colors.blue); sheets["Source Data"].getRange("A:C").format.columnWidth=18; sheets["Source Data"].getRange("D:D").format.columnWidth=55; sheets["Source Data"].getRange("E:J").format.columnWidth=18;
writeObjects(sheets["Team Assignments"], assignments, ["employee_email","account_key","role","active"], ["Employee Email","Account Key","Role","Active"], colors.yellow); sheets["Team Assignments"].getRange("A:D").format.columnWidth=24;
const settings=[{section:"calendar",key:"as_of_date",value:config.calendar.as_of_date},{section:"model",key:"manual_override_total",value:config.model.manual_override_total},{section:"model",key:"minimum_conversions",value:config.model.minimum_conversions},{section:"segment_split",key:"mode",value:config.segment_split.allocation_mode},{section:"platform_split",key:"enabled",value:String(config.platform_split.enabled)},{section:"platform_split",key:"note",value:config.platform_split.note}];
writeObjects(sheets["Settings"], settings, ["section","key","value"], ["Section","Key","Value"], colors.gray); sheets["Settings"].getRange("A:B").format.columnWidth=24; sheets["Settings"].getRange("C:C").format.columnWidth=80;

await fs.mkdir(path.dirname(outputPath),{recursive:true}); await fs.mkdir(previewDir,{recursive:true});
for(const sheetName of names){ const preview=await wb.render({sheetName,autoCrop:"all",scale:1,format:"png"}); await fs.writeFile(path.join(previewDir,`${sheetName.replaceAll(" ","_")}.png`),new Uint8Array(await preview.arrayBuffer())); }
console.log((await wb.inspect({kind:"table",range:`'Accounts'!I1:J${Math.min(accounts.length+1,8)}`,include:"values,formulas",tableMaxRows:8,tableMaxCols:2})).ndjson);
console.log((await wb.inspect({kind:"table",range:`'Budget Model'!J1:P${Math.min(modelEnd,8)}`,include:"values,formulas",tableMaxRows:8,tableMaxCols:7})).ndjson);
console.log((await wb.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!",options:{useRegex:true,maxResults:300},summary:"formula error scan"})).ndjson);
const output=await SpreadsheetFile.exportXlsx(wb); const bytes = output instanceof Uint8Array ? output : output.data; await fs.writeFile(outputPath,bytes); console.log(`Wrote ${outputPath}`);
