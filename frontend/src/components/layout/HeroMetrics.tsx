import type { PlanResponse } from "../../types/planner";
import { fmtCompactUSD, fmtMonths, fmtTargetMonthYear, fmtUSD } from "../../utils/format";
import { TipButton } from "../common/Tooltip";

interface HeroMetricsProps {
  plan: PlanResponse | null;
  targetMix: string;
}

export function HeroMetrics({ plan, targetMix }: HeroMetricsProps) {
  const cf = plan?.cashflow;
  const dp = plan?.debt_plan;
  const cr = plan?.credit;
  const inv = plan?.investing;
  const health = plan?.health;

  const chosenMix = plan?.execution?.target_portfolio || targetMix || "Classic 20s (90/10)";
  const heroPort =
    inv?.portfolios?.find((p) => p.name === chosenMix) || inv?.portfolios?.[1] || inv?.portfolios?.[0];

  const freeCash = cf?.free_cash_flow ?? 0;
  const income = cf?.monthly_income ?? 0;
  const wealthRate = health?.budget_50_30_20?.wealth_pct ?? (income > 0 && freeCash > 0 ? Math.round((freeCash / income) * 100) : 0);

  const utilPct = cr?.utilization_pct ?? null;
  const utilClass =
    utilPct === null ? "" : utilPct <= 10 ? "text-pos" : utilPct <= 30 ? "text-warn" : "text-neg";

  const healthScore = health?.score ?? 0;
  const healthBadgeClass =
    health?.tone === "good" ? "text-pos" : health?.tone === "warn" ? "text-warn" : "text-brand";
  const healthFillColor =
    health?.tone === "good" ? "var(--pos)" : health?.tone === "warn" ? "var(--warn)" : "var(--brand)";

  let savedText = "Ready to invest";
  let savedTone = "text-pos";
  if (dp) {
    if (dp.total_debt <= 0) {
      savedText = "Zero active debt balances";
    } else if (freeCash <= 0 && dp.interest_saved <= 0) {
      savedText = `${fmtMonths(dp.months)} left • Minimums only`;
      savedTone = "text-warn";
    } else {
      savedText = `${fmtMonths(dp.months)} left • Saves ${fmtUSD(dp.interest_saved)}`;
    }
  }

  return (
    <section className="hero-metrics" aria-label="Your Financial Snapshot">
      <div className="hero-card">
        <div className="hero-card-top">
          <span className="hero-label">
            Financial Health
            <TipButton
              tip="Scored 0–100 across 4 equal pillars (25 pts each): monthly surplus, emergency fund runway, debt APR weight & credit utilization, and investing rate."
              ariaLabel="Explain Financial Health Score"
            />
          </span>
          <span className={`hero-badge ${healthBadgeClass}`} id="kpi-health-label">
            {health?.label || "Calculating"}
          </span>
        </div>
        <div className="hero-num num" id="kpi-health-score">
          {health ? `${healthScore} / 100` : "— / 100"}
        </div>
        <div className="hero-meter-track" aria-hidden="true">
          <div
            className="hero-meter-fill"
            style={{ width: `${Math.min(100, Math.max(0, healthScore))}%`, background: healthFillColor }}
          />
        </div>
        <div className="hero-sub" id="kpi-health-boost">
          {health?.next_boost || "Loading next score unlock..."}
        </div>
      </div>

      <div className="hero-card">
        <div className="hero-card-top">
          <span className="hero-label">
            Leftover Cash
            <TipButton
              tip="Money left over every month after paying living expenses and minimum debt payments. This fuels extra debt payoff and investing."
              ariaLabel="Explain leftover cash"
            />
          </span>
          <span className={`hero-badge num ${wealthRate >= 20 ? "text-pos" : wealthRate >= 10 ? "text-warn" : ""}`}>
            {wealthRate}% wealth rate
          </span>
        </div>
        <div className={`hero-num num ${freeCash > 0 ? "text-pos" : "text-neg"}`} id="kpi-free">
          {fmtUSD(freeCash)}/mo
        </div>
        <div className="hero-sub num" id="kpi-cashflow-sub">
          Income {fmtUSD(income)} − Bills &amp; Min{" "}
          {fmtUSD((cf?.monthly_expenses ?? 0) + (cf?.total_min_payments ?? 0))}
        </div>
      </div>

      <div className="hero-card">
        <div className="hero-card-top">
          <span className="hero-label">Projected Debt-Free</span>
          <span className={`hero-badge num ${utilClass}`} id="kpi-util-badge">
            {utilPct === null ? "Util: N/A" : `Card Util: ${utilPct}%`}
          </span>
        </div>
        <div className="hero-num num" id="kpi-debt-months">
          {dp && dp.months > 0 ? fmtTargetMonthYear(dp.months) : dp ? "Debt-Free" : "0 mo"}
        </div>
        <div className={`hero-sub num ${savedTone}`} id="kpi-interest-saved">
          {savedText}
        </div>
      </div>

      <div className="hero-card hero-card-accent">
        <div className="hero-card-top">
          <span className="hero-label">
            Retirement Outlook
            <TipButton
              tip="Median expected portfolio value in today's purchasing power for your chosen mix, plus the estimated 4% safe monthly paycheck it could fund."
              ariaLabel="Explain retirement outlook"
            />
          </span>
          {inv?.safe_monthly_real ? (
            <span className="hero-badge text-pos num">~{fmtUSD(inv.safe_monthly_real)}/mo</span>
          ) : null}
        </div>
        <div className="hero-num num" id="kpi-wealth-hero">
          {heroPort ? fmtCompactUSD(heroPort.p50_real) : "$0"}
        </div>
        <div className="hero-sub num" id="kpi-wealth-sub">
          {inv && inv.switch_month > 0 && inv.phase2_monthly > inv.phase1_monthly
            ? `${inv.years}Y ${heroPort?.name || "Plan"} • ${fmtUSD(inv.phase1_monthly)} → ${fmtUSD(inv.phase2_monthly)}/mo`
            : inv
              ? `${inv.years}Y ${heroPort?.name || "Plan"} • ${fmtUSD(inv.phase1_monthly)}/mo in today's $`
              : "Today's purchasing power"}
        </div>
      </div>
    </section>
  );
}
