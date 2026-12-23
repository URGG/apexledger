"""Mathematical accuracy & consistency verification suite for ApexLedger."""

from __future__ import annotations

import io
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api.index import handler as vercel_handler
from app import (
    PlannerHandler,
    build_plan_response,
    build_portfolio_projections,
    dispatch_api_get,
    dispatch_api_post,
)
from finance_engine import (
    DebtItem,
    IncomeSource,
    analyze_spending,
    calculate_execution_blueprint,
    calculate_rebalance_buys,
    calculate_total_monthly_income,
    classify_merchant,
    generate_adaptive_guidance,
    simulate_debt_payoff,
)
from market_data import compute_series_metrics, sanitize_symbol
from paystub_parser import extract_paystub_fields, parse_paystub_upload
from quant_nn import PurePythonMLP, extract_feature_vector, predict_asset_outlook, run_nn_etf_analysis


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
    assert m["cagr"] == 100.0, m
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
    # 3. YTD before Current + 1st-15th semimonthly detection
    s3 = """PACIFIC COAST TECH CORP
Period: 11/01/2026 - 11/15/2026
Gross Pay     $62,000.00     $3,100.00
YTD Net Pay   $48,610.00
Net Pay       $48,610.00     $2,430.50"""
    r3 = extract_paystub_fields(s3)
    assert r3["net_pay"] == 2430.50, r3
    assert r3["gross_pay"] == 3100.00, r3
    assert r3["frequency"] == "semimonthly", r3

    s4 = "Period: 11/16/2026 to 11/30/2026\nNet Pay $2,100.00"
    r4 = extract_paystub_fields(s4)
    assert r4["frequency"] == "semimonthly", r4

    # 4. Spoofed PDF extension / HTML payload rejected cleanly via magic bytes
    bad_upload = parse_paystub_upload(b"<html><script>alert(1)</script></html>", "fake.pdf", "application/pdf")
    assert bad_upload["engine"] == "rejected", bad_upload


def test_debt_edge_cases_and_guidance() -> None:
    # Minimums-only baseline must NOT roll freed minimums under strategy toggle
    debts = [
        DebtItem("Card A", 800.0, 22.0, 100.0, "credit_card", 2000.0),
        DebtItem("Loan B", 2500.0, 5.0, 100.0, "auto", 0.0),
    ]
    av = simulate_debt_payoff(debts, extra_monthly_budget=0.0, strategy="avalanche")
    sb = simulate_debt_payoff(debts, extra_monthly_budget=0.0, strategy="snowball")
    assert av["min_only_months"] == sb["min_only_months"], (av, sb)
    assert av["min_only_interest"] == sb["min_only_interest"], (av, sb)
    assert av["months"] < av["min_only_months"], (av, sb)

    # Zero-percent APR with $0 minimum payment must NOT trigger underfunded false positive
    zero_apr = [DebtItem("Family Loan", 500.0, 0.0, 0.0, "other", 0.0)]
    z_plan = simulate_debt_payoff(zero_apr, extra_monthly_budget=100.0, strategy="avalanche")
    assert z_plan["underfunded_debts"] == [], z_plan

    # Negative amortization ($2,000 at 24% APR = $40/mo interest, $10/mo minimum)
    neg_amort = [DebtItem("Predatory Card", 2000.0, 24.0, 10.0, "credit_card", 2500.0)]
    n_plan = simulate_debt_payoff(neg_amort, extra_monthly_budget=0.0, strategy="avalanche")
    assert n_plan["underfunded_debts"] == ["Predatory Card"], n_plan
    assert n_plan["min_only_capped"] is True, n_plan
    assert n_plan["payoff_order"] and n_plan["payoff_order"][0]["payoff_month"] is None, n_plan

    # Zero-income guidance never recommends investing monthly surplus
    g_zero = generate_adaptive_guidance(0.0, 1200.0, -1200.0, 0.0, 1500.0, [], z_plan, {}, "none", "avalanche", 40)
    assert all("split your monthly surplus" not in s["detail"].lower() for s in g_zero["action_steps"]), g_zero


def test_execution_and_rebalancer_edge_cases() -> None:
    # Fractional penny bucket rounding must not leak $0.00 Taxable card or drop pennies
    bp = calculate_execution_blueprint(
        monthly_invest=2666.67,
        has_401k_match=True,
        match_monthly_cap=200.0,
        brokerage="vanguard",
        invest_style="three_fund",
        target_portfolio="All-Stock Growth",
    )
    assert all(a["monthly_dollars"] >= 0.01 or a["bucket"].startswith(("Employer", "Roth")) for a in bp["accounts"]), bp
    assert round(sum(a["monthly_dollars"] for a in bp["accounts"]), 2) == 2666.67, bp["accounts"]

    # Rebalancer on All-Stock Growth (0% BND) must NEVER dump penny into BND or exceed deposit
    reb = calculate_rebalance_buys({"VTI": 0.0, "VXUS": 0.0, "BND": 0.0}, 3.01, "All-Stock Growth")
    by_sym = {r["symbol"]: r for r in reb["rows"]}
    assert by_sym["BND"]["buy_dollars"] == 0.0, reb
    assert round(sum(r["buy_dollars"] for r in reb["rows"]), 2) == 3.01, reb

    reb2 = calculate_rebalance_buys({"VTI": 0.0, "VXUS": 0.0, "BND": 500.0}, 10.01, "Classic 20s (90/10)")
    assert round(sum(r["buy_dollars"] for r in reb2["rows"]), 2) == 10.01, reb2


def test_phase2_anti_double_counting_and_nn_guards() -> None:
    # 100% extra_debt_pct + $500 monthly_invest should cap Phase 2 at post_debt_invest_capacity
    plan = build_plan_response(
        {
            "incomes": [{"label": "Main", "paystub_net": 1950, "frequency": "biweekly"}],
            "expenses": {"rent": 1350, "utilities": 180, "groceries": 400, "transport": 280, "other": 150},
            "debts": [{"name": "Visa", "balance": 3200, "apr": 22.9, "min_payment": 95, "category": "credit_card"}],
            "extra_debt_pct": 100,
            "investing": {"initial": 1000, "monthly_invest": 500, "years": 40, "roll_freed_debt": True},
        }
    )
    assert plan["investing"]["phase2_monthly"] <= plan["cashflow"]["post_debt_invest_capacity"] + 1.0, plan
    assert plan["investing"]["total_contributed_nominal"] >= plan["investing"]["total_contributed"], plan
    for pf in plan["investing"]["portfolios"]:
        assert pf["p10_nominal"] <= pf["p50_nominal"] <= pf["p90_nominal"], pf
        assert pf["curve"][-1]["value_nominal"] == pf["p50_nominal"], pf
        assert pf["curve"][-1]["p90_nominal"] == pf["p90_nominal"], pf

    # Lagged zero/NaN feature vector returns None safely
    bad_prices = [100.0] * 50 + [0.0, 100.0, 100.0]
    assert extract_feature_vector(bad_prices, 52) is None
    nan_prices = [100.0] * 51 + [float("nan"), 100.0]
    assert extract_feature_vector(nan_prices, 52) is None

    # Synthetic 160-week market check for strict target_date purge & sigmoid overflow safety
    t0 = 1_650_000_000
    synth_assets = {}
    for idx_sym, sym in enumerate(["VTI", "VXUS", "BND"]):
        pts = [
            {
                "t": t0 + w * 7 * 86400,
                "date": f"202{(w // 52) + 3}-{(w % 12) + 1:02d}-{(w % 27) + 1:02d}",
                "price": 100.0 + w * (0.2 + 0.05 * idx_sym),
                "adj": 100.0 + w * (0.2 + 0.05 * idx_sym),
            }
            for w in range(160)
        ]
        # ISO date order cleanly
        from datetime import datetime, timezone, timedelta

        base_dt = datetime(2022, 1, 3, tzinfo=timezone.utc)
        for w, pt in enumerate(pts):
            dt = base_dt + timedelta(weeks=w)
            pt["t"] = int(dt.timestamp())
            pt["date"] = dt.strftime("%Y-%m-%d")
        synth_assets[sym] = {
            "symbol": sym,
            "name": sym,
            "role": "ETF",
            "expense": "0.05%",
            "latest_price": pts[-1]["price"],
            "points": pts,
            "metrics": compute_series_metrics(pts),
        }
    nn_res = run_nn_etf_analysis(synth_assets)
    assert nn_res["available"] is True and len(nn_res["rankings"]) == 3, nn_res
    assert nn_res["validation"]["train_end_date"] < nn_res["validation"]["test_start_date"], nn_res["validation"]


def test_api_security_validation_and_headers() -> None:
    # Bad JSON constants / root arrays / wrong container types rejected with 400; nulls handled safely without 500
    for bad_body in (b'{"paystub_net": NaN}', b"[]", b'{"expenses": "bad"}', b'{"investing": 123}', b'{"incomes": "bad"}'):
        st, _ = dispatch_api_post("/api/plan", bad_body)
        assert st == 400, (bad_body, st)
    st_null, _ = dispatch_api_post("/api/plan", b'{"expenses": null, "investing": null, "incomes": [{"frequency": ["bad"]}]}')
    assert st_null == 200, st_null

    # Wrong method returns 405 JSON; oversized paystub returns 413
    st_m, _ = dispatch_api_get("/api/plan", "")
    assert st_m == 405
    st_big, _ = dispatch_api_post("/api/parse-paystub", b"x" * (13 * 1024 * 1024))
    assert st_big == 413

    # /api/parse-paystub-text parses client OCR text cleanly
    st_txt, parsed_txt = dispatch_api_post(
        "/api/parse-paystub-text",
        json.dumps({"text": "APEX LABS INC\nBi-Weekly\nNet Pay $2,250.00", "engine": "tesseract_js"}).encode("utf-8"),
    )
    assert st_txt == 200 and parsed_txt["net_pay"] == 2250.0 and parsed_txt["engine"] == "tesseract_js", parsed_txt

    # /api/health & /api/config capability diagnostics
    st_h, health = dispatch_api_get("/api/health", "")
    assert st_h == 200 and health["status"] == "ok" and "pypdf_available" in health
    st_c, cfg = dispatch_api_get("/api/config", "")
    assert st_c == 200 and "ocrCapabilities" in cfg

    # In-memory HTTP test verifying security headers, HEAD, directory listing blocked, and route guard
    class DummySocket:
        def __init__(self, req_bytes: bytes):
            self._rfile = io.BytesIO(req_bytes)
            self._wfile = io.BytesIO()

        def makefile(self, mode, *args, **kwargs):
            return self._rfile

        def sendall(self, b: bytes):
            self._wfile.write(b)

    def invoke(cls, raw_req: bytes) -> str:
        sock = DummySocket(raw_req)
        cls(sock, ("127.0.0.1", 12345), None)
        return sock._wfile.getvalue().decode("utf-8", errors="ignore")

    h_resp = invoke(vercel_handler, b"HEAD /api/index?__route=health HTTP/1.1\r\nHost: x\r\n\r\n")
    assert "200 OK" in h_resp and "Content-Security-Policy:" in h_resp and "Access-Control-Allow-Origin: *" not in h_resp, h_resp

    # Evil Origin must not be echoed; localhost origin is permitted
    evil_cors = invoke(PlannerHandler, b"GET /api/config HTTP/1.1\r\nHost: x\r\nOrigin: https://evil.example\r\n\r\n")
    assert "Access-Control-Allow-Origin:" not in evil_cors, evil_cors
    good_cors = invoke(PlannerHandler, b"GET /api/config HTTP/1.1\r\nHost: x\r\nOrigin: http://127.0.0.1:8765\r\n\r\n")
    assert "Access-Control-Allow-Origin: http://127.0.0.1:8765" in good_cors, good_cors

    # Directory listing disabled
    dir_resp = invoke(PlannerHandler, b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
    assert "200 OK" in dir_resp
    sub_dir = invoke(PlannerHandler, b"GET /../tests/ HTTP/1.1\r\nHost: x\r\n\r\n")
    assert "403" in sub_dir or "404" in sub_dir, sub_dir


def test_health_and_wealth_insights_math() -> None:
    plan = build_plan_response(
        {
            "incomes": [{"label": "Main", "paystub_net": 1950, "frequency": "biweekly"}],
            "expenses": {"rent": 1350, "utilities": 180, "groceries": 400, "transport": 280, "other": 150},
            "debts": [
                {"name": "Visa", "balance": 3200, "apr": 22.9, "min_payment": 95, "category": "credit_card", "credit_limit": 5000},
                {"name": "Car", "balance": 14500, "apr": 6.2, "min_payment": 310, "category": "auto", "credit_limit": 0},
            ],
            "extra_debt_pct": 85,
            "emergency_fund_current": 500,
            "emergency_fund_target": 1500,
            "investing": {"initial": 1000, "monthly_invest": 150, "years": 40, "roll_freed_debt": True},
        }
    )
    h = plan["health"]
    assert 0 <= h["score"] <= 100 and len(h["pillars"]) == 4, h
    assert sum(p["score"] for p in h["pillars"]) == h["score"], h
    b = h["budget_50_30_20"]
    assert abs((b["needs_pct"] + b["wealth_pct"] + b["flex_pct"]) - 100.0) <= 0.3, b

    dvi = plan["debt_vs_invest"]
    assert len(dvi) == 2 and dvi[0]["tone"] == "danger" and dvi[1]["tone"] == "good", dvi
    wi = plan["debt_whatif"]
    assert wi["has_debt"] and wi["plus_250"]["months"] <= wi["plus_100"]["months"] <= plan["debt_plan"]["months"], wi

    inv = plan["investing"]
    assert inv["fee_comparison"]["fee_savings_real"] > 0, inv["fee_comparison"]
    cw = inv["cost_of_waiting"]
    assert len(cw) == 3 and cw[0]["final_real"] > cw[1]["final_real"] > cw[2]["final_real"], cw
    assert inv["safe_monthly_real"] > 0 and inv["milestones"][-1]["year"] == 40, inv


def test_nn_input_gradients_and_predictive_outlook() -> None:
    # 1) Exact input_gradients vs finite differences (d yhat / d x_j)
    mlp = PurePythonMLP(in_dim=8, h1=8, h2=4, seed=7)
    xs = [[(i * 0.03 + j * 0.07) % 1.0 - 0.5 for j in range(8)] for i in range(18)]
    ys = [sum(x[:3]) * 0.4 for x in xs]
    mlp.fit(xs, ys, epochs=10, lr=0.02, l2_reg=1e-3)
    probe = [0.2, -0.15, 0.35, 0.1, 0.25, -0.3, -0.05, 0.4]
    anal_grads = mlp.input_gradients(probe)
    eps = 1e-5
    for j in range(8):
        p_hi = list(probe)
        p_lo = list(probe)
        p_hi[j] += eps
        p_lo[j] -= eps
        fd = (mlp.predict(p_hi) - mlp.predict(p_lo)) / (2.0 * eps)
        assert abs(anal_grads[j] - fd) < 1e-5, f"Input grad mismatch idx={j}: {anal_grads[j]} vs {fd}"

    # 2) Strict symbol validation (prevent SSRF / path traversal)
    assert sanitize_symbol(" vti ") == "VTI"
    assert sanitize_symbol("brk.b") == "BRK.B"
    for bad in ("../etc/passwd", "VTI?foo=bar", "", "VTI/../../", "WAYTOOLONGTICKERNAME"):
        try:
            sanitize_symbol(bad)
            raise AssertionError(f"Expected ValueError for {bad!r}")
        except ValueError:
            pass

    st_q, body_q = dispatch_api_get("/api/quotes", "symbols=../../evil")
    assert st_q == 400 and "Invalid ticker" in body_q["error"], body_q

    # 3) Custom horizon prediction using seeded local cached history (zero network required)
    import market_data
    import quant_nn
    from datetime import datetime, timedelta, timezone

    base_dt = datetime(2022, 1, 3, tzinfo=timezone.utc)
    fake_pts = []
    for k in range(200):
        d = base_dt + timedelta(days=7 * k)
        px = 100.0 * ((1.0022) ** k) * (1.0 + 0.02 * math.sin(k * 0.4))
        fake_pts.append({"t": int(d.timestamp()), "date": d.strftime("%Y-%m-%d"), "price": round(px, 2), "adj": round(px, 2)})

    fake_asset = {
        "symbol": "TESTX",
        "name": "Test ETF",
        "role": "Equity",
        "expense": "0.03%",
        "latest_price": fake_pts[-1]["price"],
        "points": fake_pts,
        "metrics": compute_series_metrics(fake_pts),
    }

    orig_fetch = quant_nn.fetch_symbol_history
    orig_get_mkt = quant_nn.get_market_data
    try:
        quant_nn.fetch_symbol_history = lambda sym, force_refresh=False: {**fake_asset, "symbol": sym}
        quant_nn.get_market_data = lambda force_refresh=False: {"assets": {"VTI": {**fake_asset, "symbol": "VTI"}, "VXUS": {**fake_asset, "symbol": "VXUS"}, "BND": {**fake_asset, "symbol": "BND"}}}
        out = predict_asset_outlook("TESTX", horizon_weeks=13, amount=10000.0)
        assert out["symbol"] == "TESTX" and out["horizon_weeks"] == 13
        pred = out["prediction"]
        assert pred["bear_val"] <= pred["base_val"] <= pred["bull_val"], pred
        assert len(out["top_drivers"]) == 4
        assert len(out["fan"]) >= 4 and out["fan"][0]["week"] == 0 and out["fan"][-1]["week"] == 13
        assert len(out["stress_scenarios"]) == 3

        st_p, res_p = dispatch_api_post("/api/predict", json.dumps({"symbol": "TESTX", "horizon_weeks": 26, "amount": 5000}).encode())
        assert st_p == 200 and res_p["symbol"] == "TESTX" and res_p["horizon_weeks"] == 26, (st_p, res_p)
        st_bad, _ = dispatch_api_post("/api/predict", json.dumps({"symbol": "../evil", "horizon_weeks": 13, "amount": 5000}).encode())
        assert st_bad == 400, st_bad
    finally:
        quant_nn.fetch_symbol_history = orig_fetch
        quant_nn.get_market_data = orig_get_mkt


def test_spending_categorization_and_audit() -> None:
    assert classify_merchant("Trader Joe's #142") == "groceries"
    assert classify_merchant("Chipotle Mexican Grill") == "dining"
    assert classify_merchant("Netflix.com") == "subscriptions"
    assert classify_merchant("Uber Trip") == "transport"
    assert classify_merchant("ConEd Electric") == "utilities"
    assert classify_merchant("Luxury Apartments Rent") == "housing"

    # Itemized spending plan triggers accurate needs vs wants separation and trim verdict
    plan = build_plan_response(
        {
            "incomes": [{"label": "Main", "paystub_net": 2000, "frequency": "biweekly"}],  # $4,333.33/mo
            "use_itemized_spending": True,
            "spending_items": [
                {"merchant": "Apartment Rent", "amount": 1300, "category": "housing"},
                {"merchant": "Trader Joe's", "amount": 400, "category": "groceries"},
                {"merchant": "Chipotle & Starbucks", "amount": 450, "category": "dining"},
                {"merchant": "Netflix & Equinox", "amount": 220, "category": "subscriptions"},
            ],
            "debts": [],
            "investing": {"monthly_invest": 300, "years": 40},
        }
    )
    audit = plan["spending_audit"]
    assert abs(audit["total_spending"] - 2370.0) < 0.01, audit
    assert abs(audit["needs_total"] - 1700.0) < 0.01, audit
    assert abs(audit["wants_total"] - 670.0) < 0.01, audit
    assert audit["item_count"] == 4
    assert audit["verdict"]["potential_monthly_save"] > 0 and audit["verdict"]["save_40y_impact"] > 0, audit["verdict"]
    cats_by_key = {c["key"]: c for c in audit["categories"]}
    assert cats_by_key["dining"]["status"] == "over", cats_by_key["dining"]
    assert cats_by_key["subscriptions"]["status"] == "over", cats_by_key["subscriptions"]


if __name__ == "__main__":
    test_income_and_debt_math()
    test_execution_and_rebalancer_math()
    test_monte_carlo_chart_table_consistency()
    test_market_metrics_and_nn_gradients()
    test_paystub_text_parsing()
    test_debt_edge_cases_and_guidance()
    test_execution_and_rebalancer_edge_cases()
    test_phase2_anti_double_counting_and_nn_guards()
    test_api_security_validation_and_headers()
    test_health_and_wealth_insights_math()
    test_nn_input_gradients_and_predictive_outlook()
    test_spending_categorization_and_audit()
    print("ALL MATHEMATICAL VERIFICATION TESTS PASSED!")
