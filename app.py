"""Local web UI server for ApexLedger (Rocket Money + Robinhood Style Finance Terminal)."""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import sys
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from finance_engine import (
    SPENDING_CATEGORIES,
    DebtItem,
    IncomeSource,
    analyze_credit_cards,
    analyze_spending,
    calculate_execution_blueprint,
    calculate_rebalance_buys,
    calculate_total_monthly_income,
    classify_merchant,
    compute_financial_health,
    compute_wealth_insights,
    evaluate_debt_vs_invest,
    generate_adaptive_guidance,
    simulate_debt_payoff,
)
from market_data import get_cached_market_data, get_live_quotes, get_market_data, sanitize_symbol
from paystub_parser import load_env, parse_paystub_text, parse_paystub_upload
from quant_nn import predict_asset_outlook, run_nn_etf_analysis
from retirement_simulator import PORTFOLIOS, percentile

STATIC_DIR = Path(__file__).resolve().parent / "static"
IS_VERCEL = bool(os.environ.get("VERCEL"))
MAX_UPLOAD_BYTES = 4 * 1024 * 1024 if IS_VERCEL else 12 * 1024 * 1024
MAX_JSON_BYTES = 512 * 1024
MAX_OCR_TEXT_BYTES = 200 * 1024

CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data: blob:; "
    "worker-src 'self' blob:; "
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.jsdelivr.net https://tessdata.projectnaptha.com; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'self'"
)

_NN_LOCK = threading.Lock()
_NN_CACHE: dict[str, Any] = {"epoch": -1.0, "result": None}


def _has_pypdf() -> bool:
    try:
        import pypdf  # noqa: F401

        return True
    except ImportError:
        return False


def _reject_non_finite_constant(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant not allowed: {token}")


def _parse_json_object(raw_body: bytes) -> dict[str, Any]:
    if not raw_body:
        return {}
    data = json.loads(raw_body.decode("utf-8"), parse_constant=_reject_non_finite_constant)
    if not isinstance(data, dict):
        raise ValueError("JSON body must be an object.")
    return data


def _finite_float(val: Any, default: float = 0.0, *, lo: float = 0.0, hi: float = 1e9, field: str = "value") -> float:
    if val is None or val == "":
        return default
    if isinstance(val, bool) or isinstance(val, (list, dict)):
        raise ValueError(f"Invalid numeric value for {field}.")
    try:
        num = float(val)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid numeric value for {field}.") from exc
    if not math.isfinite(num):
        raise ValueError(f"Non-finite numeric value for {field}.")
    return min(hi, max(lo, num))


def _bounded_int(val: Any, default: int, *, lo: int, hi: int, field: str) -> int:
    num = _finite_float(val, float(default), lo=float(lo), hi=float(hi), field=field)
    return min(hi, max(lo, int(round(num))))


def _clean_str(val: Any, default: str = "", *, max_len: int = 80) -> str:
    if val is None:
        return default
    if not isinstance(val, (str, int, float)):
        return default
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", str(val)).strip()
    return cleaned[:max_len] or default


def get_market_and_nn(force_refresh: bool = False) -> dict[str, Any]:
    """Return market data alongside cached walk-forward NN ETF analysis."""
    market = get_market_data(force_refresh=force_refresh)
    epoch = float(market.get("fetched_epoch", 0))
    with _NN_LOCK:
        if _NN_CACHE["result"] is None or force_refresh or _NN_CACHE["epoch"] != epoch:
            _NN_CACHE["result"] = run_nn_etf_analysis(market.get("assets", {}))
            _NN_CACHE["epoch"] = epoch
        nn_result = _NN_CACHE["result"]
    return {**market, "nn": nn_result}


def simulate_two_phase_path_checkpoints(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    annual_return: float,
    annual_volatility: float,
    inflation_rate: float,
    checkpoints: list[int],
    adjust_contrib_for_inflation: bool,
    rng: random.Random,
) -> tuple[dict[int, float], float]:
    """Simulate a full path and record exact inflation-adjusted real balances at each checkpoint year."""
    months = years * 12
    dt = 1.0 / 12.0
    drift = (annual_return - 0.5 * annual_volatility**2) * dt
    vol_step = annual_volatility * math.sqrt(dt)
    checkpoint_months = {yr * 12: yr for yr in checkpoints}

    balance = initial
    real_by_year: dict[int, float] = {}
    if 0 in checkpoints:
        real_by_year[0] = initial

    for m in range(1, months + 1):
        base_contrib = phase1_monthly if m <= switch_month else phase2_monthly
        if adjust_contrib_for_inflation:
            contrib = base_contrib * ((1.0 + inflation_rate) ** (m / 12.0))
        else:
            contrib = base_contrib
        shock = rng.gauss(0.0, 1.0)
        balance = balance * math.exp(drift + vol_step * shock) + contrib

        yr = checkpoint_months.get(m)
        if yr is not None:
            real_by_year[yr] = balance / ((1.0 + inflation_rate) ** yr)

    return real_by_year, balance


def build_portfolio_projections(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    inflation_rate: float,
    adjust_contrib_for_inflation: bool = True,
    num_runs: int = 800,
    seed: int = 42,
) -> list[dict[str, Any]]:
    """Run Monte Carlo projections where chart percentiles match table statistics 1-to-1."""
    results: list[dict[str, Any]] = []
    step = 5 if years >= 15 else max(1, years // 5)
    checkpoints = sorted(set(list(range(0, years + 1, step)) + [years]))

    for idx, portfolio in enumerate(PORTFOLIOS):
        rng = random.Random(seed + idx)
        by_year_real: dict[int, list[float]] = {yr: [] for yr in checkpoints}
        nominal_finals: list[float] = []

        for _ in range(num_runs):
            path_real, final_nom = simulate_two_phase_path_checkpoints(
                initial=initial,
                phase1_monthly=phase1_monthly,
                phase2_monthly=phase2_monthly,
                switch_month=switch_month,
                years=years,
                annual_return=portfolio.annual_return,
                annual_volatility=portfolio.annual_volatility,
                inflation_rate=inflation_rate,
                checkpoints=checkpoints,
                adjust_contrib_for_inflation=adjust_contrib_for_inflation,
                rng=rng,
            )
            nominal_finals.append(final_nom)
            for yr in checkpoints:
                by_year_real[yr].append(path_real[yr])

        curve: list[dict[str, float]] = []
        for yr in checkpoints:
            vals = sorted(by_year_real[yr])
            infl_factor = (1.0 + inflation_rate) ** yr
            p10_real = percentile(vals, 10)
            p50_real = percentile(vals, 50)
            p90_real = percentile(vals, 90)
            curve.append(
                {
                    "year": yr,
                    "p10": round(p10_real, 0),
                    "value": round(p50_real, 0),
                    "p90": round(p90_real, 0),
                    "p10_nominal": round(p10_real * infl_factor, 0),
                    "value_nominal": round(p50_real * infl_factor, 0),
                    "p90_nominal": round(p90_real * infl_factor, 0),
                }
            )

        final_pt = curve[-1]
        results.append(
            {
                "name": portfolio.name,
                "allocation": portfolio.allocation,
                "p10_real": final_pt["p10"],
                "p50_real": final_pt["value"],
                "p90_real": final_pt["p90"],
                "p10_nominal": final_pt["p10_nominal"],
                "p50_nominal": final_pt["value_nominal"],
                "p90_nominal": final_pt["p90_nominal"],
                "curve": curve,
            }
        )

    return results


def build_plan_response(data: dict[str, Any]) -> dict[str, Any]:
    """Compute full cashflow, credit, debt payoff, execution, rebalance, and retirement projections."""
    if not isinstance(data, dict):
        raise ValueError("Request payload must be a JSON object.")

    valid_freqs = {"weekly", "biweekly", "semimonthly", "monthly"}
    raw_incomes = data.get("incomes")
    incomes: list[IncomeSource] = []
    if raw_incomes is not None:
        if not isinstance(raw_incomes, list):
            raise ValueError("incomes must be an array.")
        if len(raw_incomes) > 25:
            raise ValueError("Too many income rows (max 25).")
        for i in raw_incomes:
            if not isinstance(i, dict):
                raise ValueError("Each income item must be an object.")
            freq = i.get("frequency", "biweekly")
            if not isinstance(freq, str) or freq not in valid_freqs:
                freq = "biweekly"
            incomes.append(
                IncomeSource(
                    label=_clean_str(i.get("label"), "Paystub", max_len=60),
                    paystub_net=_finite_float(i.get("paystub_net"), 0.0, lo=0.0, hi=1e7, field="paystub_net"),
                    frequency=freq,  # type: ignore[arg-type]
                )
            )
    else:
        freq = data.get("pay_frequency", "biweekly")
        if not isinstance(freq, str) or freq not in valid_freqs:
            freq = "biweekly"
        incomes = [
            IncomeSource(
                label="Primary",
                paystub_net=_finite_float(data.get("paystub_net"), 0.0, lo=0.0, hi=1e7, field="paystub_net"),
                frequency=freq,  # type: ignore[arg-type]
            )
        ]

    monthly_income = calculate_total_monthly_income(
        incomes=incomes,
        extra_monthly_income=_finite_float(data.get("extra_income"), 0.0, lo=0.0, hi=1e7, field="extra_income"),
    )

    expenses_raw = data.get("expenses")
    if expenses_raw is None:
        expenses_dict: dict[str, Any] = {}
    elif isinstance(expenses_raw, dict):
        expenses_dict = expenses_raw
    else:
        raise ValueError("expenses must be an object.")

    raw_spending_items = data.get("spending_items", [])
    if raw_spending_items is None:
        raw_spending_items = []
    if not isinstance(raw_spending_items, list):
        raise ValueError("spending_items must be an array.")
    if len(raw_spending_items) > 150:
        raise ValueError("Too many spending items (max 150).")

    cleaned_spending_items: list[dict[str, Any]] = []
    for item in raw_spending_items:
        if not isinstance(item, dict):
            raise ValueError("Each spending item must be an object.")
        amt = _finite_float(item.get("amount"), 0.0, lo=0.0, hi=1e7, field="spending.amount")
        merch = _clean_str(item.get("merchant"), "Expense", max_len=60)
        cat_raw = str(item.get("category") or "").strip().lower()
        cat = cat_raw if cat_raw in SPENDING_CATEGORIES else classify_merchant(merch)
        essential_val = item.get("essential")
        cleaned_spending_items.append(
            {
                "merchant": merch,
                "amount": amt,
                "category": cat,
                "essential": bool(essential_val) if isinstance(essential_val, bool) else None,
            }
        )

    use_itemized = bool(data.get("use_itemized_spending")) and len(cleaned_spending_items) > 0
    if use_itemized or (cleaned_spending_items and not expenses_dict):
        rent_expense = sum(
            float(it["amount"]) for it in cleaned_spending_items if it["category"] == "housing"
        )
        monthly_expenses = sum(float(it["amount"]) for it in cleaned_spending_items)
    else:
        rent_expense = _finite_float(expenses_dict.get("rent"), 0.0, lo=0.0, hi=1e7, field="expenses.rent")
        monthly_expenses = sum(
            _finite_float(v, 0.0, lo=0.0, hi=1e7, field=f"expenses.{k}")
            for k, v in expenses_dict.items()
        )

    raw_debts = data.get("debts", [])
    if raw_debts is None:
        raw_debts = []
    if not isinstance(raw_debts, list):
        raise ValueError("debts must be an array.")
    if len(raw_debts) > 50:
        raise ValueError("Too many debts (max 50).")

    valid_cats = {"credit_card", "auto", "student", "personal", "other"}
    debts: list[DebtItem] = []
    for d in raw_debts:
        if not isinstance(d, dict):
            raise ValueError("Each debt item must be an object.")
        bal = _finite_float(d.get("balance"), 0.0, lo=0.0, hi=1e8, field="debt.balance")
        limit = _finite_float(d.get("credit_limit"), 0.0, lo=0.0, hi=1e8, field="debt.credit_limit")
        if bal <= 0 and limit <= 0:
            continue
        cat = d.get("category", "other")
        if not isinstance(cat, str) or cat not in valid_cats:
            cat = "other"
        debts.append(
            DebtItem(
                name=_clean_str(d.get("name"), "Debt", max_len=60),
                balance=bal,
                apr=_finite_float(d.get("apr"), 0.0, lo=0.0, hi=100.0, field="debt.apr"),
                min_payment=_finite_float(d.get("min_payment"), 0.0, lo=0.0, hi=1e7, field="debt.min_payment"),
                category=cat,  # type: ignore[arg-type]
                credit_limit=limit,
            )
        )

    total_min_payments = sum(d.min_payment for d in debts if d.balance > 0.01)
    free_cash_flow = monthly_income - monthly_expenses - total_min_payments
    extra_pct = _finite_float(data.get("extra_debt_pct"), 85.0, lo=0.0, hi=100.0, field="extra_debt_pct") / 100.0
    extra_for_debt = max(0.0, free_cash_flow) * extra_pct
    unallocated_buffer = max(0.0, free_cash_flow - extra_for_debt)

    strategy = data.get("strategy", "avalanche")
    if not isinstance(strategy, str) or strategy not in ("avalanche", "snowball"):
        strategy = "avalanche"

    debt_plan = simulate_debt_payoff(
        debts=debts,
        extra_monthly_budget=extra_for_debt,
        strategy=strategy,  # type: ignore[arg-type]
    )
    credit_info = analyze_credit_cards(debts)

    ef_current = _finite_float(data.get("emergency_fund_current"), 0.0, lo=0.0, hi=1e8, field="emergency_fund_current")
    ef_target = _finite_float(data.get("emergency_fund_target"), 1500.0, lo=0.0, hi=1e8, field="emergency_fund_target")
    ef_gap = max(0.0, ef_target - ef_current)
    ef_months = round(ef_gap / free_cash_flow, 1) if (ef_gap > 0 and free_cash_flow > 0) else 0.0

    post_debt_invest_capacity = max(0.0, monthly_income - monthly_expenses)

    invest_raw = data.get("investing")
    if invest_raw is None:
        invest_cfg: dict[str, Any] = {}
    elif isinstance(invest_raw, dict):
        invest_cfg = invest_raw
    else:
        raise ValueError("investing must be an object.")

    initial_invest = _finite_float(invest_cfg.get("initial"), 1000.0, lo=0.0, hi=1e8, field="investing.initial")
    years = _bounded_int(invest_cfg.get("years"), 40, lo=5, hi=50, field="investing.years")
    inflation = _finite_float(invest_cfg.get("inflation"), 0.025, lo=0.0, hi=0.10, field="investing.inflation")
    monthly_invest = _finite_float(invest_cfg.get("monthly_invest"), 500.0, lo=0.0, hi=1e7, field="investing.monthly_invest")
    roll_freed_debt = bool(invest_cfg.get("roll_freed_debt", True))
    adjust_contrib_for_inflation = bool(invest_cfg.get("adjust_contrib_for_inflation", True))

    switch_month = min(years * 12, debt_plan["months"]) if debt_plan["months"] > 0 else 0
    freed_debt_cashflow = total_min_payments + extra_for_debt if debt_plan["total_debt"] > 0 else 0.0
    phase1_monthly = monthly_invest
    if roll_freed_debt and debt_plan["months"] > 0 and debt_plan["months"] < years * 12:
        rolled_total = monthly_invest + freed_debt_cashflow
        phase2_monthly = max(phase1_monthly, min(post_debt_invest_capacity, rolled_total))
    else:
        phase2_monthly = monthly_invest

    # Execution blueprint & rebalancer read strictly from non-blocking market cache
    exec_raw = invest_cfg.get("execution")
    exec_cfg = exec_raw if isinstance(exec_raw, dict) else {}
    market_snapshot = get_cached_market_data()
    live_prices = {
        sym: info["latest_price"]
        for sym, info in market_snapshot.get("assets", {}).items()
        if isinstance(info, dict) and info.get("latest_price")
    }
    target_portfolio = _clean_str(exec_cfg.get("target_portfolio"), "Classic 20s (90/10)", max_len=40)
    execution_plan = calculate_execution_blueprint(
        monthly_invest=monthly_invest,
        has_401k_match=bool(exec_cfg.get("has_401k_match", True)),
        match_monthly_cap=_finite_float(exec_cfg.get("match_monthly_cap"), 200.0, lo=0.0, hi=1e6, field="match_monthly_cap"),
        brokerage=_clean_str(exec_cfg.get("brokerage"), "fidelity", max_len=20),
        invest_style=_clean_str(exec_cfg.get("invest_style"), "three_fund", max_len=20),
        target_portfolio=target_portfolio,
        live_prices=live_prices,
    )
    holdings_raw = exec_cfg.get("holdings")
    holdings = holdings_raw if isinstance(holdings_raw, dict) else {"VTI": 0, "VXUS": 0, "BND": 0}
    sanitized_holdings = {
        sym: _finite_float(holdings.get(sym), 0.0, lo=0.0, hi=1e9, field=f"holdings.{sym}")
        for sym in ("VTI", "VXUS", "BND")
    }
    rebalance_deposit = _finite_float(exec_cfg.get("rebalance_deposit"), monthly_invest, lo=0.0, hi=1e7, field="rebalance_deposit")
    rebalance_plan = calculate_rebalance_buys(
        holdings=sanitized_holdings,
        new_deposit=rebalance_deposit,
        target_portfolio=target_portfolio,
    )

    credit_tier = data.get("credit_tier", "fair")
    if not isinstance(credit_tier, str) or credit_tier not in ("none", "building", "fair", "good", "excellent"):
        credit_tier = "fair"

    guidance = generate_adaptive_guidance(
        monthly_income=monthly_income,
        monthly_expenses=monthly_expenses,
        free_cash_flow=free_cash_flow,
        emergency_current=ef_current,
        emergency_target=ef_target,
        debts=debts,
        debt_plan=debt_plan,
        credit_info=credit_info,
        credit_tier=credit_tier,  # type: ignore[arg-type]
        strategy=strategy,  # type: ignore[arg-type]
        years_to_retire=years,
    )

    portfolios = build_portfolio_projections(
        initial=initial_invest,
        phase1_monthly=phase1_monthly,
        phase2_monthly=phase2_monthly,
        switch_month=switch_month,
        years=years,
        inflation_rate=inflation,
        adjust_contrib_for_inflation=adjust_contrib_for_inflation,
    )

    # Track contributions cleanly across every month so totals and milestones match
    def _contrib_at_month(m: int) -> float:
        return phase1_monthly if m <= switch_month else phase2_monthly

    cum_real_by_year: dict[int, float] = {0: initial_invest}
    cum_nom_by_year: dict[int, float] = {0: initial_invest}
    run_real = initial_invest
    run_nom = initial_invest
    for m in range(1, years * 12 + 1):
        base_c = _contrib_at_month(m)
        inf_m = (1.0 + inflation) ** (m / 12.0)
        if adjust_contrib_for_inflation:
            run_real += base_c
            run_nom += base_c * inf_m
        else:
            run_real += base_c / inf_m
            run_nom += base_c
        if m % 12 == 0:
            yr_num = m // 12
            cum_real_by_year[yr_num] = run_real
            cum_nom_by_year[yr_num] = run_nom

    total_contributed = run_real
    total_contributed_nominal = run_nom
    investing_now = round(min(monthly_invest, max(0.0, unallocated_buffer)), 2)

    debt_vs_invest = evaluate_debt_vs_invest(debts)
    spending_audit = analyze_spending(
        monthly_income=monthly_income,
        expenses_dict={
            k: _finite_float(v, 0.0, lo=0.0, hi=1e7, field=f"expenses.{k}")
            for k, v in expenses_dict.items()
        },
        spending_items=cleaned_spending_items,
        total_min_payments=total_min_payments,
        free_cash_flow=free_cash_flow,
    )
    health = compute_financial_health(
        monthly_income=monthly_income,
        monthly_expenses=monthly_expenses,
        total_min_payments=total_min_payments,
        free_cash_flow=free_cash_flow,
        extra_for_debt=extra_for_debt,
        investing_now=investing_now,
        emergency_current=ef_current,
        emergency_target=ef_target,
        debt_plan=debt_plan,
        credit_info=credit_info,
        credit_tier=credit_tier,  # type: ignore[arg-type]
        wants_expenses=float(spending_audit.get("wants_total", 0.0)) if use_itemized else 0.0,
    )

    alt_strategy = "snowball" if strategy == "avalanche" else "avalanche"
    debt_whatif: dict[str, Any] = {"has_debt": debt_plan["total_debt"] > 0}
    if debt_plan["total_debt"] > 0:
        alt_sim = simulate_debt_payoff(debts=debts, extra_monthly_budget=extra_for_debt, strategy=alt_strategy)  # type: ignore[arg-type]
        p100_sim = simulate_debt_payoff(debts=debts, extra_monthly_budget=extra_for_debt + 100.0, strategy=strategy)  # type: ignore[arg-type]
        p250_sim = simulate_debt_payoff(debts=debts, extra_monthly_budget=extra_for_debt + 250.0, strategy=strategy)  # type: ignore[arg-type]
        debt_whatif.update(
            {
                "alt_strategy": alt_strategy,
                "alt_months": alt_sim["months"],
                "alt_interest": alt_sim["total_interest"],
                "plus_100": {
                    "months": p100_sim["months"],
                    "months_saved": max(0, debt_plan["months"] - p100_sim["months"]),
                    "interest_saved": round(max(0.0, debt_plan["total_interest"] - p100_sim["total_interest"]), 0),
                },
                "plus_250": {
                    "months": p250_sim["months"],
                    "months_saved": max(0, debt_plan["months"] - p250_sim["months"]),
                    "interest_saved": round(max(0.0, debt_plan["total_interest"] - p250_sim["total_interest"]), 0),
                },
            }
        )

    sel_profile = next((p for p in PORTFOLIOS if p.name == target_portfolio), PORTFOLIOS[1])
    sel_proj = next((p for p in portfolios if p["name"] == sel_profile.name), portfolios[1])
    wealth_insights = compute_wealth_insights(
        initial=initial_invest,
        phase1_monthly=phase1_monthly,
        phase2_monthly=phase2_monthly,
        switch_month=switch_month,
        years=years,
        annual_return=sel_profile.annual_return,
        annual_volatility=sel_profile.annual_volatility,
        inflation_rate=inflation,
        adjust_contrib_for_inflation=adjust_contrib_for_inflation,
    )
    milestones = [
        {
            "year": int(pt["year"]),
            "contributed_real": round(cum_real_by_year.get(int(pt["year"]), total_contributed), 0),
            "contributed_nominal": round(cum_nom_by_year.get(int(pt["year"]), total_contributed_nominal), 0),
            "balance_real": pt["value"],
            "balance_nominal": pt["value_nominal"],
        }
        for pt in sel_proj["curve"]
        if pt["year"] > 0 and (pt["year"] in (5, 10, 20, 30) or pt["year"] == years)
    ]

    return {
        "cashflow": {
            "monthly_income": round(monthly_income, 2),
            "monthly_expenses": round(monthly_expenses, 2),
            "total_min_payments": round(total_min_payments, 2),
            "free_cash_flow": round(free_cash_flow, 2),
            "extra_for_debt": round(extra_for_debt, 2),
            "unallocated_buffer": round(unallocated_buffer, 2),
            "post_debt_invest_capacity": round(post_debt_invest_capacity, 2),
            "emergency_gap": round(ef_gap, 2),
            "emergency_months": ef_months,
            "breakdown": {
                "rent": round(rent_expense, 2),
                "bills_and_living": round(max(0.0, monthly_expenses - rent_expense), 2),
                "debt_minimums": round(total_min_payments, 2),
                "debt_accelerated": round(extra_for_debt, 2),
                "investing_now": investing_now,
                "remaining_buffer": round(max(0.0, unallocated_buffer - investing_now), 2),
            },
        },
        "health": health,
        "spending_audit": spending_audit,
        "credit": credit_info,
        "debt_plan": debt_plan,
        "debt_whatif": debt_whatif,
        "debt_vs_invest": debt_vs_invest,
        "guidance": guidance,
        "execution": execution_plan,
        "rebalance": rebalance_plan,
        "investing": {
            "initial": initial_invest,
            "phase1_monthly": round(phase1_monthly, 0),
            "phase2_monthly": round(phase2_monthly, 0),
            "switch_month": switch_month,
            "years": years,
            "adjust_contrib_for_inflation": adjust_contrib_for_inflation,
            "total_contributed": round(total_contributed, 0),
            "total_contributed_nominal": round(total_contributed_nominal, 0),
            "inflation_rate": inflation,
            "safe_monthly_real": round(sel_proj["p50_real"] * 0.04 / 12.0, 0),
            "safe_monthly_nominal": round(sel_proj["p50_nominal"] * 0.04 / 12.0, 0),
            "milestones": milestones,
            "fee_comparison": wealth_insights["fee_comparison"],
            "cost_of_waiting": wealth_insights["cost_of_waiting"],
            "portfolios": portfolios,
        },
    }


def _ocr_capabilities(env: dict[str, str]) -> dict[str, Any]:
    return {
        "macosVision": sys.platform == "darwin",
        "gemini": bool(env.get("GEMINI_API_KEY", "").strip()),
        "pypdf": _has_pypdf(),
        "clientOcrFallback": True,
        "maxUploadBytes": MAX_UPLOAD_BYTES,
    }


def dispatch_api_get(path: str, query: str) -> tuple[HTTPStatus, dict[str, Any]] | None:
    """Resolve JSON API GET routes; returns None when path is not an API route."""
    clean_path = path.rstrip("/") or "/"
    if clean_path == "/api/health":
        env = load_env()
        cached_market = get_cached_market_data()
        caps = _ocr_capabilities(env)
        return HTTPStatus.OK, {
            "status": "ok",
            "supabase_configured": bool(env.get("SUPABASE_URL") and env.get("SUPABASE_PUBLISHABLE_KEY")),
            "pypdf_available": caps["pypdf"],
            "ocr_macos_vision": caps["macosVision"],
            "ocr_gemini_configured": caps["gemini"],
            "max_upload_bytes": caps["maxUploadBytes"],
            "market_cache_status": cached_market.get("status", "cold"),
        }
    if clean_path == "/api/config":
        env = load_env()
        return HTTPStatus.OK, {
            "supabaseUrl": env.get("SUPABASE_URL", ""),
            "supabasePublishableKey": env.get("SUPABASE_PUBLISHABLE_KEY", ""),
            "ocrCapabilities": _ocr_capabilities(env),
        }
    if clean_path == "/api/market":
        qs = parse_qs(query)
        force = qs.get("refresh", ["0"])[0] == "1"
        return HTTPStatus.OK, get_market_and_nn(force_refresh=force)
    if clean_path == "/api/quotes":
        qs = parse_qs(query)
        force = qs.get("refresh", ["0"])[0] == "1"
        raw_syms = qs.get("symbols", [""])[0]
        try:
            symbols = [sanitize_symbol(s) for s in raw_syms.split(",") if s.strip()] if raw_syms else None
        except ValueError as exc:
            return HTTPStatus.BAD_REQUEST, {"error": str(exc)}
        return HTTPStatus.OK, get_live_quotes(symbols=symbols, force_refresh=force)
    if clean_path.startswith("/api/"):
        if clean_path in ("/api/plan", "/api/parse-paystub", "/api/parse-paystub-text", "/api/predict"):
            return HTTPStatus.METHOD_NOT_ALLOWED, {"error": "Method not allowed; use POST."}
        return HTTPStatus.NOT_FOUND, {"error": "API endpoint not found."}
    return None


def dispatch_api_post(
    path: str,
    raw_body: bytes,
    filename: str = "paystub.pdf",
    mime_type: str = "",
) -> tuple[HTTPStatus, dict[str, Any]]:
    """Resolve JSON API POST routes for both local HTTPServer and serverless functions."""
    clean_path = path.rstrip("/") or "/"
    if clean_path == "/api/parse-paystub":
        if len(raw_body) <= 0:
            return HTTPStatus.BAD_REQUEST, {"error": "Empty upload body."}
        if len(raw_body) > MAX_UPLOAD_BYTES:
            limit_mb = round(MAX_UPLOAD_BYTES / (1024 * 1024), 1)
            return HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {
                "error": f"File exceeds the {limit_mb:g} MB upload limit."
            }
        return HTTPStatus.OK, parse_paystub_upload(raw_body, filename=filename, mime_type=mime_type)

    if clean_path == "/api/parse-paystub-text":
        if len(raw_body) <= 0 or len(raw_body) > MAX_OCR_TEXT_BYTES:
            return HTTPStatus.BAD_REQUEST, {"error": "OCR text payload must be between 1 byte and 200 KB."}
        try:
            data = _parse_json_object(raw_body)
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
            return HTTPStatus.BAD_REQUEST, {"error": f"Invalid request: {exc}"}
        ocr_text = data.get("text")
        if not isinstance(ocr_text, str) or not ocr_text.strip():
            return HTTPStatus.BAD_REQUEST, {"error": "Missing extracted text."}
        engine = _clean_str(data.get("engine"), "client_ocr", max_len=32)
        return HTTPStatus.OK, parse_paystub_text(ocr_text[:MAX_OCR_TEXT_BYTES], engine=engine)

    if clean_path == "/api/predict":
        if len(raw_body) > MAX_JSON_BYTES:
            return HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "JSON payload exceeds 512 KB limit."}
        try:
            data = _parse_json_object(raw_body)
            symbol = sanitize_symbol(str(data.get("symbol") or "VTI"))
            horizon_weeks = _bounded_int(data.get("horizon_weeks"), 13, lo=4, hi=52, field="horizon_weeks")
            amount = _finite_float(data.get("amount"), 10000.0, lo=100.0, hi=10_000_000.0, field="amount")
            return HTTPStatus.OK, predict_asset_outlook(symbol, horizon_weeks=horizon_weeks, amount=amount)
        except ValueError as exc:
            return HTTPStatus.BAD_REQUEST, {"error": str(exc)}
        except Exception as exc:
            return HTTPStatus.BAD_GATEWAY, {"error": f"Unable to fetch market data for prediction ({type(exc).__name__})."}

    if clean_path != "/api/plan":
        if clean_path in ("/api/health", "/api/config", "/api/market", "/api/quotes"):
            return HTTPStatus.METHOD_NOT_ALLOWED, {"error": "Method not allowed; use GET."}
        return HTTPStatus.NOT_FOUND, {"error": "Not found"}

    if len(raw_body) > MAX_JSON_BYTES:
        return HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "JSON payload exceeds 512 KB limit."}

    try:
        data = _parse_json_object(raw_body)
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
        return HTTPStatus.BAD_REQUEST, {"error": f"Invalid JSON: {exc}"}

    try:
        return HTTPStatus.OK, build_plan_response(data)
    except ValueError as exc:
        return HTTPStatus.BAD_REQUEST, {"error": str(exc)}


class ApiHttpMixin(BaseHTTPRequestHandler):
    """Shared security headers, strict JSON, OPTIONS, GET, HEAD, and POST API handling."""

    _is_api_response = True
    _is_sw_response = False

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _allowed_origin(self) -> str | None:
        origin = self.headers.get("Origin")
        if not origin:
            return None
        extra = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
        vercel_url = os.environ.get("VERCEL_URL", "").strip()
        allowed_exact = {
            "https://apexledger-bay.vercel.app",
            "https://apexledger-georges-projects-f1cb70a9.vercel.app",
            "https://apexledger-api.onrender.com",
            *extra,
        }
        if vercel_url:
            allowed_exact.add(f"https://{vercel_url}")
        if origin in allowed_exact or re.fullmatch(r"https?://(127\.0\.0\.1|localhost)(:\d{1,5})?", origin):
            return origin
        return None

    def end_headers(self) -> None:
        if self._is_sw_response:
            self.send_header("Cache-Control", "no-cache")
        elif self._is_api_response:
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", "public, max-age=300")

        self.send_header("Content-Security-Policy", CSP_POLICY)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")

        allowed_origin = self._allowed_origin()
        if allowed_origin:
            self.send_header("Access-Control-Allow-Origin", allowed_origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename")

        super().end_headers()

    def do_OPTIONS(self) -> None:
        self._is_api_response = True
        self._is_sw_response = False
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def _send_json(self, payload: dict[str, Any], status: HTTPStatus = HTTPStatus.OK, *, head_only: bool = False) -> None:
        self._is_api_response = True
        self._is_sw_response = False
        body = json.dumps(payload, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _resolve_route(self) -> tuple[str, str]:
        parsed = urlparse(self.path)
        if parsed.path.rstrip("/") in ("/api/index", "/api/index.py"):
            qs = parse_qs(parsed.query)
            rewritten = qs.get("__route", [""])[0].strip("/")
            if rewritten and re.fullmatch(r"[a-z0-9_-]+", rewritten):
                return f"/api/{rewritten}", parsed.query
            if rewritten:
                return "/api/__invalid__", parsed.query
        return parsed.path, parsed.query

    def _handle_api_get(self, *, head_only: bool = False) -> bool:
        try:
            api_path, query = self._resolve_route()
            res = dispatch_api_get(api_path, query)
            if res is None:
                return False
            status, payload = res
            self._send_json(payload, status, head_only=head_only)
            return True
        except Exception as exc:
            print(f"[ApexLedger API GET error] {type(exc).__name__}: {exc}", file=sys.stderr)
            self._send_json({"error": "Internal server error"}, HTTPStatus.INTERNAL_SERVER_ERROR, head_only=head_only)
            return True

    def do_POST(self) -> None:
        try:
            api_path, _ = self._resolve_route()
            raw_len = self.headers.get("Content-Length")
            try:
                length = int(raw_len) if raw_len is not None else 0
            except ValueError:
                self._send_json({"error": "Invalid Content-Length header."}, HTTPStatus.BAD_REQUEST)
                return

            if length < 0:
                self._send_json({"error": "Invalid Content-Length header."}, HTTPStatus.BAD_REQUEST)
                return

            clean_path = api_path.rstrip("/")
            if clean_path == "/api/parse-paystub":
                if length == 0:
                    self._send_json({"error": "Empty upload body."}, HTTPStatus.BAD_REQUEST)
                    return
                if length > MAX_UPLOAD_BYTES:
                    limit_mb = round(MAX_UPLOAD_BYTES / (1024 * 1024), 1)
                    self._send_json({"error": f"File exceeds the {limit_mb:g} MB upload limit."}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
                    return
            elif length > MAX_JSON_BYTES:
                self._send_json({"error": "Payload exceeds 512 KB JSON limit."}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
                return

            raw_body = self.rfile.read(length) if length > 0 else b""
            filename = unquote(self.headers.get("X-Filename", "paystub.pdf"))
            mime_type = self.headers.get("Content-Type", "")
            status, payload = dispatch_api_post(api_path, raw_body, filename=filename, mime_type=mime_type)
            self._send_json(payload, status)
        except Exception as exc:
            print(f"[ApexLedger API POST error] {type(exc).__name__}: {exc}", file=sys.stderr)
            self._send_json({"error": "Internal server error"}, HTTPStatus.INTERNAL_SERVER_ERROR)


class PlannerHandler(ApiHttpMixin, SimpleHTTPRequestHandler):
    """Serve static frontend assets, Supabase config, paystub OCR, live markets, and planning API."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".js": "application/javascript; charset=utf-8",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(STATIC_DIR), **kwargs)

    def list_directory(self, path: str | os.PathLike[str]) -> None:  # noqa: ARG002
        self._is_api_response = False
        self._is_sw_response = False
        self.send_error(HTTPStatus.FORBIDDEN, "Directory listing disabled")
        return None

    def translate_path(self, path: str) -> str:
        translated = Path(super().translate_path(path))
        root_resolved = STATIC_DIR.resolve()
        try:
            resolved = translated.resolve()
            if resolved != root_resolved and not resolved.is_relative_to(root_resolved):
                return str(root_resolved / "__forbidden__")
        except OSError:
            return str(root_resolved / "__forbidden__")
        return str(translated)

    def do_HEAD(self) -> None:
        if self._handle_api_get(head_only=True):
            return
        parsed = urlparse(self.path)
        self._is_api_response = False
        self._is_sw_response = parsed.path == "/sw.js"
        super().do_HEAD()

    def do_GET(self) -> None:
        if self._handle_api_get(head_only=False):
            return
        parsed = urlparse(self.path)
        self._is_api_response = False
        self._is_sw_response = parsed.path == "/sw.js"
        super().do_GET()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run ApexLedger web server.")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), PlannerHandler)

    def _warm_market_cache() -> None:
        try:
            get_market_and_nn(force_refresh=False)
        except Exception as exc:
            print(f"[ApexLedger warmup warning] {type(exc).__name__}: {exc}", file=sys.stderr)

    threading.Thread(target=_warm_market_cache, daemon=True).start()
    print(f"ApexLedger Planner running at http://{args.host}:{args.port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
