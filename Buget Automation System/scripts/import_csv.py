"""Normalize a Google Ads CSV export into the local campaign_metrics schema."""

from __future__ import annotations

import argparse
import csv
from datetime import date
from pathlib import Path


HEADERS = [
    "account_cid", "account_name", "report_tab", "lookback_window",
    "report_last_run", "campaign_name", "budget", "status", "status_reason",
    "cost", "clicks", "conversions", "conv_value", "daily_avg_spend", "campaign_status",
]


def pick(row: dict[str, str], *names: str, default: str = "") -> str:
    lowered = {key.strip().lower(): value for key, value in row.items()}
    for name in names:
        if name.lower() in lowered:
            return lowered[name.lower()].strip()
    return default


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("--output", required=True)
    parser.add_argument("--account-cid", required=True)
    parser.add_argument("--account-name", required=True)
    parser.add_argument("--window", required=True, choices=["Current month", "30 days", "60 days", "90 days"])
    parser.add_argument("--report-tab", required=True)
    parser.add_argument("--last-run", default=date.today().isoformat())
    parser.add_argument("--append", action="store_true")
    args = parser.parse_args()

    destination = Path(args.output)
    destination.parent.mkdir(parents=True, exist_ok=True)
    mode = "a" if args.append and destination.exists() else "w"
    with Path(args.source).open(newline="", encoding="utf-8-sig") as source, destination.open(mode, newline="", encoding="utf-8") as target:
        writer = csv.DictWriter(target, fieldnames=HEADERS)
        if mode == "w":
            writer.writeheader()
        for row in csv.DictReader(source):
            campaign = pick(row, "Campaign", "Campaign name")
            if not campaign:
                continue
            campaign_status = pick(row, "Campaign status", "Status", default="ENABLED")
            writer.writerow({
                "account_cid": args.account_cid,
                "account_name": args.account_name,
                "report_tab": args.report_tab,
                "lookback_window": args.window,
                "report_last_run": args.last_run,
                "campaign_name": campaign,
                "budget": pick(row, "Budget", default="0"),
                "status": pick(row, "Status", default=campaign_status),
                "status_reason": pick(row, "Status reasons", "Status reason"),
                "cost": pick(row, "Cost", default="0"),
                "clicks": pick(row, "Clicks", default="0"),
                "conversions": pick(row, "Conversions", default="0"),
                "conv_value": pick(row, "Value", "Conversion value", default="0"),
                "daily_avg_spend": pick(row, "Daily avg spend"),
                "campaign_status": campaign_status,
            })


if __name__ == "__main__":
    main()
