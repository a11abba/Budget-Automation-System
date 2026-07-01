from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

from .engine import run_model, segment_summary
from .io import load_accounts, load_config, load_metrics, load_overrides, write_recommendations


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run the multi-account local budget model")
    parser.add_argument("--config", default="config/system.json")
    parser.add_argument("--accounts", default="config/accounts.csv")
    parser.add_argument("--metrics", default="data/input/campaign_metrics_production.csv")
    parser.add_argument("--overrides", default="data/input/campaign_overrides.csv")
    parser.add_argument("--output", default="data/output/budget_recommendations.csv")
    parser.add_argument("--summary", default="data/output/run_summary.json")
    return parser


def main() -> None:
    args = build_parser().parse_args()
    accounts = load_accounts(args.accounts)
    recommendations = run_model(load_config(args.config), accounts, load_metrics(args.metrics), load_overrides(args.overrides))
    write_recommendations(args.output, recommendations)
    totals: dict[str, float] = defaultdict(float)
    minimums: dict[str, float] = {}
    for row in recommendations:
        totals[row.account_key] += row.final_budget
        minimums[row.account_key] = min(minimums.get(row.account_key, row.final_budget), row.final_budget)
    summary_path = Path(args.summary); summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps({"campaign_count": len(recommendations), "account_count": len(totals),
        "final_budget_by_account": {key: round(value, 6) for key, value in totals.items()},
        "minimum_final_budget_by_account": {key: round(value, 6) for key, value in minimums.items()},
        "minimum_daily_budget": round(min(row.daily_budget for row in recommendations), 6), "segments": segment_summary(recommendations)}, indent=2), encoding="utf-8")
    print(f"Wrote {len(recommendations)} recommendations across {len(totals)} accounts to {args.output}")


if __name__ == "__main__": main()
