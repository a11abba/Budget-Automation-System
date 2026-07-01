$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$env:PYTHONPATH = Join-Path $Root "src"

python -m budget_automation.cli `
  --config (Join-Path $Root "config/system.json") `
  --accounts (Join-Path $Root "config/accounts.csv") `
  --metrics (Join-Path $Root "data/input/campaign_metrics_production.csv") `
  --overrides (Join-Path $Root "data/input/campaign_overrides.csv") `
  --output (Join-Path $Root "data/output/budget_recommendations.csv") `
  --summary (Join-Path $Root "data/output/run_summary.json")
