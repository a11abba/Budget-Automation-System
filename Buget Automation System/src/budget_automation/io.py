from __future__ import annotations

import csv
import json
from datetime import date
from pathlib import Path
from typing import Iterable

from .models import Account, Metric, Override, Recommendation


def _float(value: object, default: float = 0.0) -> float:
    text = str(value or "").strip().replace("$", "").replace(",", "")
    return float(text) if text else default


def _optional_float(value: object) -> float | None:
    text = str(value or "").strip().lower().replace("x", "")
    return float(text) if text else None


def _date(value: object) -> date | None:
    text = str(value or "").strip()
    return date.fromisoformat(text) if text else None


def _bool(value: object) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "y"}


def load_config(path: str | Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_accounts(path: str | Path) -> list[Account]:
    with Path(path).open(newline="", encoding="utf-8-sig") as handle:
        return [Account(
            account_key=row["account_key"].strip(), account_cid=(row.get("account_cid") or "").strip(),
            account_name=(row.get("account_name") or row["account_key"]).strip(), source_tab=(row.get("source_tab") or "").strip(),
            campaign_pattern=(row.get("campaign_pattern") or "").strip(), monthly_budget=_float(row.get("monthly_budget")),
            additional_budget=_float(row.get("additional_budget")), days_mode=(row.get("days_mode") or "total").strip(),
            distribution_model=(row.get("distribution_model") or "automatic").strip(), main_kpi=(row.get("main_kpi") or "conv_value").strip(),
            minimum_campaign_budget=_float(row.get("minimum_campaign_budget"), 1.0), active=_bool(row.get("active", "true")),
        ) for row in csv.DictReader(handle) if row.get("account_key", "").strip()]


def load_metrics(path: str | Path) -> list[Metric]:
    with Path(path).open(newline="", encoding="utf-8-sig") as handle:
        return [Metric(
            account_key=(row.get("account_key") or row.get("account_name") or "").strip(), account_cid=(row.get("account_cid") or "").strip(),
            account_name=(row.get("account_name") or "").strip(), report_tab=row["report_tab"].strip(), lookback_window=row["lookback_window"].strip(),
            report_last_run=_date(row.get("report_last_run")), campaign_name=row["campaign_name"].strip(), budget=_float(row.get("budget")),
            status=(row.get("status") or "").strip(), status_reason=(row.get("status_reason") or "").strip(), cost=_float(row.get("cost")),
            clicks=_float(row.get("clicks")), conversions=_float(row.get("conversions")), conv_value=_float(row.get("conv_value")), daily_avg_spend=_optional_float(row.get("daily_avg_spend")),
            campaign_status=(row.get("campaign_status") or "").strip(),
        ) for row in csv.DictReader(handle) if row.get("campaign_name", "").strip()]


def load_overrides(path: str | Path) -> list[Override]:
    with Path(path).open(newline="", encoding="utf-8-sig") as handle:
        return [Override(
            account_key=(row.get("account_key") or row.get("account_cid") or "").strip(), campaign_name=row["campaign_name"].strip(),
            selected_window=(row.get("selected_window") or "monthly").strip(), manual_budget_weight=_optional_float(row.get("manual_budget_weight")),
            notes=(row.get("notes") or "").strip(), promo_multiplier=_optional_float(row.get("promo_multiplier")), promo_active=_bool(row.get("promo_active")),
            last_reviewed=_date(row.get("last_reviewed")),
        ) for row in csv.DictReader(handle) if row.get("campaign_name", "").strip()]


def write_recommendations(path: str | Path, rows: Iterable[Recommendation]) -> None:
    destination = Path(path); destination.parent.mkdir(parents=True, exist_ok=True)
    data = [row.as_dict() for row in rows]
    if not data: raise ValueError("No active campaigns were available for output")
    with destination.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(data[0].keys())); writer.writeheader(); writer.writerows(data)
