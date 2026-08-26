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
        self.assertGreaterEqual(len({row.account_key for row in self.rows}), 8)
        self.assertTrue(any(row.account_key == "TWE_ACAD" for row in self.rows))
        self.assertTrue(any(row.account_key == "BAS" for row in self.rows))

    def test_each_account_budget_reconciles(self) -> None:
        totals = defaultdict(float)
        for row in self.rows: totals[row.account_key] += row.final_budget
        accounts = {row.account_key: row for row in self.accounts}
        for key, total in totals.items():
            self.assertAlmostEqual(accounts[key].monthly_budget + accounts[key].additional_budget, total, places=6)

    def test_active_campaigns_have_minimum_one_dollar(self) -> None:
        self.assertGreaterEqual(min(row.final_budget for row in self.rows), 1.0)
        self.assertGreaterEqual(min(row.daily_budget for row in self.rows), 1.0)

    def test_budget_weight_is_direct_kpi_share_per_account(self) -> None:
        grouped = defaultdict(list)
        for row in self.rows: grouped[row.account_key].append(row)
        for rows in grouped.values():
            self.assertAlmostEqual(1.0, sum(row.budget_weight for row in rows), places=6)
            top = max(rows, key=lambda row: row.kpi_value)
            self.assertEqual(top.budget_weight, max(row.budget_weight for row in rows))

    def test_invalid_partial_manual_weights_do_not_replace_automatic_weights(self) -> None:
        self.assertTrue(all(abs(row.effective_weight - row.budget_weight) < 1e-9 for row in self.rows))

    def test_clicks_can_drive_kpi_weight(self) -> None:
        source_account = next(item for item in self.accounts if item.account_key == self.metrics[0].account_key)
        account = replace(source_account, main_kpi="clicks")
        metrics = [replace(row, clicks=float(index + 1)) for index, row in enumerate(self.metrics) if row.account_key == account.account_key]
        rows = run_model(self.config, [account], metrics, self.overrides)
        self.assertTrue(rows)
        self.assertTrue(all(row.kpi_value == row.clicks for row in rows))
        self.assertEqual(max(rows, key=lambda row: row.clicks).budget_weight, max(row.budget_weight for row in rows))

    def test_platform_split_is_inactive(self) -> None:
        self.assertFalse(self.config["platform_split"]["enabled"])


if __name__ == "__main__": unittest.main()
