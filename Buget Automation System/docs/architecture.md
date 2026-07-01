# Architecture

```text
Production Google Sheet
  Month Costs + Sheet KPI Table - 90 Days
                    |
                    v
        raw CSV snapshots (Git)
                    |
                    v
   campaign classifier + account registry
                    |
                    v
 campaign_metrics_production.csv
                    |
          +---------+----------+
          |                    |
 accounts.csv        campaign_overrides.csv
          |                    |
          +---------+----------+
                    v
       Python allocation engine
                    |
          +---------+----------+
          |                    |
 recommendations.csv       tests
          |
          v
 generated multi-account .xlsx
```

## Design decisions

- The source of truth is text (CSV, JSON, Python), so changes are diffable and reviewable.
- Account settings replace duplicated per-client worksheet formulas.
- Campaign classification supports shared Google Ads source tabs and accounts that share a CID but require separate budgets.
- Allocation, manual overwrite validation, minimum budget, and reconciliation run independently per account.
- Hidden legacy tabs are retained in the registry as inactive records.
- Accounts without active source campaigns remain visible in the summary and receive no invented allocation.

## Concurrency

Excel is a generated view, not a concurrent database. Team changes should use short-lived Git branches and pull requests. A future UI/database can consume the same CSV contracts without changing the allocation engine.
