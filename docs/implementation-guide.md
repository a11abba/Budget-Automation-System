# Implementation Guide

This guide explains how to deploy and operate the Budget Automation System from this repository.

## 1. What this repository provides

The repository contains a deterministic Python budget-allocation engine, CSV data contracts, automated tests, and a generated Excel reporting view. It is designed to make the allocation logic reviewable, reproducible, and safe to change through Git.

The repository does **not** automatically connect to Google Ads or Google Sheets. Those integrations must be configured separately for each production deployment.

## 2. Prerequisites

- Git
- Python 3.11 or later
- Node.js 18 or later (only required to generate the Excel workbook)
- Access to the production Google Ads exports or the source Google Sheet

Clone the repository:

```bash
git clone https://github.com/a11abba/Budget-Automation-System.git
cd Budget-Automation-System
```

## 3. Configure the account registry

Update `config/accounts.csv` with one row per budget-owning account. Each row defines the monthly budget, additional budget, KPI, minimum campaign budget, calendar mode, and active state.

Do not commit customer names, customer IDs, spend, or other private production data to a public repository. Use a private deployment repository or a secure storage location for production inputs.

## 4. Import campaign metrics

Create `data/input/campaign_metrics_production.csv` using the required columns:

```text
account_key,account_cid,account_name,report_tab,lookback_window,report_last_run,campaign_name,budget,status,status_reason,cost,conversions,conv_value,daily_avg_spend,campaign_status
```

For each campaign, provide a `Current month` row and the desired historical lookback rows, such as `30 days`, `60 days`, or `90 days`.

The current-month status controls allocation eligibility:

- `ENABLED`: the campaign participates in allocation.
- `PAUSED` or any other non-enabled value: the campaign remains visible in output and reporting, but receives zero Budget Weight, Final Budget, and Daily Budget.

Current-month spend from all campaigns, including paused campaigns, is used to calculate the account's remaining budget.

## 5. Configure campaign-level overrides

Update `data/input/campaign_overrides.csv` when a manager needs campaign-specific decisions:

- `selected_window`: `monthly`, `30 days`, `60 days`, or `90 days`.
- `manual_budget_weight`: optional. Manual allocation is used only when the active campaigns' combined manual weight is exactly 100%.
- `promo_multiplier` and `promo_active`: optional promotional pacing controls.
- `notes`: manager context retained in the output.

## 6. Configure model settings

Review `config/system.json` before each implementation:

- `as_of_date`: model date used to calculate remaining days.
- `promo_days_remaining`: promotional pacing duration.
- `minimum_conversions`: low-volume diagnostic threshold.
- `stale_threshold_days`: maximum accepted import age.
- `window_fallback_order`: fallback sequence if the selected KPI window is unavailable.

## 7. Run validation tests

Run the automated test suite before generating recommendations:

```bash
PYTHONPATH=src python -m unittest discover -s tests -v
```

On PowerShell:

```powershell
$env:PYTHONPATH = "$PWD\src"
python -m unittest discover -s tests -v
```

The tests verify account-level reconciliation, KPI weights, minimum budgets for eligible campaigns, and the paused-campaign status rule.

## 8. Run the allocation model

Generate the recommendation CSV and summary:

```bash
PYTHONPATH=src python -m budget_automation.cli
```

Or use PowerShell:

```powershell
.\scripts\run_model.ps1
```

Outputs are written to `data/output/` and are ignored by Git.

## 9. Review and approve the output

Before applying any recommended budgets, verify:

1. Each active account's Final Budget totals its configured monthly budget plus additional budget.
2. Only `ENABLED` campaigns have non-zero allocation values.
3. Paused campaigns remain present for reporting, with zero allocation values.
4. Import timestamps are current and diagnostics do not identify stale or missing data.
5. Any manual-weight override totals exactly 100% across eligible campaigns.
6. Promotions have an explicit multiplier and active flag.

## 10. Google Sheets implementation

The Google Sheet should be treated as an operational interface, while this repository is the versioned allocation engine.

For the V7 spreadsheet implementation:

1. Preserve paused campaigns in the calculation and dashboard population.
2. Use the current-month campaign status to determine eligibility.
3. Set Budget Weight, Final Budget, and Daily Budget to zero for non-enabled campaigns.
4. Keep historical KPI values, spend, and dashboard totals visible for paused campaigns.
5. Test the change in a copy of the spreadsheet with an actual paused campaign before production release.

## 11. Change-management process

1. Create a branch for each change.
2. Update code, tests, and this documentation together.
3. Run the full test suite.
4. Review the generated output with the account manager.
5. Merge only after business approval.
6. Apply equivalent, validated changes to the Google Sheet only when the spreadsheet is part of the production workflow.

This process keeps business rules traceable and prevents spreadsheet-only changes from becoming undocumented production behavior.
