from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class Account:
    account_key: str
    account_cid: str
    account_name: str
    source_tab: str
    campaign_pattern: str
    monthly_budget: float
    additional_budget: float = 0.0
    days_mode: str = "total"
    distribution_model: str = "automatic"
    main_kpi: str = "conv_value"
    minimum_campaign_budget: float = 1.0
    active: bool = True


@dataclass(frozen=True)
class Metric:
    account_key: str
    account_cid: str
    account_name: str
    report_tab: str
    lookback_window: str
    report_last_run: date | None
    campaign_name: str
    budget: float
    status: str
    status_reason: str
    cost: float
    conversions: float
    conv_value: float
    daily_avg_spend: float | None
    campaign_status: str


@dataclass(frozen=True)
class Override:
    account_key: str
    campaign_name: str
    selected_window: str = "monthly"
    manual_budget_weight: float | None = None
    notes: str = ""
    promo_multiplier: float | None = None
    promo_active: bool = False
    last_reviewed: date | None = None


@dataclass
class Recommendation:
    account_key: str
    account_cid: str
    account_name: str
    campaign_name: str
    account_budget: float
    segment: str
    selected_window: str
    effective_window: str
    current_budget: float
    spend: float
    conversions: float
    conv_value: float
    cpa: float | None
    kpi_value: float
    campaign_status: str = ""
    allocation_eligible: bool = False
    budget_weight: float = 0.0
    manual_budget_weight: float | None = None
    effective_weight: float = 0.0
    final_budget: float = 0.0
    promo_multiplier: float | None = None
    promo_active: bool = False
    daily_budget: float = 0.0
    notes: str = ""
    diagnostics: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, object]:
        result = self.__dict__.copy()
        result["diagnostics"] = "; ".join(self.diagnostics)
        return result
