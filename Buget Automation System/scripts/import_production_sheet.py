"""Normalize the two shared CSV tabs exported from the production workbook."""
from __future__ import annotations

import argparse
import csv
import re
from datetime import date
from pathlib import Path

from budget_automation.io import load_accounts

HEADERS = ["account_key", "account_cid", "account_name", "report_tab", "lookback_window", "report_last_run", "campaign_name", "budget", "status", "status_reason", "cost", "clicks", "conversions", "conv_value", "daily_avg_spend", "campaign_status"]


def money(value: str) -> str:
    return (value or "0").replace("$", "").replace(",", "")


def rows_after_header(path: Path):
    with path.open(newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.reader(handle))
    index = next(i for i, row in enumerate(rows) if row and row[0].strip() == "Status")
    headers = rows[index]
    for row in rows[index + 1:]:
        yield dict(zip(headers, row))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--accounts", default="config/accounts.csv")
    parser.add_argument("--current", default="data/input/production_month_costs_raw.csv")
    parser.add_argument("--days90", default="data/input/production_kpi_90_days_raw.csv")
    parser.add_argument("--output", default="data/input/campaign_metrics_production.csv")
    parser.add_argument("--last-run", default=date.today().isoformat())
    args = parser.parse_args()
    accounts = load_accounts(args.accounts)
    sources = [(Path(args.current), "Month Costs", "Current month"), (Path(args.days90), "Sheet KPI Table - 90 Days", "90 days")]
    output: list[dict[str, str]] = []
    for path, tab, window in sources:
        for row in rows_after_header(path):
            campaign = (row.get("Campaign") or "").strip()
            if not campaign: continue
            account = next((item for item in accounts if item.campaign_pattern and re.search(item.campaign_pattern, campaign, re.I)), None)
            if not account: continue
            status = (row.get("Status") or "ENABLED").strip()
            output.append({"account_key": account.account_key, "account_cid": account.account_cid, "account_name": account.account_name,
                "report_tab": tab, "lookback_window": window, "report_last_run": args.last_run, "campaign_name": campaign, "budget": "0",
                "status": status, "status_reason": "", "cost": money(row.get("Cost", "0")), "clicks": money(row.get("Clicks", "0")), "conversions": money(row.get("Conversions", "0")),
                "conv_value": money(row.get("Value", "0")), "daily_avg_spend": "", "campaign_status": status})
    destination = Path(args.output); destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=HEADERS); writer.writeheader(); writer.writerows(output)
    print(f"Wrote {len(output)} production metric rows to {destination}")


if __name__ == "__main__": main()
