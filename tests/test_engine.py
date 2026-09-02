from __future__ import annotations

import unittest
from collections import defaultdict
from dataclasses import replace
from pathlib import Path

from budget_automation.engine import run_model
from budget_automation.io import load_accounts, load_config, load_metrics, load_overrides

ROOT = Path(__file__).resolve().parents[1]


class BudgetEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.config = load_config(ROOT / "config/system.json")
        self.accounts = load_accounts(ROOT / "config/accounts.csv")
        self.metrics = load_metrics(ROOT / "data/input/campaign_metrics_production.csv")
        self.overrides = load_overrides(ROOT / "data/input/campaign_overrides.csv")
        self.rows = run_model(self.config, self.accounts, self.metrics, self.overrides)

    def test_multi_account_sources_are_classified(self) -> None:
        self.assertEqual({"ACME", "NORTHSTAR"}, {row.account_key for row in self.rows})

    def test_each_account_budget_reconciles(self) -> None:
        totals = defaultdict(float)
        for row in self.rows: totals[row.account_key] += row.final_budget
        accounts = {row.account_key: row for row in self.accounts}
        for key, total in totals.items():
            self.assertAlmostEqual(accounts[key].monthly_budget + accounts[key].additional_budget, total, places=6)

    def test_active_campaigns_have_minimum_one_dollar(self) -> None:
        active_rows = [row for row in self.rows if row.allocation_eligible]
        self.assertGreaterEqual(min(row.final_budget for row in active_rows), 1.0)
        self.assertGreaterEqual(min(row.daily_budget for row in active_rows), 1.0)

    def test_budget_weight_is_direct_kpi_share_per_account(self) -> None:
        grouped = defaultdict(list)
        for row in self.rows: grouped[row.account_key].append(row)
        for rows in grouped.values(): self.assertAlmostEqual(1.0, sum(row.budget_weight for row in rows), places=6)

    def test_platform_split_is_inactive(self) -> None:
        self.assertFalse(self.config["platform_split"]["enabled"])

    def test_paused_campaign_remains_visible_but_receives_no_allocation(self) -> None:
        campaign = "ACME | Search | Non-Brand"
        paused_metrics = [
            replace(metric, status="PAUSED", campaign_status="PAUSED") if metric.campaign_name == campaign else metric
            for metric in self.metrics
        ]
        rows = run_model(self.config, self.accounts, paused_metrics, self.overrides)
        paused_row = next(row for row in rows if row.campaign_name == campaign)
        self.assertEqual("PAUSED", paused_row.campaign_status)
        self.assertFalse(paused_row.allocation_eligible)
        self.assertEqual(0.0, paused_row.budget_weight)
        self.assertEqual(0.0, paused_row.final_budget)
        self.assertEqual(0.0, paused_row.daily_budget)
        self.assertGreater(paused_row.spend, 0.0)


if __name__ == "__main__": unittest.main()
