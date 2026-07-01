$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$SpreadsheetId = "1VXVEkBqtsnLBs5co1QEUGBtiBPIU06d0xizgRTZ3qSQ"
$ExportBase = "https://docs.google.com/spreadsheets/d/$SpreadsheetId/export?format=csv&gid="

Invoke-WebRequest -Uri ($ExportBase + "1000001") -OutFile (Join-Path $Root "data/input/production_month_costs_raw.csv")
Invoke-WebRequest -Uri ($ExportBase + "1000002") -OutFile (Join-Path $Root "data/input/production_kpi_90_days_raw.csv")

$env:PYTHONPATH = Join-Path $Root "src"
python (Join-Path $Root "scripts/import_production_sheet.py") --accounts (Join-Path $Root "config/accounts.csv") --current (Join-Path $Root "data/input/production_month_costs_raw.csv") --days90 (Join-Path $Root "data/input/production_kpi_90_days_raw.csv") --output (Join-Path $Root "data/input/campaign_metrics_production.csv") --last-run (Get-Date -Format "yyyy-MM-dd")
python -m unittest discover -s (Join-Path $Root "tests") -v
powershell -ExecutionPolicy Bypass -File (Join-Path $Root "scripts/run_model.ps1")

$Node = "C:\Users\aline alvaro\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if (-not (Test-Path $Node)) { $Node = "node" }
& $Node (Join-Path $Root "scripts/build_workbook.mjs") $Root
