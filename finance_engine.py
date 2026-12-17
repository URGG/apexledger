"""Personal finance, multi-earner cash flow, credit analysis, and debt payoff engine."""

from __future__ import annotations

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
    total_card_balance = sum(max(0.0, d.balance) for d in cards)
    cards_with_limits = [d for d in cards if d.credit_limit > 0]
    total_limit = sum(d.credit_limit for d in cards_with_limits)
    measured_balance = sum(max(0.0, d.balance) for d in cards_with_limits)

    utilization_pct = (measured_balance / total_limit * 100.0) if total_limit > 0 else None
    to_under_30 = max(0.0, measured_balance - total_limit * 0.29) if total_limit > 0 else 0.0
    to_under_10 = max(0.0, measured_balance - total_limit * 0.09) if total_limit > 0 else 0.0

    return {
        "card_count": len(cards),
        "total_card_balance": round(total_card_balance, 2),
        "total_credit_limit": round(total_limit, 2),
        "utilization_pct": round(utilization_pct, 1) if utilization_pct is not None else None,
        "paydown_for_30_pct": round(to_under_30, 0),
        "paydown_for_10_pct": round(to_under_10, 0),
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

    # Check if positive monthly interest exceeds/equals minimum payment (negative/zero amortization)
    underfunded = [
        d["name"]
        for d in active_debts
        if (d["balance"] * (d["apr"] / 100.0 / 12.0)) > 0.0
        and d["min_payment"] <= (d["balance"] * (d["apr"] / 100.0 / 12.0))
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
                    d["balance"] = 0.0
                    d["payoff_month"] = month
                    payoff_order.append(
                        {
                            "name": d["name"],
                            "category": d["category"],
                            "apr": d["apr"],
                            "payoff_month": month,
                            "interest_paid": round(d["interest_paid"], 2),
                        }
                    )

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
                    d["balance"] = 0.0
                    d["payoff_month"] = month
                    payoff_order.append(
                        {
                            "name": d["name"],
                            "category": d["category"],
                            "apr": d["apr"],
                            "payoff_month": month,
                            "interest_paid": round(d["interest_paid"], 2),
                        }
                    )

            total_bal = sum(d["balance"] for d in items)
            if month <= 12 or month % 3 == 0 or total_bal <= 0.01 or month == max_months:
                timeline.append({"month": month, "remaining_balance": round(total_bal, 2)})

        # Include any balances still unpaid at horizon so UI never claims user is debt-free
        for d in items:
            if d["balance"] > 0.01:
                hit_cap = True
                payoff_order.append(
                    {
                        "name": d["name"],
                        "category": d["category"],
                        "apr": d["apr"],
                        "payoff_month": None,
                        "remaining_balance": round(d["balance"], 2),
                        "interest_paid": round(d["interest_paid"], 2),
                    }
                )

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
        active_syms = [s for s, w in weights.items() if w > 0]
        allocated_sum = 0.0
        for idx, sym in enumerate(active_syms):
            w = weights[sym]
            if idx == len(active_syms) - 1:
                dollars = round(max(0.0, budget_r - allocated_sum), 2)
            else:
                dollars = min(round(budget_r * w, 2), round(max(0.0, budget_r - allocated_sum), 2))
                allocated_sum = round(allocated_sum + dollars, 2)
            px = prices.get(sym)
            shares = round(dollars / px, 4) if (px and px > 0) else None
            orders.append(
                {
                    "symbol": sym,
                    "name": meta_names[sym],
                    "weight_pct": round(w * 100.0, 1),
                    "dollars": dollars,
                    "live_price": px,
                    "est_shares": shares,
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
    total_deficit = sum(deficits.values())

    buys: dict[str, float] = {s: 0.0 for s in syms}
    if deposit > 0:
        if total_deficit > 1e-6:
            alloc_syms = [s for s in syms if deficits[s] > 0]
            allocated = 0.0
            for idx, s in enumerate(alloc_syms):
                if idx == len(alloc_syms) - 1:
                    buys[s] = round(max(0.0, deposit - allocated), 2)
                else:
                    b = min(
                        round(deposit * (deficits[s] / total_deficit), 2),
                        round(max(0.0, deposit - allocated), 2),
                    )
                    buys[s] = b
                    allocated = round(allocated + b, 2)
        else:
            alloc_syms = [s for s in syms if weights[s] > 0]
            allocated = 0.0
            for idx, s in enumerate(alloc_syms):
                if idx == len(alloc_syms) - 1:
                    buys[s] = round(max(0.0, deposit - allocated), 2)
                else:
                    b = min(
                        round(deposit * weights[s], 2),
                        round(max(0.0, deposit - allocated), 2),
                    )
                    buys[s] = b
                    allocated = round(allocated + b, 2)

    rows = []
    for s in syms:
        post_val = cur[s] + buys[s]
        rows.append(
            {
                "symbol": s,
                "current_dollars": round(cur[s], 2),
                "current_pct": round((cur[s] / cur_total * 100.0) if cur_total > 0 else 0.0, 1),
                "target_pct": round(weights[s] * 100.0, 1),
                "buy_dollars": buys[s],
                "post_pct": round((post_val / future_total) * 100.0, 1),
            }
        )

    return {
        "current_total": round(cur_total, 2),
        "future_total": round(future_total, 2),
        "rows": rows,
     }
