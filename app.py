"""Local web UI server for ApexLedger (Rocket Money + Robinhood Style Finance Terminal)."""

from __future__ import annotations

import argparse
import json
import math
import os
import random
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from finance_engine import (
    DebtItem,
    IncomeSource,
    analyze_credit_cards,
    calculate_execution_blueprint,
    calculate_rebalance_buys,
    calculate_total_monthly_income,
    generate_adaptive_guidance,
    simulate_debt_payoff,
)
from market_data import get_market_data
from paystub_parser import load_env, parse_paystub_upload
from quant_nn import run_nn_etf_analysis
from retirement_simulator import PORTFOLIOS, percentile

STATIC_DIR = Path(__file__).resolve().parent / "static"
MAX_UPLOAD_BYTES = 12 * 1024 * 1024  # 12 MB

_NN_CACHE: dict[str, Any] = {"epoch": -1.0, "result": None}


def get_market_and_nn(force_refresh: bool = False) -> dict[str, Any]:
    """Return market data alongside cached walk-forward NN ETF analysis."""
    market = get_market_data(force_refresh=force_refresh)
    epoch = float(market.get("fetched_epoch", 0))
    if _NN_CACHE["result"] is None or force_refresh or _NN_CACHE["epoch"] != epoch:
        _NN_CACHE["result"] = run_nn_etf_analysis(market.get("assets", {}))
        _NN_CACHE["epoch"] = epoch
    return {**market, "nn": _NN_CACHE["result"]}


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

        nominal_finals.sort()
        curve: list[dict[str, float]] = []
        for yr in checkpoints:
            vals = sorted(by_year_real[yr])
            curve.append(
                {
                    "year": yr,
                    "p10": round(percentile(vals, 10), 0),
                    "value": round(percentile(vals, 50), 0),
                    "p90": round(percentile(vals, 90), 0),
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
                "p50_nominal": round(percentile(nominal_finals, 50), 0),
                "curve": curve,
            }
        )

    return results


def build_plan_response(data: dict[str, Any]) -> dict[str, Any]:
    """Compute full cashflow, credit, debt payoff, execution, rebalance, and retirement projections."""
    raw_incomes = data.get("incomes")
    if isinstance(raw_incomes, list):
        incomes = [
            IncomeSource(
                label=str(i.get("label", "Paystub")),
                paystub_net=float(i.get("paystub_net", 0)),
                frequency=i.get("frequency", "biweekly"),
            )
            for i in raw_incomes
        ]
    else:
        incomes = [
            IncomeSource(
                label="Primary",
                paystub_net=float(data.get("paystub_net", 0)),
                frequency=data.get("pay_frequency", "biweekly"),
            )
        ]

    monthly_income = calculate_total_monthly_income(
        incomes=incomes,
        extra_monthly_income=float(data.get("extra_income", 0)),
    )

    expenses_dict = data.get("expenses", {})
    monthly_expenses = sum(max(0.0, float(v)) for v in expenses_dict.values())

    raw_debts = data.get("debts", [])
    debts = [
        DebtItem(
            name=str(d.get("name", "Debt")),
            balance=max(0.0, float(d.get("balance", 0))),
            apr=max(0.0, float(d.get("apr", 0))),
            min_payment=max(0.0, float(d.get("min_payment", 0))),
            category=d.get("category", "other"),
            credit_limit=max(0.0, float(d.get("credit_limit", 0))),
        )
        for d in raw_debts
        if float(d.get("balance", 0)) > 0 or float(d.get("credit_limit", 0)) > 0
    ]

    total_min_payments = sum(d.min_payment for d in debts if d.balance > 0)
    free_cash_flow = monthly_income - monthly_expenses - total_min_payments
    extra_pct = min(100.0, max(0.0, float(data.get("extra_debt_pct", 85.0)))) / 100.0
    extra_for_debt = max(0.0, free_cash_flow) * extra_pct
    unallocated_buffer = max(0.0, free_cash_flow - extra_for_debt)

    strategy = data.get("strategy", "avalanche")
    if strategy not in ("avalanche", "snowball"):
        strategy = "avalanche"

    debt_plan = simulate_debt_payoff(
        debts=debts,
        extra_monthly_budget=extra_for_debt,
        strategy=strategy,
    )
    credit_info = analyze_credit_cards(debts)

    ef_current = max(0.0, float(data.get("emergency_fund_current", 0)))
    ef_target = max(0.0, float(data.get("emergency_fund_target", 1500)))
    ef_gap = max(0.0, ef_target - ef_current)
    ef_months = round(ef_gap / free_cash_flow, 1) if (ef_gap > 0 and free_cash_flow > 0) else 0.0

    post_debt_invest_capacity = max(0.0, monthly_income - monthly_expenses)

    invest_cfg = data.get("investing", {})
    initial_invest = max(0.0, float(invest_cfg.get("initial", 1000)))
    years = min(50, max(5, int(invest_cfg.get("years", 40))))
    inflation = min(0.10, max(0.0, float(invest_cfg.get("inflation", 0.025))))
    monthly_invest = max(0.0, float(invest_cfg.get("monthly_invest", 500)))
    roll_freed_debt = bool(invest_cfg.get("roll_freed_debt", True))
    adjust_contrib_for_inflation = bool(invest_cfg.get("adjust_contrib_for_inflation", True))

    switch_month = min(years * 12, debt_plan["months"]) if debt_plan["months"] > 0 else 0
    freed_debt_cashflow = total_min_payments + extra_for_debt if debt_plan["total_debt"] > 0 else 0.0
    phase1_monthly = monthly_invest
    phase2_monthly = (
        monthly_invest + freed_debt_cashflow
        if (roll_freed_debt and debt_plan["months"] > 0 and debt_plan["months"] < years * 12)
        else monthly_invest
    )

    # Execution blueprint & rebalancer
    exec_cfg = invest_cfg.get("execution", {})
    market_snapshot = get_market_data(force_refresh=False)
    live_prices = {
        sym: info["latest_price"]
        for sym, info in market_snapshot.get("assets", {}).items()
        if info.get("latest_price")
    }
    target_portfolio = exec_cfg.get("target_portfolio", "Classic 20s (90/10)")
    execution_plan = calculate_execution_blueprint(
        monthly_invest=monthly_invest,
        has_401k_match=bool(exec_cfg.get("has_401k_match", True)),
        match_monthly_cap=float(exec_cfg.get("match_monthly_cap", 200)),
        brokerage=str(exec_cfg.get("brokerage", "fidelity")),
        invest_style=str(exec_cfg.get("invest_style", "three_fund")),
        target_portfolio=target_portfolio,
        live_prices=live_prices,
    )
    holdings = exec_cfg.get("holdings", {"VTI": 0, "VXUS": 0, "BND": 0})
    rebalance_deposit = float(exec_cfg.get("rebalance_deposit", monthly_invest))
    rebalance_plan = calculate_rebalance_buys(
        holdings=holdings,
        new_deposit=rebalance_deposit,
        target_portfolio=target_portfolio,
    )

    credit_tier = data.get("credit_tier", "fair")
    if credit_tier not in ("none", "building", "fair", "good", "excellent"):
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
        credit_tier=credit_tier,
        strategy=strategy,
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

    # Total real dollars contributed in today's purchasing power
    if adjust_contrib_for_inflation:
        total_contributed = (
            initial_invest
            + phase1_monthly * switch_month
            + phase2_monthly * max(0, years * 12 - switch_month)
        )
    else:
        total_contributed = initial_invest + sum(
            (phase1_monthly if m <= switch_month else phase2_monthly) / ((1.0 + inflation) ** (m / 12.0))
            for m in range(1, years * 12 + 1)
        )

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
                "rent": round(float(expenses_dict.get("rent", 0)), 2),
                "bills_and_living": round(
                    max(0.0, monthly_expenses - float(expenses_dict.get("rent", 0))), 2
                ),
                "debt_minimums": round(total_min_payments, 2),
                "debt_accelerated": round(extra_for_debt, 2),
                "investing_now": round(min(monthly_invest, max(0.0, unallocated_buffer)), 2),
                "remaining_buffer": round(
                    max(0.0, unallocated_buffer - min(monthly_invest, max(0.0, unallocated_buffer))), 2
                ),
            },
        },
        "credit": credit_info,
        "debt_plan": debt_plan,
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
            "portfolios": portfolios,
        },
    }


def dispatch_api_get(path: str, query: str) -> tuple[HTTPStatus, dict[str, Any]] | None:
    """Resolve JSON API GET routes; returns None when path is not an API route."""
    clean_path = path.rstrip("/") or "/"
    if clean_path == "/api/health":
        return HTTPStatus.OK, {"status": "ok"}
    if clean_path == "/api/config":
        env = load_env()
        return HTTPStatus.OK, {
            "supabaseUrl": env.get("SUPABASE_URL", ""),
            "supabasePublishableKey": env.get("SUPABASE_PUBLISHABLE_KEY", ""),
        }
    if clean_path == "/api/market":
        qs = parse_qs(query)
        force = qs.get("refresh", ["0"])[0] == "1"
        return HTTPStatus.OK, get_market_and_nn(force_refresh=force)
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
        if len(raw_body) <= 0 or len(raw_body) > MAX_UPLOAD_BYTES:
            return HTTPStatus.BAD_REQUEST, {"error": "File must be between 1 byte and 12 MB."}
        return HTTPStatus.OK, parse_paystub_upload(raw_body, filename=filename, mime_type=mime_type)

    if clean_path != "/api/plan":
        return HTTPStatus.NOT_FOUND, {"error": "Not found"}

    try:
        data = json.loads(raw_body.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON"}

    return HTTPStatus.OK, build_plan_response(data)


class ApiHttpMixin(BaseHTTPRequestHandler):
    """Shared CORS, JSON, OPTIONS, GET, and POST API handling for local and Vercel runtimes."""

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def _send_json(self, payload: dict[str, Any], status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _resolve_route(self) -> tuple[str, str]:
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        rewritten = qs.get("__route", [""])[0].strip("/")
        api_path = f"/api/{rewritten}" if rewritten else parsed.path
        return api_path, parsed.query

    def _handle_api_get(self) -> bool:
        api_path, query = self._resolve_route()
        res = dispatch_api_get(api_path, query)
        if res is None:
            return False
        status, payload = res
        self._send_json(payload, status)
        return True

    def do_POST(self) -> None:
        api_path, _ = self._resolve_route()
        length = int(self.headers.get("Content-Length") or "0")
        if api_path.rstrip("/") == "/api/parse-paystub" and (length <= 0 or length > MAX_UPLOAD_BYTES):
            self._send_json({"error": "File must be between 1 byte and 12 MB."}, HTTPStatus.BAD_REQUEST)
            return
        if length > MAX_UPLOAD_BYTES:
            self._send_json({"error": "Payload exceeds 12 MB limit."}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            return
        raw_body = self.rfile.read(length) if length > 0 else b""
        filename = unquote(self.headers.get("X-Filename", "paystub.pdf"))
        mime_type = self.headers.get("Content-Type", "")
        status, payload = dispatch_api_post(api_path, raw_body, filename=filename, mime_type=mime_type)
        self._send_json(payload, status)


class PlannerHandler(ApiHttpMixin, SimpleHTTPRequestHandler):
    """Serve static frontend assets, Supabase config, paystub OCR, live markets, and planning API."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".js": "application/javascript; charset=utf-8",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(STATIC_DIR), **kwargs)

    def do_GET(self) -> None:
        if self._handle_api_get():
            return
        super().do_GET()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run ApexLedger web server.")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), PlannerHandler)
    print(f"ApexLedger Planner running at http://{args.host}:{args.port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
