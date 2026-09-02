# Budget Automation System

Git-first, multi-account budget allocation for digital advertising campaigns.

## Features

- Direct KPI-based `Budget Weight` per account.
- Optional manager overwrite through `Manual Budget Weight` when it totals 100%.
- US$1 minimum for every active campaign.
- Paused campaigns remain visible in the output and dashboard data, while being excluded from budget allocation.
- Independent budget reconciliation per account.
- Lookback-window fallback with diagnostics.
- CSV inputs, a deterministic Python engine, tests, and a generated Excel workbook.
- Platform Split is intentionally reserved for future work.

The repository contains fictional sample accounts and campaign data only.

## Run

```powershell
$env:PYTHONPATH = "$PWD\src"
python -m budget_automation.cli
python -m unittest discover -s tests -v
node scripts/build_workbook.mjs
```

Generated outputs are written to `data/output/` and `outputs/` and are ignored by Git.

## Main inputs

- `config/accounts.csv`
- `config/team_assignments.csv`
- `data/input/campaign_metrics_production.csv`
- `data/input/campaign_overrides.csv`

Replace the fictional sample data with private inputs in your own deployment. Never commit client identifiers, spend, conversions, credentials, or production spreadsheet exports to a public fork.

## Campaign status rule

`ENABLED` campaigns participate in automatic and manual allocation. `PAUSED` (or any non-enabled) campaigns remain in the reporting output with their metrics and spend, but have `allocation_eligible=false`, `budget_weight=0`, `final_budget=0`, and `daily_budget=0`. Their current-month spend is still included when the system calculates the account's remaining budget.
