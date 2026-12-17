"""40-Year Retirement Portfolio & Monte Carlo Simulator for Beginners.

Compares long-term index portfolios (100/0, 90/10, 80/20 stocks/bonds)
over a 40-year horizon using Monte Carlo simulation, showing both
nominal dollars and inflation-adjusted (today's purchasing power) results.
"""

from __future__ import annotations

import argparse
import math
import random
from dataclasses import dataclass


@dataclass(frozen=True)
class PortfolioProfile:
    """Risk/return profile for a diversified index portfolio."""

    name: str
    allocation: str
    # Annualized nominal arithmetic mean return and standard deviation
    annual_return: float
    annual_volatility: float


# Historical-style long-run assumptions for broad low-cost index funds.
# Actual future returns will vary; volatility models year-to-year swings.
PORTFOLIOS: list[PortfolioProfile] = [
    PortfolioProfile(
        name="All-Stock Growth",
        allocation="70% US Stocks / 30% Intl Stocks / 0% Bonds",
        annual_return=0.088,
        annual_volatility=0.165,
    ),
    PortfolioProfile(
        name="Classic 20s (90/10)",
        allocation="63% US Stocks / 27% Intl Stocks / 10% Bonds",
        annual_return=0.084,
        annual_volatility=0.148,
    ),
    PortfolioProfile(
        name="Balanced Growth (80/20)",
        allocation="56% US Stocks / 24% Intl Stocks / 20% Bonds",
        annual_return=0.079,
        annual_volatility=0.132,
    ),
]


def simulate_path(
    initial: float,
    monthly_contribution: float,
    years: int,
    annual_return: float,
    annual_volatility: float,
    inflation_rate: float,
    rng: random.Random,
) -> tuple[float, float]:
    """Simulate one 40-year path with monthly compounding.

    Returns (final_nominal_value, final_real_value_in_todays_dollars).
    """
    months = years * 12
    dt = 1.0 / 12.0
    # Convert arithmetic annual return to geometric drift for log-normal steps
    drift = (annual_return - 0.5 * annual_volatility**2) * dt
    vol_step = annual_volatility * math.sqrt(dt)

    balance = initial
    for _ in range(months):
        shock = rng.gauss(0.0, 1.0)
        monthly_factor = math.exp(drift + vol_step * shock)
        balance = balance * monthly_factor + monthly_contribution

    inflation_factor = (1.0 + inflation_rate) ** years
    return balance, balance / inflation_factor


def percentile(sorted_values: list[float], pct: float) -> float:
    """Return the linear-interpolated percentile (0-100) from sorted values."""
    if not sorted_values:
        return 0.0
    idx = (pct / 100.0) * (len(sorted_values) - 1)
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return sorted_values[lo]
    weight = idx - lo
    return sorted_values[lo] * (1.0 - weight) + sorted_values[hi] * weight


def run_simulation(
    initial: float,
    monthly_contribution: float,
    years: int,
    inflation_rate: float,
    num_runs: int,
    seed: int = 42,
) -> None:
    """Run Monte Carlo simulations across all portfolio profiles and print results."""
    total_contributed = initial + monthly_contribution * years * 12

    print("=" * 78)
    print(f"40-YEAR RETIREMENT PORTFOLIO SIMULATOR ({num_runs:,} Monte Carlo runs)")
    print("=" * 78)
    print(f"Starting balance     : ${initial:,.0f}")
    print(f"Monthly contribution : ${monthly_contribution:,.0f}/mo (${monthly_contribution * 12:,.0f}/yr)")
    print(f"Time horizon         : {years} years")
    print(f"Assumed inflation    : {inflation_rate * 100:.1f}%/yr")
    print(f"Total nominal cash put in : ${total_contributed:,.0f}")
    print("-" * 78)
    print(
        f"{'Portfolio':<24} {'10th % (Bad)':>14} {'Median (50th)':>15} {'90th % (Good)':>15}"
    )
    print("  Values below are in TODAY'S DOLLARS (inflation-adjusted purchasing power)")
    print("-" * 78)

    for idx, portfolio in enumerate(PORTFOLIOS):
        rng = random.Random(seed + idx)
        real_outcomes: list[float] = []
        nominal_outcomes: list[float] = []

        for _ in range(num_runs):
            nom, real = simulate_path(
                initial=initial,
                monthly_contribution=monthly_contribution,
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

        p10 = percentile(real_outcomes, 10)
        p50 = percentile(real_outcomes, 50)
        p90 = percentile(real_outcomes, 90)
        nom_p50 = percentile(nominal_outcomes, 50)

        print(f"{portfolio.name:<24} ${p10:>13,.0f} ${p50:>14,.0f} ${p90:>14,.0f}")
        print(f"  ({portfolio.allocation} | Median nominal: ${nom_p50:,.0f})")

    print("-" * 78)
    print("Note: Educational simulation only, not financial advice.")
    print("      Use --monthly, --initial, --years to test your own numbers.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Simulate 40-year retirement portfolios for a beginner investor."
    )
    parser.add_argument(
        "--initial",
        type=float,
        default=1000.0,
        help="Starting investment in USD (default: 1000)",
    )
    parser.add_argument(
        "--monthly",
        type=float,
        default=500.0,
        help="Monthly contribution in USD (default: 500)",
    )
    parser.add_argument(
        "--years",
        type=int,
        default=40,
        help="Investment horizon in years (default: 40)",
    )
    parser.add_argument(
        "--inflation",
        type=float,
        default=0.025,
        help="Annual inflation rate as decimal (default: 0.025 = 2.5%%)",
    )
    parser.add_argument(
        "--runs",
        type=int,
        default=2000,
        help="Number of Monte Carlo simulations per portfolio (default: 2000)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    run_simulation(
        initial=args.initial,
        monthly_contribution=args.monthly,
        years=args.years,
        inflation_rate=args.inflation,
        num_runs=args.runs,
    )
