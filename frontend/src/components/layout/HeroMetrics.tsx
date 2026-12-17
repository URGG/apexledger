import type { PlanResponse } from "../../types/planner";
import { fmtCompactUSD, fmtMonths, fmtUSD } from "../../utils/format";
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
  const chosenMix = plan?.execution?.target_portfolio || targetMix || "Classic 20s (90/10)";
  const heroPort =
    inv?.portfolios?.find((p) => p.name === chosenMix) || inv?.portfolios?.[1] || inv?.portfolios?.[0];

  const freeCash = cf?.free_cash_flow ?? 0;
  const utilPct = cr?.utilization_pct ?? null;
  const utilClass =
    utilPct === null ? "" : utilPct <= 10 ? "text-pos" : utilPct <= 30 ? "text-warn" : "text-neg";

  let savedText = "Ready to invest";
  let savedTone = "text-pos";
  if (dp) {
    if (dp.total_debt <= 0) {
      savedText = "Zero active debt";
    } else if (freeCash <= 0 && dp.interest_saved <= 0) {
      savedText = "Minimums only ($0 extra free cash)";
      savedTone = "text-warn";
    } else {
      savedText = `Saves ${fmtUSD(dp.interest_saved)} vs. minimums`;
    }
  }

  return (
    <section className="hero-metrics" aria-label="Your Financial Snapshot">
      <div className="hero-card">
        <div className="hero-card-top">
          <span className="hero-label">Monthly Leftover Cash</span>
          <TipButton
            tip="Money left over every month after paying living expenses and minimum debt payments. This is the fuel that pays off debt fast and builds wealth."
            ariaLabel="Explain leftover cash"
          />
        </div>
        <div className={`hero-num num ${freeCash > 0 ? "text-pos" : "text-neg"}`} id="kpi-free">
          {fmtUSD(freeCash)}/mo
        </div>
        <div className="hero-sub num" id="kpi-cashflow-sub">
          Income {fmtUSD(cf?.monthly_income ?? 0)} − Bills &amp; Min{" "}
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
          {dp && dp.months > 0 ? fmtMonths(dp.months) : dp ? "Debt-Free" : "0 mo"}
        </div>
        <div className={`hero-sub num ${savedTone}`} id="kpi-interest-saved">
          {savedText}
        </div>
      </div>

      <div className="hero-card hero-card-accent">
        <div className="hero-card-top">
          <span className="hero-label">Retirement Outlook</span>
          <TipButton
            tip="Median expected portfolio value in today's purchasing power for your selected mix, assuming freed debt cash rolls into investing."
            ariaLabel="Explain 40-year outlook"
          />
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
