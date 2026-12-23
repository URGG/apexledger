"""Personal finance, multi-earner cash flow, credit analysis, and debt payoff engine."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

PayFrequency = Literal["weekly", "biweekly", "semimonthly", "monthly"]
PayoffStrategy = Literal["avalanche", "snowball"]
DebtCategory = Literal["credit_card", "auto", "student", "personal", "other"]
CreditTier = Literal["none", "building", "fair", "good", "excellent"]

PAY_PERIODS_PER_YEAR: dict[PayFrequency, float] = {
    "weekly": 52.0,
    "biweekly": 26.0,
    "semimonthly": 24.0,
    "monthly": 12.0,
}


@dataclass
class IncomeSource:
    """A single paystub or recurring income stream."""

    label: str
    paystub_net: float
    frequency: PayFrequency = "biweekly"


@dataclass
class DebtItem:
    """A single debt account (credit card, car loan, student loan, etc.)."""

    name: str
    balance: float
    apr: float  # e.g. 22.9 for 22.9%
    min_payment: float
    category: DebtCategory = "other"
    credit_limit: float = 0.0  # relevant for credit cards


def calculate_total_monthly_income(
    incomes: list[IncomeSource],
    extra_monthly_income: float = 0.0,
) -> float:
    """Convert all paystubs and side income into average monthly net income."""
    total = max(0.0, float(extra_monthly_income))
    for inc in incomes:
        periods = PAY_PERIODS_PER_YEAR.get(inc.frequency, 26.0)
        total += max(0.0, float(inc.paystub_net)) * periods / 12.0
    return total


def analyze_credit_cards(debts: list[DebtItem]) -> dict:
    """Compute revolving credit card balances, limits, and utilization metrics."""
    cards = [d for d in debts if d.category == "credit_card" and (d.balance > 0 or d.credit_limit > 0)]
    total_limit = sum(d.credit_limit for d in cards if d.credit_limit > 0)
    measured_bal = sum(max(0.0, d.balance) for d in cards if d.credit_limit > 0)
    return {
        "card_count": len(cards),
        "total_card_balance": round(sum(max(0.0, d.balance) for d in cards), 2),
        "total_credit_limit": round(total_limit, 2),
        "utilization_pct": round(measured_bal / total_limit * 100.0, 1) if total_limit > 0 else None,
        "paydown_for_30_pct": round(max(0.0, measured_bal - total_limit * 0.29), 0) if total_limit > 0 else 0.0,
        "paydown_for_10_pct": round(max(0.0, measured_bal - total_limit * 0.09), 0) if total_limit > 0 else 0.0,
    }


def simulate_debt_payoff(
    debts: list[DebtItem],
    extra_monthly_budget: float,
    strategy: PayoffStrategy = "avalanche",
    max_months: int = 600,
) -> dict:
    """Simulate month-by-month debt payoff under avalanche or snowball vs minimums only."""
    MAX_BALANCE_CAP = 1e9
    active_debts = [
        {
            "name": (d.name.strip() or "Unnamed Debt")[:80],
            "category": d.category,
            "balance": max(0.0, float(d.balance)),
            "apr": min(100.0, max(0.0, float(d.apr))),
            "min_payment": max(0.0, float(d.min_payment)),
            "payoff_month": None,
            "interest_paid": 0.0,
        }
        for d in debts
        if float(d.balance) > 0.01
    ]

    if not active_debts:
        return {
            "total_debt": 0.0,
            "high_interest_debt": 0.0,
            "months": 0,
            "total_interest": 0.0,
            "min_only_months": 0,
            "min_only_interest": 0.0,
            "min_only_capped": False,
            "interest_saved": 0.0,
            "months_saved": 0,
            "payoff_order": [],
            "timeline": [],
            "min_only_timeline": [],
            "high_interest_months": 0,
            "underfunded_debts": [],
        }

    underfunded = [
        d["name"]
        for d in active_debts
        if d["apr"] > 0.0 and d["min_payment"] <= d["balance"] * (d["apr"] / 100.0 / 12.0)
    ]

    def run_sim(extra_budget: float, roll_minimums: bool = True) -> tuple[int, float, list[dict], list[dict], int, bool]:
        items = [dict(d) for d in active_debts]
        month = 0
        total_interest = 0.0
        start_bal = round(sum(d["balance"] for d in items), 2)
        timeline: list[dict] = [{"month": 0, "remaining_balance": start_bal}]
        payoff_order: list[dict] = []
        high_interest_months = 0
        hit_cap = False

        def mark_paid(d: dict, paid_month: int | None) -> None:
            entry = {
                "name": d["name"],
                "category": d["category"],
                "apr": d["apr"],
                "payoff_month": paid_month,
                "interest_paid": round(d["interest_paid"], 2),
            }
            if paid_month is None:
                entry["remaining_balance"] = round(d["balance"], 2)
            else:
                d["balance"] = 0.0
                d["payoff_month"] = paid_month
            payoff_order.append(entry)

        while any(d["balance"] > 0.01 for d in items) and month < max_months:
            month += 1
            if any(d["balance"] > 0.01 and d["apr"] > 7.0 for d in items):
                high_interest_months = month

            # 1. Accrue monthly interest (capped to prevent runaway exponentiation on negative amortization)
            for d in items:
                if d["balance"] > 0.01:
                    monthly_interest = d["balance"] * (d["apr"] / 100.0 / 12.0)
                    new_bal = d["balance"] + monthly_interest
                    if new_bal > MAX_BALANCE_CAP:
                        monthly_interest = max(0.0, MAX_BALANCE_CAP - d["balance"])
                        new_bal = MAX_BALANCE_CAP
                        hit_cap = True
                    d["balance"] = new_bal
                    d["interest_paid"] = min(MAX_BALANCE_CAP, d["interest_paid"] + monthly_interest)
                    total_interest = min(MAX_BALANCE_CAP * len(items), total_interest + monthly_interest)

            # 2. Pay minimums; freed minimums roll forward only when roll_minimums is True
            pool = max(0.0, extra_budget)
            for d in items:
                if d["balance"] <= 0.01:
                    if roll_minimums:
                        pool += d["min_payment"]
                    continue
                payment = min(d["balance"], d["min_payment"])
                d["balance"] -= payment
                if d["balance"] <= 0.01:
                    if roll_minimums:
                        pool += d["min_payment"] - payment
                    mark_paid(d, month)

            # 3. Apply extra pool by chosen strategy
            remaining = [d for d in items if d["balance"] > 0.01]
            if strategy == "avalanche":
                remaining.sort(key=lambda x: (-x["apr"], x["balance"]))
            else:
                remaining.sort(key=lambda x: (x["balance"], -x["apr"]))

            for d in remaining:
                if pool <= 0.01:
                    break
                extra_pay = min(d["balance"], pool)
                d["balance"] -= extra_pay
                pool -= extra_pay
                if d["balance"] <= 0.01:
                    mark_paid(d, month)

            total_bal = sum(d["balance"] for d in items)
            if month <= 12 or month % 3 == 0 or total_bal <= 0.01 or month == max_months:
                timeline.append({"month": month, "remaining_balance": round(total_bal, 2)})

        # Include any balances still unpaid at horizon so UI never claims user is debt-free
        for d in items:
            if d["balance"] > 0.01:
                hit_cap = True
                mark_paid(d, None)

        return month, total_interest, payoff_order, timeline, high_interest_months, hit_cap

    months, total_int, order, timeline, high_int_months, _ = run_sim(extra_monthly_budget, roll_minimums=True)
    min_months, min_int, _, min_timeline, _, min_capped = run_sim(0.0, roll_minimums=False)

    total_debt = sum(d["balance"] for d in active_debts)
    high_interest_debt = sum(d["balance"] for d in active_debts if d["apr"] > 7.0)

    return {
        "total_debt": round(total_debt, 2),
        "high_interest_debt": round(high_interest_debt, 2),
        "months": months,
        "total_interest": round(total_int, 2),
        "min_only_months": min_months,
        "min_only_interest": round(min_int, 2),
        "min_only_capped": min_capped,
        "interest_saved": round(max(0.0, min_int - total_int), 2),
        "months_saved": max(0, min_months - months),
        "payoff_order": order,
        "timeline": timeline,
        "min_only_timeline": min_timeline,
        "high_interest_months": high_int_months,
        "underfunded_debts": underfunded,
    }


def generate_adaptive_guidance(
    monthly_income: float,
    monthly_expenses: float,
    free_cash_flow: float,
    emergency_current: float,
    emergency_target: float,
    debts: list[DebtItem],
    debt_plan: dict,
    credit_info: dict,
    credit_tier: CreditTier,
    strategy: PayoffStrategy,
    years_to_retire: int,
) -> dict:
    """Build tailored step-by-step advice for budget, debt payoff, credit, and investing."""
    needs_pct = (monthly_expenses / monthly_income * 100.0) if monthly_income > 0 else 0.0
    ef_gap = max(0.0, emergency_target - emergency_current)
    recommended_full_ef = round(monthly_expenses * 3.0, 0)

    action_steps: list[dict] = []
    credit_tips: list[dict] = []

    # 1. Cash-flow / Budget diagnostic
    if monthly_income <= 0:
        action_steps.append(
            {
                "priority": "Start Here",
                "tone": "warn",
                "title": "Add your net paystub income",
                "detail": "Enter your take-home pay (after taxes) for at least one earner to unlock your cash-flow plan.",
            }
        )
    elif free_cash_flow <= 0:
        shortfall = abs(round(free_cash_flow, 0))
        action_steps.append(
            {
                "priority": "Priority 1 — Stabilize",
                "tone": "danger",
                "title": f"Monthly deficit of ${shortfall:,.0f}",
                "detail": (
                    f"Living expenses and minimum debt payments take {needs_pct:.0f}%+ of net income. "
                    "Focus on trimming flexible bills, negotiating rent/utilities, or adding income before accelerating debt or investing."
                ),
            }
        )
    else:
        if needs_pct > 60:
            action_steps.append(
                {
                    "priority": "Budget Check",
                    "tone": "warn",
                    "title": f"Fixed needs are {needs_pct:.0f}% of take-home pay",
                    "detail": (
                        f"You still have ${free_cash_flow:,.0f}/mo free cash flow, though housing and fixed bills are above the ~50% benchmark. "
                        "Keep discretionary spending lean while building momentum."
                    ),
                }
            )
        else:
            action_steps.append(
                {
                    "priority": "Cash Flow Healthy",
                    "tone": "good",
                    "title": f"${free_cash_flow:,.0f}/mo available to deploy ({100 - needs_pct:.0f}% margin)",
                    "detail": f"Fixed essentials sit at {needs_pct:.0f}% of net income, giving you strong room for debt payoff and wealth building.",
                }
            )

    # 2. Emergency reserve
    if ef_gap > 0 and free_cash_flow > 0:
        months_to_ef = max(1, round(ef_gap / free_cash_flow))
        action_steps.append(
            {
                "priority": "Step 1 — Safety Buffer",
                "tone": "warn",
                "title": f"Save ${ef_gap:,.0f} into a High-Yield Savings Account (~{months_to_ef} mo)",
                "detail": (
                    "A starter cash cushion prevents car repairs or medical bills from going back onto high-APR credit cards. "
                    f"Once high-interest debt is gone, grow this toward 3 months of essentials (~${recommended_full_ef:,.0f})."
                ),
            }
        )
    elif monthly_income > 0 and free_cash_flow > 0 and emergency_current < recommended_full_ef and debt_plan["high_interest_debt"] <= 0:
        action_steps.append(
            {
                "priority": "Safety Reserve",
                "tone": "info",
                "title": f"Build reserve from ${emergency_current:,.0f} toward ${recommended_full_ef:,.0f} (3 months)",
                "detail": "With no high-APR debt dragging you down, split your monthly surplus between finishing your 3-month cushion and steady index investing.",
            }
        )

    # 3. Debt elimination guidance
    if debt_plan["total_debt"] <= 0:
        action_steps.append(
            {
                "priority": "Debt-Free",
                "tone": "good",
                "title": "Zero debt drag — maximize long-term compounding",
                "detail": "Prioritize any 401(k) employer match first, then automate monthly contributions into broad low-cost index funds (like a Roth IRA + 401k).",
            }
        )
    else:
        if debt_plan["underfunded_debts"]:
            names = ", ".join(debt_plan["underfunded_debts"])
            action_steps.append(
                {
                    "priority": "APR Alert",
                    "tone": "danger",
                    "title": f"Minimum payments too low on: {names}",
                    "detail": "Monthly interest exceeds the minimum payment on this balance. Direct extra cash here immediately or call the lender for a hardship/rate reduction.",
                }
            )

        if debt_plan["high_interest_debt"] > 0:
            top_high = max((d for d in debts if d.balance > 0 and d.apr > 7.0), key=lambda x: x.apr)
            action_steps.append(
                {
                    "priority": f"Step 2 — Clear >7% APR ({debt_plan['high_interest_months']} mo)",
                    "tone": "warn",
                    "title": f"Attack {top_high.name} ({top_high.apr:.1f}% APR) before heavy investing",
                    "detail": (
                        f"Paying off {top_high.apr:.1f}% debt is a guaranteed {top_high.apr:.1f}% return. "
                        "Grab any free 401(k) employer match, pay minimums on everything else, and roll freed payments down your payoff list "
                        f"({'highest APR first' if strategy == 'avalanche' else 'smallest balance first'})."
                    ),
                }
            )
        elif free_cash_flow > 0 and monthly_income > 0:
            action_steps.append(
                {
                    "priority": "Low-APR Debt Only (≤7%)",
                    "tone": "info",
                    "title": "Invest alongside steady debt payoff",
                    "detail": (
                        f"Your remaining debt is at 7% APR or below (cleared in {debt_plan['months']} mo at your current pace). "
                        f"Over a {years_to_retire}-year horizon, splitting surplus between investing and extra principal usually beats waiting years to start."
                    ),
                }
            )
        else:
            action_steps.append(
                {
                    "priority": "Low-APR Debt Only (≤7%)",
                    "tone": "warn",
                    "title": "Keep minimums current while freeing cash flow",
                    "detail": "Once monthly income exceeds living expenses and minimum payments, deploy your surplus toward reserves and index investing.",
                }
            )

    # 4. Tailored Credit-Building Playbook
    util = credit_info.get("utilization_pct")
    if util is not None:
        if util >= 30.0:
            credit_tips.append(
                {
                    "tag": f"Utilization {util:.0f}% (High)",
                    "tone": "danger",
                    "title": f"Pay down ${credit_info['paydown_for_30_pct']:,.0f} on cards to drop under 30%",
                    "detail": (
                        "Credit utilization accounts for ~30% of a FICO score. Paying revolving balances below 30% "
                        f"(and eventually under 10% by paying ${credit_info['paydown_for_10_pct']:,.0f}) often produces the fastest score jump once reported."
                    ),
                }
            )
        elif util >= 10.0:
            credit_tips.append(
                {
                    "tag": f"Utilization {util:.0f}% (Fair)",
                    "tone": "warn",
                    "title": f"Pay ${credit_info['paydown_for_10_pct']:,.0f} to reach the <10% sweet spot",
                    "detail": "You are below the 30% danger zone. Dropping below 10% before statement closing dates optimizes your score before applying for an apartment or car loan.",
                }
            )
        else:
            credit_tips.append(
                {
                    "tag": f"Utilization {util:.0f}% (Optimal)",
                    "tone": "good",
                    "title": "Card utilization is in the elite <10% zone",
                    "detail": "Keep paying your statement balance in full every month so you build credit history with $0 paid in interest.",
                }
            )

    if credit_tier in ("none", "building"):
        credit_tips.append(
            {
                "tag": "Foundation (35% of Score)",
                "tone": "info",
                "title": "Automate 100% on-time payments with 1 no-fee starter/secured card",
                "detail": "Put a small recurring bill (like phone or streaming) on one card, turn on Autopay for the FULL statement balance, and never carry a balance.",
            }
        )
        credit_tips.append(
            {
                "tag": "Credit Age & Mix",
                "tone": "info",
                "title": "Avoid opening multiple cards at once & keep your oldest card open",
                "detail": "Even after paying off a card, keep no-annual-fee accounts open (with $0 balance) so your average account age and available credit limit keep growing.",
            }
        )
    elif credit_tier == "fair":
        credit_tips.append(
            {
                "tag": "Score Acceleration",
                "tone": "info",
                "title": "Pay twice a month & request a credit limit increase later",
                "detail": "Making a mid-month payment lowers the balance reported to bureaus. After 6+ months of on-time payments, requesting a soft-pull limit increase lowers utilization automatically.",
            }
        )
    else:
        credit_tips.append(
            {
                "tag": "Protect Strong Credit",
                "tone": "good",
                "title": "Keep oldest no-fee accounts open & pause new inquiries before major loans",
                "detail": "With 700+ credit, you qualify for prime auto and mortgage rates. Freeze your credit bureaus (Equifax, Experian, TransUnion) for free to prevent fraud when not applying.",
            }
        )

    if any(d.category == "auto" and d.apr > 9.0 for d in debts):
        credit_tips.append(
            {
                "tag": "Auto Refinance Check",
                "tone": "warn",
                "title": "Check credit union refinancing once your score rises",
                "detail": "If your car loan APR is above 9% and your credit has improved since buying, refinancing through a local credit union can cut interest without extending the term.",
            }
        )

    return {
        "needs_pct": round(needs_pct, 1),
        "recommended_full_ef": recommended_full_ef,
        "action_steps": action_steps,
        "credit_tips": credit_tips,
    }


ROTH_IRA_ANNUAL_LIMIT_2026 = 7500.0
K401_ANNUAL_LIMIT_2026 = 24500.0

PORTFOLIO_WEIGHTS: dict[str, dict[str, float]] = {
    "All-Stock Growth": {"VTI": 0.70, "VXUS": 0.30, "BND": 0.00},
    "Classic 20s (90/10)": {"VTI": 0.63, "VXUS": 0.27, "BND": 0.10},
    "Balanced Growth (80/20)": {"VTI": 0.56, "VXUS": 0.24, "BND": 0.20},
}

TARGET_DATE_FUNDS: dict[str, dict[str, str]] = {
    "fidelity": {"symbol": "FFIJX", "name": "Fidelity Freedom Index 2065 (Investor)", "broker_name": "Fidelity"},
    "vanguard": {"symbol": "VLXVX", "name": "Vanguard Target Retirement 2065", "broker_name": "Vanguard"},
    "schwab": {"symbol": "SWYOX", "name": "Schwab Target 2065 Index", "broker_name": "Charles Schwab"},
}


def _allocate_dollars(total: float, shares: dict[str, float]) -> dict[str, float]:
    """Allocate rounded dollar amounts across positive weights so totals match to the penny."""
    out = {sym: 0.0 for sym in shares}
    budget = round(max(0.0, total), 2)
    active = [(sym, w) for sym, w in shares.items() if w > 0]
    weight_sum = sum(w for _, w in active)
    if budget <= 0 or weight_sum <= 0:
        return out

    allocated = 0.0
    for idx, (sym, w) in enumerate(active):
        remaining = round(max(0.0, budget - allocated), 2)
        if idx == len(active) - 1:
            out[sym] = remaining
        else:
            ratio = w if abs(weight_sum - 1.0) < 1e-12 else (w / weight_sum)
            part = min(round(budget * ratio, 2), remaining)
            out[sym] = part
            allocated = round(allocated + part, 2)
    return out


def calculate_execution_blueprint(
    monthly_invest: float,
    has_401k_match: bool,
    match_monthly_cap: float,
    brokerage: str,
    invest_style: str,
    target_portfolio: str,
    live_prices: dict[str, float] | None = None,
) -> dict:
    """Compute exact 2026 tax-advantaged account routing and per-ticker buy orders."""
    budget_r = round(max(0.0, float(monthly_invest)), 2)
    prices = live_prices or {}

    roth_monthly_cap = ROTH_IRA_ANNUAL_LIMIT_2026 / 12.0  # $625.00/mo in 2026
    k401_monthly_cap = K401_ANNUAL_LIMIT_2026 / 12.0    # $2,041.67/mo in 2026

    remaining = budget_r
    k401_match_raw = 0.0
    if has_401k_match and match_monthly_cap > 0 and remaining > 0:
        k401_match_raw = min(remaining, float(match_monthly_cap), k401_monthly_cap)
        remaining -= k401_match_raw

    roth_raw = min(remaining, roth_monthly_cap)
    remaining -= roth_raw

    extra_401k_room = max(0.0, k401_monthly_cap - k401_match_raw)
    extra_tax_adv_raw = min(remaining, extra_401k_room) if has_401k_match else 0.0

    k401_match_amt = round(k401_match_raw, 2)
    roth_amt = round(min(roth_raw, max(0.0, budget_r - k401_match_amt)), 2)
    extra_tax_adv_amt = round(min(extra_tax_adv_raw, max(0.0, budget_r - k401_match_amt - roth_amt)), 2)
    taxable_amt = round(max(0.0, budget_r - k401_match_amt - roth_amt - extra_tax_adv_amt), 2)

    accounts = [
        {
            "bucket": "Employer 401(k) — Up to Match",
            "monthly_dollars": k401_match_amt,
            "annual_limit": K401_ANNUAL_LIMIT_2026,
            "why": "Instant 100% return on matched dollars; lowers taxable income today.",
        },
        {
            "bucket": "Roth IRA (2026 Cap: $7,500/yr)",
            "monthly_dollars": roth_amt,
            "annual_limit": ROTH_IRA_ANNUAL_LIMIT_2026,
            "why": "Grows 100% tax-free for retirement; contributions can be withdrawn penalty-free in emergencies.",
        },
    ]
    if extra_tax_adv_amt >= 0.01:
        accounts.append(
            {
                "bucket": "Additional 401(k) Contributions",
                "monthly_dollars": extra_tax_adv_amt,
                "annual_limit": K401_ANNUAL_LIMIT_2026,
                "why": "Maxes out tax-sheltered space before using a taxable brokerage.",
            }
        )
    if taxable_amt >= 0.01:
        accounts.append(
            {
                "bucket": "Taxable Brokerage Account",
                "monthly_dollars": taxable_amt,
                "annual_limit": None,
                "why": "Flexible investing with no income caps or withdrawal age rules.",
            }
        )

    broker_key = brokerage if brokerage in TARGET_DATE_FUNDS else "fidelity"
    style_key = "one_fund" if invest_style == "one_fund" else "three_fund"
    target_key = target_portfolio if target_portfolio in PORTFOLIO_WEIGHTS else "Classic 20s (90/10)"
    weights = PORTFOLIO_WEIGHTS[target_key]

    orders: list[dict] = []
    if style_key == "one_fund":
        td = TARGET_DATE_FUNDS[broker_key]
        sym = td["symbol"]
        px = prices.get(sym)
        shares = round(budget_r / px, 4) if (px and px > 0) else None
        orders.append(
            {
                "symbol": sym,
                "name": td["name"],
                "weight_pct": 100.0,
                "dollars": budget_r,
                "live_price": px,
                "est_shares": shares,
            }
        )
    else:
        meta_names = {
            "VTI": "Vanguard Total US Stock ETF",
            "VXUS": "Vanguard Total International ETF",
            "BND": "Vanguard Total US Bond ETF",
        }
        alloc = _allocate_dollars(budget_r, weights)
        for sym, w in weights.items():
            if w <= 0:
                continue
            dollars = alloc[sym]
            px = prices.get(sym)
            orders.append(
                {
                    "symbol": sym,
                    "name": meta_names[sym],
                    "weight_pct": round(w * 100.0, 1),
                    "dollars": dollars,
                    "live_price": px,
                    "est_shares": round(dollars / px, 4) if (px and px > 0) else None,
                }
            )

    return {
        "monthly_total": budget_r,
        "brokerage_name": TARGET_DATE_FUNDS[broker_key]["broker_name"],
        "invest_style": style_key,
        "target_portfolio": target_key,
        "accounts": accounts,
        "orders": orders,
    }


def calculate_rebalance_buys(
    holdings: dict[str, float],
    new_deposit: float,
    target_portfolio: str,
) -> dict:
    """Compute exact buy-only dollar orders to rebalance toward target portfolio weights."""
    target_key = target_portfolio if target_portfolio in PORTFOLIO_WEIGHTS else "Classic 20s (90/10)"
    weights = PORTFOLIO_WEIGHTS[target_key]
    safe_holdings = holdings if isinstance(holdings, dict) else {}
    syms = ["VTI", "VXUS", "BND"]
    cur = {s: max(0.0, float(safe_holdings.get(s, 0.0) or 0.0)) for s in syms}
    deposit = round(max(0.0, float(new_deposit)), 2)
    cur_total = sum(cur.values())
    future_total = cur_total + deposit

    if future_total <= 0:
        return {
            "current_total": 0.0,
            "future_total": 0.0,
            "rows": [
                {
                    "symbol": s,
                    "current_dollars": 0.0,
                    "current_pct": 0.0,
                    "target_pct": round(weights[s] * 100.0, 1),
                    "buy_dollars": 0.0,
                    "post_pct": 0.0,
                }
                for s in syms
            ],
        }

    deficits = {s: max(0.0, future_total * weights[s] - cur[s]) for s in syms}
    shares = deficits if sum(deficits.values()) > 1e-6 else weights
    buys = _allocate_dollars(deposit, shares)

    rows = [
        {
            "symbol": s,
            "current_dollars": round(cur[s], 2),
            "current_pct": round((cur[s] / cur_total * 100.0) if cur_total > 0 else 0.0, 1),
            "target_pct": round(weights[s] * 100.0, 1),
            "buy_dollars": buys[s],
            "post_pct": round(((cur[s] + buys[s]) / future_total) * 100.0, 1),
        }
        for s in syms
    ]

    return {
        "current_total": round(cur_total, 2),
        "future_total": round(future_total, 2),
        "rows": rows,
    }


def _project_deterministic(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    annual_return: float,
    annual_volatility: float,
    inflation_rate: float,
    adjust_contrib_for_inflation: bool,
    fee_drag: float = 0.0,
    delay_years: int = 0,
) -> tuple[float, float]:
    """Deterministically compound expected median-drift balance over horizon."""
    months = years * 12
    delay_months = max(0, delay_years * 12)
    net_ret = annual_return - fee_drag
    monthly_factor = math.exp((net_ret - 0.5 * annual_volatility**2) / 12.0)

    balance = initial if delay_months == 0 else 0.0
    for m in range(1, months + 1):
        if m <= delay_months:
            continue
        if m == delay_months + 1 and delay_months > 0:
            balance = initial * (((1.0 + inflation_rate) ** (delay_months / 12.0)) if adjust_contrib_for_inflation else 1.0)
        eff_m = m - delay_months if delay_months > 0 else m
        base = phase1_monthly if eff_m <= switch_month else phase2_monthly
        contrib = base * ((1.0 + inflation_rate) ** (m / 12.0)) if adjust_contrib_for_inflation else base
        balance = balance * monthly_factor + contrib

    infl_final = (1.0 + inflation_rate) ** years
    return round(balance / infl_final, 0), round(balance, 0)


def compute_wealth_insights(
    initial: float,
    phase1_monthly: float,
    phase2_monthly: float,
    switch_month: int,
    years: int,
    annual_return: float,
    annual_volatility: float,
    inflation_rate: float,
    adjust_contrib_for_inflation: bool,
) -> dict:
    """Compute 0.05% vs 0.75% fee drag savings and cost-of-waiting comparison."""
    low_real, low_nom = _project_deterministic(
        initial, phase1_monthly, phase2_monthly, switch_month, years,
        annual_return, annual_volatility, inflation_rate, adjust_contrib_for_inflation,
        fee_drag=0.0005,
    )
    high_real, high_nom = _project_deterministic(
        initial, phase1_monthly, phase2_monthly, switch_month, years,
        annual_return, annual_volatility, inflation_rate, adjust_contrib_for_inflation,
        fee_drag=0.0075,
    )

    waiting = []
    for delay in (0, 5, 10):
        if delay > 0 and delay >= years:
            continue
        real_v, nom_v = _project_deterministic(
            initial, phase1_monthly, phase2_monthly, switch_month, years,
            annual_return, annual_volatility, inflation_rate, adjust_contrib_for_inflation,
            fee_drag=0.0005, delay_years=delay,
        )
        waiting.append({"delay_years": delay, "final_real": real_v, "final_nominal": nom_v})

    return {
        "fee_comparison": {
            "low_fee_pct": 0.05,
            "high_fee_pct": 0.75,
            "low_fee_real": low_real,
            "high_fee_real": high_real,
            "low_fee_nominal": low_nom,
            "high_fee_nominal": high_nom,
            "fee_savings_real": max(0.0, round(low_real - high_real, 0)),
            "fee_savings_nominal": max(0.0, round(low_nom - high_nom, 0)),
        },
        "cost_of_waiting": waiting,
    }


def evaluate_debt_vs_invest(debts: list[DebtItem]) -> list[dict]:
    """Compare each active debt APR against ~8.4% historical blended index returns."""
    decisions: list[dict] = []
    for d in sorted((x for x in debts if x.balance > 0.01), key=lambda x: -x.apr):
        apr = max(0.0, float(d.apr))
        if apr >= 10.0:
            verdict, tone = "Pay Aggressively First", "danger"
            reason = f"{apr:.1f}% guaranteed after-tax return beats stock market averages — prioritize right after any 401(k) match."
        elif apr > 7.0:
            verdict, tone = "Priority Paydown", "warn"
            reason = f"{apr:.1f}% risk-free rate rivals long-run stock returns with zero volatility."
        else:
            verdict, tone = "Invest Alongside Minimums", "good"
            reason = f"At {apr:.1f}% APR, diversified index investing (~8.4% nominal long-run avg) usually outgrows this loan."
        decisions.append(
            {
                "name": (d.name.strip() or "Debt")[:60],
                "category": d.category,
                "balance": round(d.balance, 2),
                "apr": round(apr, 2),
                "monthly_interest": round(d.balance * (apr / 100.0 / 12.0), 2),
                "verdict": verdict,
                "tone": tone,
                "reason": reason,
            }
        )
    return decisions


def compute_financial_health(
    monthly_income: float,
    monthly_expenses: float,
    total_min_payments: float,
    free_cash_flow: float,
    extra_for_debt: float,
    investing_now: float,
    emergency_current: float,
    emergency_target: float,
    debt_plan: dict,
    credit_info: dict,
    credit_tier: CreditTier,
    wants_expenses: float = 0.0,
) -> dict:
    """Compute transparent 0-100 financial wellness score and 50/30/20 allocation mix."""
    if monthly_income <= 0:
        return {
            "score": 0,
            "label": "Setup Needed",
            "tone": "warn",
            "months_runway": 0.0,
            "next_boost": "Enter at least one net paycheck to calculate your financial health score.",
            "pillars": [
                {"name": "Cashflow Margin", "score": 0, "max": 25},
                {"name": "Emergency Runway", "score": 0, "max": 25},
                {"name": "Debt Burden", "score": 0, "max": 25},
                {"name": "Credit & Investing", "score": 0, "max": 25},
            ],
            "budget_50_30_20": {"needs_pct": 0.0, "wealth_pct": 0.0, "flex_pct": 0.0},
        }

    essential_expenses = max(0.0, monthly_expenses - max(0.0, wants_expenses))
    fixed_needs = essential_expenses + total_min_payments
    needs_ratio = fixed_needs / monthly_income
    margin_score = max(0, min(25, round((1.0 - max(0.0, needs_ratio - 0.50) / 0.50) * 25))) if needs_ratio < 1.0 else 0

    runway = round(emergency_current / monthly_expenses, 1) if monthly_expenses > 0 else (3.0 if emergency_current >= emergency_target else 0.0)
    ef_score = min(25, max(0, round((runway / 3.0) * 25)))

    high_debt = debt_plan["high_interest_debt"]
    total_debt = debt_plan["total_debt"]
    if total_debt <= 0:
        debt_score = 25
    elif debt_plan["underfunded_debts"]:
        debt_score = 4
    elif high_debt > 0:
        drag = min(1.0, high_debt / max(monthly_income * 3.0, 1.0))
        debt_score = max(6, round(16 - drag * 8))
    else:
        dti_yrs = total_debt / max(monthly_income * 12.0, 1.0)
        debt_score = max(14, min(23, round(23 - dti_yrs * 5)))

    util = credit_info.get("utilization_pct")
    if util is not None:
        credit_sub = 15 if util < 10.0 else (11 if util < 30.0 else 4)
    else:
        credit_sub = {"excellent": 15, "good": 13, "fair": 10, "building": 7, "none": 5}.get(credit_tier, 8)
    wealth_ratio = (extra_for_debt + investing_now) / monthly_income
    vel_sub = min(10, max(0, round((wealth_ratio / 0.20) * 10)))
    credit_vel_score = credit_sub + vel_sub

    total_score = margin_score + ef_score + debt_score + credit_vel_score
    label, tone = (
        ("Strong", "good") if total_score >= 80 else
        ("Healthy", "good") if total_score >= 65 else
        ("Building", "info") if total_score >= 45 else
        ("Focus Needed", "warn")
    )

    if free_cash_flow <= 0:
        boost = "Close your monthly deficit first so fixed essentials + debt minimums stay under net pay."
    elif ef_score < 18:
        boost = f"Grow emergency savings to 3 months of expenses (~${round(monthly_expenses * 3):,}) to boost your safety score."
    elif util is not None and util >= 10.0:
        boost = f"Pay ${credit_info['paydown_for_10_pct']:,.0f} toward credit cards to get under 10% utilization."
    elif high_debt > 0:
        boost = f"Clear your ${high_debt:,.0f} of >7% APR debt to eliminate high-interest drag."
    elif wealth_ratio < 0.20:
        boost = "Aim 20%+ of take-home pay toward debt acceleration + index investing."
    else:
        boost = "All 4 financial pillars look strong — keep your automated payday contributions running."

    needs_pct = round(min(100.0, needs_ratio * 100.0), 1)
    wealth_pct = round(max(0.0, min(100.0 - needs_pct, wealth_ratio * 100.0)), 1)
    flex_pct = round(max(0.0, 100.0 - needs_pct - wealth_pct), 1)

    return {
        "score": total_score,
        "label": label,
        "tone": tone,
        "months_runway": runway,
        "next_boost": boost,
        "pillars": [
            {"name": "Cashflow Margin", "score": margin_score, "max": 25},
            {"name": "Emergency Runway", "score": ef_score, "max": 25},
            {"name": "Debt Burden", "score": debt_score, "max": 25},
            {"name": "Credit & Investing", "score": credit_vel_score, "max": 25},
        ],
        "budget_50_30_20": {"needs_pct": needs_pct, "wealth_pct": wealth_pct, "flex_pct": flex_pct},
    }


SPENDING_CATEGORIES: dict[str, dict[str, object]] = {
    "housing": {"label": "Housing & Rent", "essential": True, "benchmark_pct": 30.0},
    "utilities": {"label": "Utilities, Phone & Wi-Fi", "essential": True, "benchmark_pct": 8.0},
    "groceries": {"label": "Groceries & Home", "essential": True, "benchmark_pct": 12.0},
    "transport": {"label": "Gas, Car & Transit", "essential": True, "benchmark_pct": 12.0},
    "dining": {"label": "Dining Out & Coffee", "essential": False, "benchmark_pct": 6.0},
    "subscriptions": {"label": "Subscriptions & Gyms", "essential": False, "benchmark_pct": 3.0},
    "shopping": {"label": "Shopping, Fun & Travel", "essential": False, "benchmark_pct": 8.0},
    "other": {"label": "Health, Personal & Other", "essential": False, "benchmark_pct": 6.0},
}

_MERCHANT_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("housing", ("rent", "mortgage", "apartment", "hoa", "landlord", "lease", "property")),
    ("utilities", ("electric", "water", "sewer", "pg&e", "coned", "duke energy", "internet", "wifi", "wi-fi", "comcast", "xfinity", "spectrum", "fiber", "verizon", "at&t", "att ", "t-mobile", "tmobile", "mint mobile", "utility", "utilities")),
    ("groceries", ("trader joe", "whole foods", "kroger", "safeway", "aldi", "costco", "sam's club", "publix", "wegmans", "heb", "sprouts", "albertsons", "grocer", "supermarket", "market basket")),
    ("transport", ("uber ", "lyft", "shell", "chevron", "exxon", "mobil", "bp ", "gas", "fuel", "geico", "progressive", "state farm", "allstate", "auto ins", "car wash", "parking", "toll", "ezpass", "metro", "mta", "bart", "transit", "train", "dmv")),
    ("subscriptions", ("netflix", "spotify", "hulu", "disney", "hbo", "max ", "apple tv", "apple one", "icloud", "youtube", "chatgpt", "openai", "patreon", "planet fitness", "equinox", "la fitness", "24 hour", "ymca", "membership", "subscription", "audible", "kindle", "xbox", "playstation plus")),
    ("dining", ("chipotle", "starbucks", "dunkin", "doordash", "ubereats", "uber eats", "grubhub", "instacart", "mcdonald", "chick-fil-a", "sweetgreen", "panera", "taco bell", "wendy", "pizza", "sushi", "ramen", "thai", "coffee", "cafe", "boba", "bakery", "restaurant", "diner", "bar ", "pub ", "grill")),
    ("shopping", ("amazon", "amzn", "target", "walmart", "best buy", "apple store", "nike", "adidas", "sephora", "ulta", "nordstrom", "zara", "uniqlo", "ikea", "home depot", "lowe's", "ticketmaster", "stubhub", "airbnb", "airline", "delta", "united", "southwest", "hotel", "steam")),
]


def classify_merchant(merchant: str) -> str:
    """Auto-classify a merchant or expense description into a canonical spending category."""
    low = f" {(merchant or '').lower()} "
    for cat, kws in _MERCHANT_KEYWORDS:
        for kw in kws:
            if kw in low:
                return cat
    return "other"


def analyze_spending(
    monthly_income: float,
    expenses_dict: dict[str, float],
    spending_items: list[dict[str, object]],
    total_min_payments: float,
    free_cash_flow: float,
) -> dict:
    """Categorize all monthly spending, benchmark vs take-home pay, and generate save/cut guidance."""
    norm_items: list[dict] = []
    if spending_items:
        for row in spending_items:
            amt = round(max(0.0, float(row.get("amount", 0) or 0)), 2)
            if amt <= 0.01:
                continue
            merch = str(row.get("merchant") or "Expense").strip()[:60] or "Expense"
            raw_cat = str(row.get("category") or "").strip().lower()
            cat = raw_cat if raw_cat in SPENDING_CATEGORIES else classify_merchant(merch)
            meta = SPENDING_CATEGORIES[cat]
            essential = bool(row.get("essential")) if row.get("essential") is not None else bool(meta["essential"])
            tag = "Subscription" if cat == "subscriptions" else ("Essential Need" if essential else "Flexible Want")
            pct = round((amt / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0
            norm_items.append(
                {
                    "merchant": merch,
                    "category": cat,
                    "category_label": meta["label"],
                    "amount": amt,
                    "pct_of_income": pct,
                    "essential": essential,
                    "tag": tag,
                }
            )
    else:
        bucket_map = [
            ("rent", "housing", "Rent / Mortgage"),
            ("utilities", "utilities", "Utilities & Internet"),
            ("groceries", "groceries", "Groceries"),
            ("transport", "transport", "Gas, Transit & Auto"),
            ("other", "other", "Phone, Dining & Subscriptions"),
        ]
        for exp_k, cat, lbl in bucket_map:
            amt = round(max(0.0, float(expenses_dict.get(exp_k, 0) or 0)), 2)
            if amt <= 0.01:
                continue
            meta = SPENDING_CATEGORIES[cat]
            pct = round((amt / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0
            norm_items.append(
                {
                    "merchant": lbl,
                    "category": cat,
                    "category_label": meta["label"],
                    "amount": amt,
                    "pct_of_income": pct,
                    "essential": bool(meta["essential"]),
                    "tag": "Essential Need" if meta["essential"] else "Flexible Want",
                }
            )

    norm_items.sort(key=lambda x: -x["amount"])

    cat_totals: dict[str, float] = {k: 0.0 for k in SPENDING_CATEGORIES}
    needs_total = 0.0
    wants_total = 0.0
    for it in norm_items:
        cat_totals[it["category"]] = round(cat_totals[it["category"]] + it["amount"], 2)
        if it["essential"]:
            needs_total += it["amount"]
        else:
            wants_total += it["amount"]

    total_spending = round(needs_total + wants_total, 2)
    categories: list[dict] = []
    total_trim_opportunity = 0.0

    for cat_key, amt in sorted(cat_totals.items(), key=lambda kv: -kv[1]):
        if amt <= 0.01:
            continue
        meta = SPENDING_CATEGORIES[cat_key]
        bench_pct = float(meta["benchmark_pct"])
        pct = round((amt / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0
        target_dollars = monthly_income * (bench_pct / 100.0) if monthly_income > 0 else 0.0
        excess = max(0.0, round(amt - target_dollars, 0))

        if monthly_income <= 0:
            status = "watch"
            tip = "Add your monthly take-home pay to benchmark this category."
        elif pct > bench_pct * 1.25 and excess >= 25:
            status = "over"
            if not meta["essential"]:
                total_trim_opportunity += excess
            tip = f"{pct}% of take-home (target ≤{bench_pct:.0f}%). Trimming ~${excess:,.0f}/mo frees ${excess * 12:,.0f}/yr."
        elif pct > bench_pct and excess >= 15:
            status = "watch"
            if not meta["essential"]:
                total_trim_opportunity += round(excess * 0.5, 0)
            tip = f"Slightly above the {bench_pct:.0f}% target (~${excess:,.0f}/mo over)."
        else:
            status = "healthy"
            tip = f"Healthy share of take-home pay (within the {bench_pct:.0f}% guideline)."

        categories.append(
            {
                "key": cat_key,
                "label": meta["label"],
                "amount": amt,
                "pct_of_income": pct,
                "benchmark_pct": bench_pct,
                "essential": bool(meta["essential"]),
                "status": status,
                "trim_monthly": excess if status == "over" else 0.0,
                "tip": tip,
            }
        )

    wants_excess_floor = round(max(0.0, wants_total - monthly_income * 0.15), 0) if monthly_income > 0 else 0.0
    potential_save = round(max(total_trim_opportunity, wants_excess_floor if free_cash_flow < monthly_income * 0.2 else 0.0), 0)
    if free_cash_flow < 0:
        potential_save = max(potential_save, round(abs(free_cash_flow), 0))

    # 40-year compound impact at 5.9% real annualized return if potential_save is invested
    r_mo = 0.059 / 12.0
    save_40y_impact = round(potential_save * (((1.0 + r_mo) ** 480 - 1.0) / r_mo), 0) if potential_save > 0 else 0.0

    needs_pct = round((needs_total / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0
    wants_pct = round((wants_total / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0
    savings_rate_pct = round((max(0.0, free_cash_flow) / monthly_income) * 100.0, 1) if monthly_income > 0 else 0.0

    if monthly_income <= 0:
        verdict = {
            "status": "setup",
            "tone": "info",
            "headline": "Enter Your Monthly Income to Audit Spending",
            "detail": "Once we know your monthly take-home pay, we score every category and show exactly how much you can save.",
            "potential_monthly_save": 0.0,
            "save_40y_impact": 0.0,
        }
    elif free_cash_flow < 0:
        verdict = {
            "status": "overspending",
            "tone": "danger",
            "headline": f"Urgent: Spending + Minimums Exceed Income by ${abs(free_cash_flow):,.0f}/mo",
            "detail": (
                f"You need to free up at least ${abs(free_cash_flow):,.0f}/mo to stop going backward. "
                + (f"Start by trimming ${min(potential_save, wants_total):,.0f}/mo from flexible wants ({wants_pct}% of pay)." if wants_total > 0 else "Review housing, auto, or debt refinancing options.")
            ),
            "potential_monthly_save": potential_save,
            "save_40y_impact": save_40y_impact,
        }
    elif savings_rate_pct < 15.0 or potential_save >= 100:
        verdict = {
            "status": "trim_wants",
            "tone": "warn",
            "headline": f"Room to Save More — Trim ~${potential_save:,.0f}/mo",
            "detail": (
                f"After ${total_spending:,.0f} in bills/purchases and ${total_min_payments:,.0f} debt minimums, your leftover savings rate is {savings_rate_pct}%. "
                + (f"Cutting ~${potential_save:,.0f}/mo in non-essential categories invests an extra ${potential_save * 12:,.0f}/yr (~${save_40y_impact:,.0f} in today's $ over 40 yrs)." if potential_save > 0 else "Aim to push leftover cash above 20% of net pay.")
            ),
            "potential_monthly_save": potential_save,
            "save_40y_impact": save_40y_impact,
        }
    else:
        verdict = {
            "status": "healthy",
            "tone": "good",
            "headline": f"Strong Spending Discipline ({savings_rate_pct}% Left to Save & Invest)",
            "detail": (
                f"Essentials (${needs_total:,.0f} / {needs_pct}%) and flexible wants (${wants_total:,.0f} / {wants_pct}%) leave ${free_cash_flow:,.0f}/mo to clear debt or invest."
            ),
            "potential_monthly_save": potential_save,
            "save_40y_impact": save_40y_impact,
        }

    return {
        "total_spending": total_spending,
        "needs_total": round(needs_total, 2),
        "wants_total": round(wants_total, 2),
        "needs_pct": needs_pct,
        "wants_pct": wants_pct,
        "savings_rate_pct": savings_rate_pct,
        "item_count": len(norm_items),
        "categories": categories,
        "items": norm_items,
        "verdict": verdict,
    }
