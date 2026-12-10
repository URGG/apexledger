"""Local web UI server for ApexLedger (Adaptive Finance, Paystub OCR, Supabase Sync & PWA)."""

from __future__ import annotations

import argparse
import json
import math
import os
import random
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote

from finance_engine import (
    DebtItem,
    IncomeSource,
    analyze_credit_cards,
    calculate_total_monthly_income,
    generate_adaptive_guidance,
    simulate_debt_payoff,
)
from paystub_parser import load_env, parse_paystub_upload
from retirement_simulator import PORTFOLIOS, percentile

STATIC_DIR = Path(__file__).resolve().parent / "static"
MAX_UPLOAD_BYTES = 12 * 1024 * 1024  # 12 MB


def simulate_two_phase_path(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    annual_return: float,
    annual_volatility: float,
    inflation_rate: float,
    rng: random.Random,
) -> tuple[float, float]:
    """Simulate a multi-year investment path with an optional post-debt step-up."""
    months = years * 12
    dt = 1.0 / 12.0
    drift = (annual_return - 0.5 * annual_volatility**2) * dt
    vol_step = annual_volatility * math.sqrt(dt)

    balance = initial
    for m in range(1, months + 1):
        contrib = phase1_monthly if m <= switch_month else phase2_monthly
        shock = rng.gauss(0.0, 1.0)
        balance = balance * math.exp(drift + vol_step * shock) + contrib

    inflation_factor = (1.0 + inflation_rate) ** years
    return balance, balance / inflation_factor


def build_portfolio_projections(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    inflation_rate: float,
    num_runs: int = 800,
    seed: int = 42,
) -> list[dict[str, Any]]:
    """Run Monte Carlo projections and sample expected real-dollar growth curve."""
    results: list[dict[str, Any]] = []
    step = 5 if years >= 15 else max(1, years // 5)
    checkpoints = sorted(set(list(range(0, years + 1, step)) + [years]))

    for idx, portfolio in enumerate(PORTFOLIOS):
        rng = random.Random(seed + idx)
        real_outcomes: list[float] = []
        nominal_outcomes: list[float] = []

        for _ in range(num_runs):
            nom, real = simulate_two_phase_path(
                initial=initial,
                phase1_monthly=phase1_monthly,
                phase2_monthly=phase2_monthly,
                switch_month=switch_month,
                years=years,
                annual_return=portfolio.annual_return,
                annual_volatility=portfolio.annual_volatility,
                inflation_rate=inflation_rate,
                rng=rng,
            )
            nominal_outcomes.append(nom)
            real_outcomes.append(real)

        real_outcomes.sort()
        nominal_outcomes.sort()

        real_annual = (1.0 + portfolio.annual_return - 0.5 * portfolio.annual_volatility**2) / (
            1.0 + inflation_rate
        ) - 1.0
        monthly_rate = (1.0 + real_annual) ** (1.0 / 12.0) - 1.0
        curve: list[dict[str, float]] = []
        for yr in checkpoints:
            bal = initial
            for m in range(1, yr * 12 + 1):
                contrib = phase1_monthly if m <= switch_month else phase2_monthly
                bal = bal * (1.0 + monthly_rate) + contrib
            curve.append({"year": yr, "value": round(bal, 0)})

        results.append(
            {
                "name": portfolio.name,
                "allocation": portfolio.allocation,
                "p10_real": round(percentile(real_outcomes, 10), 0),
                "p50_real": round(percentile(real_outcomes, 50), 0),
                "p90_real": round(percentile(real_outcomes, 90), 0),
                "p50_nominal": round(percentile(nominal_outcomes, 50), 0),
                "curve": curve,
            }
        )

    return results


class PlannerHandler(SimpleHTTPRequestHandler):
    """Serve static frontend assets, Supabase public config, paystub OCR, and planning API."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".js": "application/javascript; charset=utf-8",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(STATIC_DIR), **kwargs)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _send_json(self, payload: dict[str, Any], status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/api/config":
            env = load_env()
            self._send_json(
                {
                    "supabaseUrl": env.get("SUPABASE_URL", ""),
                    "supabasePublishableKey": env.get("SUPABASE_PUBLISHABLE_KEY", ""),
                }
            )
            return
        super().do_GET()

    def do_POST(self) -> None:
        if self.path == "/api/parse-paystub":
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_UPLOAD_BYTES:
                self._send_json(
                    {"error": "File must be between 1 byte and 12 MB."},
                    HTTPStatus.BAD_REQUEST,
                )
                return
            file_bytes = self.rfile.read(length)
            filename = unquote(self.headers.get("X-Filename", "paystub.pdf"))
            mime_type = self.headers.get("Content-Type", "")
            result = parse_paystub_upload(file_bytes, filename=filename, mime_type=mime_type)
            self._send_json(result)
            return

        if self.path != "/api/plan":
            self._send_json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON"}, HTTPStatus.BAD_REQUEST)
            return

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

        switch_month = min(years * 12, debt_plan["months"]) if debt_plan["months"] > 0 else 0
        freed_debt_cashflow = total_min_payments + extra_for_debt if debt_plan["total_debt"] > 0 else 0.0
        phase1_monthly = monthly_invest
        phase2_monthly = (
            monthly_invest + freed_debt_cashflow
            if (roll_freed_debt and debt_plan["months"] > 0 and debt_plan["months"] < years * 12)
            else monthly_invest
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
        )

        total_contributed = (
            initial_invest
            + phase1_monthly * switch_month
            + phase2_monthly * max(0, years * 12 - switch_month)
        )

        self._send_json(
            {
                "cashflow": {
                    "monthly_income": round(monthly_income, 2),
                    "monthly_expenses": round(monthly_expenses, 2),
                    "total_min_payments": round(total_min_payments, 2),
                    "free_cash_flow": round(free_cash_flow, 2),
                    "extra_for_debt": round(extra_for_debt, 2),
                    "post_debt_invest_capacity": round(post_debt_invest_capacity, 2),
                    "emergency_gap": round(ef_gap, 2),
                    "emergency_months": ef_months,
                },
                "credit": credit_info,
                "debt_plan": debt_plan,
                "guidance": guidance,
                "investing": {
                    "initial": initial_invest,
                    "phase1_monthly": round(phase1_monthly, 0),
                    "phase2_monthly": round(phase2_monthly, 0),
                    "switch_month": switch_month,
                    "years": years,
                    "total_contributed": round(total_contributed, 0),
                    "portfolios": portfolios,
                },
            }
        )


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
