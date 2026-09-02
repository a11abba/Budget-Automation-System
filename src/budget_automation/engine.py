from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from math import isclose

from .models import Account, Metric, Override, Recommendation

WINDOW_ALIASES = {"monthly": "Current month", "current month": "Current month", "30 days": "30 days", "60 days": "60 days", "90 days": "90 days"}


def _enabled(metric: Metric) -> bool:
    return (metric.campaign_status or metric.status).upper() == "ENABLED"


def _segment(name: str) -> str:
    lowered = name.lower()
    if "snbr" in lowered: return "SNBR"
    if "sbra" in lowered: return "SBRA"
    if "call" in lowered: return "Call"
    if "pmax" in lowered or "performance max" in lowered: return "pMax"
    if "youtube" in lowered or "| yt |" in lowered: return "YouTube"
    if "facebook" in lowered or "meta" in lowered: return "Facebook"
    return "General"


def _remaining_days(as_of: date, mode: str) -> int:
    next_month = (as_of.replace(day=28) + timedelta(days=4)).replace(day=1)
    month_end = next_month - timedelta(days=1)
    if mode.lower() != "business": return max(1, (month_end - as_of).days + 1)
    return max(1, sum(1 for offset in range((month_end - as_of).days + 1) if (as_of + timedelta(days=offset)).weekday() < 5))


def _choose_metric(available: dict[str, Metric], selected: str, fallback_order: list[str]) -> tuple[Metric, str, bool]:
    target = WINDOW_ALIASES.get(selected.strip().lower(), "Current month")
    if target in available: return available[target], target, False
    for window in fallback_order:
        if window in available: return available[window], window, True
    key = next(iter(available)); return available[key], key, True


def run_model(config: dict, accounts: list[Account], metrics: list[Metric], overrides: list[Override]) -> list[Recommendation]:
    model_config, calendar_config = config["model"], config["calendar"]
    as_of = date.fromisoformat(calendar_config["as_of_date"])
    fallback_order = model_config.get("window_fallback_order", ["Current month", "30 days", "60 days", "90 days"])
    stale_days = int(model_config.get("stale_threshold_days", 14))
    minimum_conversions = float(model_config.get("minimum_conversions", 1))
    by_account_campaign: dict[tuple[str, str], dict[str, Metric]] = defaultdict(dict)
    # Keep every current campaign in the reporting population.  Status controls
    # allocation, not visibility: paused campaigns must remain in the dashboard
    # with their historical metrics, but receive no recommended budget.
    for metric in metrics:
        by_account_campaign[(metric.account_key, metric.campaign_name)][metric.lookback_window] = metric
    override_map = {(item.account_key, item.campaign_name): item for item in overrides}
    recommendations: list[Recommendation] = []

    for account in accounts:
        if not account.active: continue
        account_rows: list[Recommendation] = []
        keys = sorted((key for key in by_account_campaign if key[0] == account.account_key), key=lambda key: key[1].lower())
        for key in keys:
            windows = by_account_campaign[key]
            override = override_map.get(key, Override(key[0], key[1]))
            chosen, effective_window, used_fallback = _choose_metric(windows, override.selected_window, fallback_order)
            current = windows.get("Current month", chosen)
            allocation_eligible = _enabled(current)
            diagnostics: list[str] = []
            if "Current month" not in windows: diagnostics.append("missing current month")
            if used_fallback: diagnostics.append(f"window fallback: {effective_window}")
            if chosen.conversions < minimum_conversions: diagnostics.append("low volume")
            if not chosen.report_last_run: diagnostics.append("missing report timestamp")
            elif (as_of - chosen.report_last_run).days > stale_days: diagnostics.append("stale report")
            kpi_value = chosen.conv_value if account.main_kpi == "conv_value" else chosen.conversions
            account_rows.append(Recommendation(
                account_key=account.account_key, account_cid=account.account_cid or chosen.account_cid, account_name=account.account_name,
                campaign_name=chosen.campaign_name, account_budget=account.monthly_budget + account.additional_budget, segment=_segment(chosen.campaign_name),
                selected_window=override.selected_window, effective_window=effective_window, current_budget=current.budget, spend=chosen.cost,
                conversions=chosen.conversions, conv_value=chosen.conv_value, cpa=(chosen.cost / chosen.conversions) if chosen.conversions > 0 else None,
                kpi_value=kpi_value, manual_budget_weight=override.manual_budget_weight, promo_multiplier=override.promo_multiplier,
                promo_active=override.promo_active, notes=override.notes, campaign_status=current.campaign_status or current.status,
                allocation_eligible=allocation_eligible, diagnostics=diagnostics,
            ))
        if not account_rows: continue

        total_budget = account.monthly_budget + account.additional_budget
        eligible_rows = [row for row in account_rows if row.allocation_eligible]
        minimum, count = account.minimum_campaign_budget, len(eligible_rows)
        remaining_days = _remaining_days(as_of, account.days_mode)
        current_month_spend = sum(w["Current month"].cost for key, w in by_account_campaign.items() if key[0] == account.account_key and "Current month" in w)
        kpi_total = sum(max(0.0, row.kpi_value) for row in eligible_rows)
        for row in account_rows:
            row.budget_weight = (max(0.0, row.kpi_value) / kpi_total if kpi_total > 0 else 1.0 / count) if row.allocation_eligible and count else 0.0
        manual_total = sum(row.manual_budget_weight or 0.0 for row in eligible_rows)
        manual_is_valid = isclose(manual_total, float(model_config.get("manual_override_total", 1.0)), abs_tol=1e-6)
        for row in account_rows:
            row.effective_weight = ((row.manual_budget_weight or 0.0) if manual_is_valid else row.budget_weight) if row.allocation_eligible else 0.0
        effective_total = sum(row.effective_weight for row in eligible_rows)
        distributable = max(0.0, total_budget - count * minimum)
        for row in eligible_rows:
            normalized = row.effective_weight / effective_total if effective_total > 0 else 1.0 / count
            row.final_budget = minimum + distributable * normalized if total_budget >= count * minimum else total_budget / count

        remaining_budget = max(0.0, total_budget - current_month_spend)
        extra_pool = max(0.0, remaining_budget - count * minimum * remaining_days)
        promo_days_setting = int(calendar_config.get("promo_days_remaining", 0))
        raw_extras: list[float] = []
        for row in eligible_rows:
            multiplier = row.promo_multiplier if row.promo_active and row.promo_multiplier and row.promo_multiplier > 0 else 1.0
            promo_days = min(remaining_days, max(0, promo_days_setting)) if row.promo_active else 0
            equivalent_days = remaining_days + promo_days * (multiplier - 1)
            pacing = remaining_days / max(1.0, equivalent_days) if row.promo_active and remaining_days > promo_days else 1.0
            raw_extras.append((extra_pool * row.effective_weight / max(1, remaining_days)) * pacing * multiplier)
        raw_total, extra_cap = sum(raw_extras), max(0.0, remaining_budget - count * minimum)
        scale = min(1.0, extra_cap / raw_total) if raw_total > 0 else 0.0
        for row, extra in zip(eligible_rows, raw_extras):
            row.daily_budget = minimum + extra * scale
            if remaining_budget < count * minimum: row.diagnostics.append("remaining budget below active-campaign minimum")
        recommendations.extend(account_rows)
    return recommendations


def segment_summary(recommendations: list[Recommendation]) -> list[dict[str, object]]:
    totals: dict[tuple[str, str], float] = defaultdict(float)
    for row in recommendations: totals[(row.account_key, row.segment)] += row.final_budget
    return [{"account_key": key, "segment": segment, "budget": round(value, 6)} for (key, segment), value in sorted(totals.items())]
