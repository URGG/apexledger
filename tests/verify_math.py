"""Mathematical accuracy & consistency verification suite for ApexLedger."""

from __future__ import annotations

import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import build_portfolio_projections
from finance_engine import (
    DebtItem,
    IncomeSource,
    calculate_execution_blueprint,
    calculate_rebalance_buys,
    calculate_total_monthly_income,
    simulate_debt_payoff,
)
from market_data import compute_series_metrics
from paystub_parser import extract_paystub_fields
from quant_nn import PurePythonMLP


def test_income_and_debt_math() -> None:
    assert round(calculate_total_monthly_income([IncomeSource("A", 1950, "biweekly")]), 2) == 4225.00
    assert round(calculate_total_monthly_income([IncomeSource("B", 2000, "semimonthly")]), 2) == 4000.00
    assert round(calculate_total_monthly_income([IncomeSource("C", 1000, "weekly")]), 2) == 4333.33

    # Exact 1-debt amortization check: $1,000 at 12% APR (1%/mo), $100 payment -> M1 interest = $10 -> end bal = $910.00
    debts = [DebtItem("Test", 1000.0, 12.0, 100.0, "credit_card", 2000.0)]
    dp = simulate_debt_payoff(debts, extra_monthly_budget=0.0, strategy="avalanche")
    assert dp["months"] == 11, dp
    assert dp["timeline"][0]["remaining_balance"] == 1000.0
    assert dp["timeline"][1]["remaining_balance"] == 910.0, dp["timeline"]
    assert dp["min_only_timeline"][1]["remaining_balance"] == 910.0


def test_execution_and_rebalancer_math() -> None:
    bp = calculate_execution_blueprint(
        monthly_invest=1500.0,
        has_401k_match=True,
        match_monthly_cap=200.0,
        brokerage="fidelity",
        invest_style="three_fund",
        target_portfolio="Classic 20s (90/10)",
        live_prices={"VTI": 348.62, "VXUS": 78.33, "BND": 71.21},
    )
    # 2026: $200 match + $625 Roth IRA ($7500/12) + $675 extra 401k = $1500
    buckets = [a["monthly_dollars"] for a in bp["accounts"]]
    assert buckets == [200.0, 625.0, 675.0], buckets
    assert round(sum(o["dollars"] for o in bp["orders"]), 2) == 1500.00

    # Zero-sell rebalancer: $9,000 in VTI, $0 VXUS, $0 BND, deposit $1,000 -> total $10,000
    # Targets for 90/10: VTI $6,300 (overweight!), VXUS $2,700 (deficit $2,700), BND $1,000 (deficit $1,000)
    # Entire $1,000 deposit goes to VXUS ($729.73) and BND ($270.27), $0 to VTI!
    reb = calculate_rebalance_buys({"VTI": 9000.0, "VXUS": 0.0, "BND": 0.0}, 1000.0, "Classic 20s (90/10)")
    by_sym = {r["symbol"]: r for r in reb["rows"]}
    assert by_sym["VTI"]["buy_dollars"] == 0.0, by_sym
    assert round(sum(r["buy_dollars"] for r in reb["rows"]), 2) == 1000.00
    assert abs(by_sym["VXUS"]["buy_dollars"] - 729.73) < 0.02, by_sym
    assert abs(by_sym["BND"]["buy_dollars"] - 270.27) < 0.02, by_sym


def test_monte_carlo_chart_table_consistency() -> None:
    portfolios = build_portfolio_projections(
        initial=1000.0,
        phase1_monthly=150.0,
        phase2_monthly=1200.0,
        switch_month=12,
        years=40,
        inflation_rate=0.025,
        adjust_contrib_for_inflation=True,
        num_runs=300,
    )
    for p in portfolios:
        last_pt = p["curve"][-1]
        assert last_pt["year"] == 40
        assert last_pt["p10"] == p["p10_real"]
        assert last_pt["value"] == p["p50_real"]
        assert last_pt["p90"] == p["p90_real"]
        assert p["p10_real"] < p["p50_real"] < p["p90_real"]


def test_market_metrics_and_nn_gradients() -> None:
    # Synthetic 53-week series doubling from 100 to 200 over 1 year (52 weeks)
    t0 = 1_700_000_000
    pts = []
    for i in range(53):
        px = 100.0 * (2.0 ** (i / 52.0))
        pts.append({"t": t0 + i * 7 * 86400, "date": f"W{i}", "price": px, "adj": px})
    m = compute_series_metrics(pts, risk_free_rate=0.04)
    # 52*7 = 364 days vs 365.25 -> ~100.4% CAGR, 0 volatility, 0 max drawdown
    assert abs(m["cagr"] - 100.9) < 1.5, m
    assert m["max_drawdown"] == 0.0, m
    assert abs(m["ret_1y"] - 100.0) < 0.01, m

    # Finite-difference MLP gradient check
    mlp = PurePythonMLP(in_dim=4, h1=5, h2=3, seed=11)
    xs = [[0.3, -0.7, 1.0, 0.2], [-0.4, 0.9, -0.5, 0.1]]
    ys = [0.5, -0.3]
    _, gw, gb = mlp.compute_loss_and_grads(xs, ys, l2_reg=1e-2)
    eps = 1e-6
    max_err = 0.0
    for l in range(len(mlp.weights)):
        for o in range(len(mlp.weights[l])):
            b0 = mlp.biases[l][o]
            mlp.biases[l][o] = b0 + eps
            lp, _, _ = mlp.compute_loss_and_grads(xs, ys, l2_reg=1e-2)
            mlp.biases[l][o] = b0 - eps
            lm, _, _ = mlp.compute_loss_and_grads(xs, ys, l2_reg=1e-2)
            mlp.biases[l][o] = b0
            max_err = max(max_err, abs((lp - lm) / (2 * eps) - gb[l][o]))
            for i in range(len(mlp.weights[l][o])):
                w0 = mlp.weights[l][o][i]
                mlp.weights[l][o][i] = w0 + eps
                lp, _, _ = mlp.compute_loss_and_grads(xs, ys, l2_reg=1e-2)
                mlp.weights[l][o][i] = w0 - eps
                lm, _, _ = mlp.compute_loss_and_grads(xs, ys, l2_reg=1e-2)
                mlp.weights[l][o][i] = w0
                max_err = max(max_err, abs((lp - lm) / (2 * eps) - gw[l][o][i]))
    assert max_err < 1e-7, f"NN gradient error too large: {max_err}"


def test_paystub_text_parsing() -> None:
    # 1. Two-column joined row with YTD and OCR comma-space artifact
    s1 = """NORTHSTAR LOGISTICS LLC
Pay Frequency: Semi-Monthly
Gross Earnings   $3,100.00   $62,000.00
Total Taxes      $520.00
Net Pay          $2, 430.50   $48,610.00"""
    r1 = extract_paystub_fields(s1)
    assert r1["net_pay"] == 2430.50, r1
    assert r1["gross_pay"] == 3100.00, r1
    assert r1["frequency"] == "semimonthly", r1

    # 2. Horizontal summary table row
    s2 = """BLUEWAVE HEALTH INC
Period: 11/01/2026 - 11/14/2026
Gross Pay      Deductions     Taxes          Net Pay
$2,500.00      $150.00        $400.00        $1,950.00"""
    r2 = extract_paystub_fields(s2)
    assert r2["net_pay"] == 1950.00, r2
    assert r2["gross_pay"] == 2500.00, r2
    assert r2["frequency"] == "biweekly", r2


if __name__ == "__main__":
    test_income_and_debt_math()
    test_execution_and_rebalancer_math()
    test_monte_carlo_chart_table_consistency()
    test_market_metrics_and_nn_gradients()
    test_paystub_text_parsing()
    print("ALL MATHEMATICAL VERIFICATION TESTS PASSED!")
