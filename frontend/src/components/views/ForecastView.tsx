import { useState } from "react";
import type { DollarsMode, LearnView, PlanResponse } from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";
import { GLOSSARY_ITEMS, HOW_TO_INVEST_STEPS, PORTFOLIO_PLAIN_INFO } from "../../data/presets";
import { fmtUSD } from "../../utils/format";
import { TipButton } from "../common/Tooltip";
import { WealthFanChart } from "../charts/WealthFanChart";

interface ForecastViewProps {
  active: boolean;
  plan: PlanResponse | null;
  targetMix: string;
  palette: ChartPalette;
}

export function ForecastView({ active, plan, targetMix, palette }: ForecastViewProps) {
  const [dollarsMode, setDollarsMode] = useState<DollarsMode>("real");
  const [learnView, setLearnView] = useState<LearnView>("howto");
  const [glossaryQuery, setGlossaryQuery] = useState("");
  const [hoverReadout, setHoverReadout] = useState<string | null>(null);

  const inv = plan?.investing;
  const chosenMix = plan?.execution?.target_portfolio || targetMix || "Classic 20s (90/10)";
  const isNominal = dollarsMode === "nominal";
  const contribVal = inv
    ? isNominal
      ? inv.total_contributed_nominal ?? inv.total_contributed
      : inv.total_contributed
    : 0;
  const years = inv?.years ?? 40;
  const modeTag = isNominal ? "Future $" : "Today's $";
  const safeMonthly = inv ? (isNominal ? inv.safe_monthly_nominal : inv.safe_monthly_real) ?? 0 : 0;
  const milestones = inv?.milestones || [];
  const waiting = inv?.cost_of_waiting || [];
  const feeComp = inv?.fee_comparison;
  const waitNow = waiting.find((w) => w.delay_years === 0);
  const wait10 = waiting.find((w) => w.delay_years === 10);
  const nowVal = waitNow ? (isNominal ? waitNow.final_nominal : waitNow.final_real) : 0;
  const wait10Val = wait10 ? (isNominal ? wait10.final_nominal : wait10.final_real) : 0;
  const delayCost10 = Math.max(0, nowVal - wait10Val);
  const feeSaved = feeComp ? (isNominal ? feeComp.fee_savings_nominal : feeComp.fee_savings_real) : 0;

  const filteredGlossary = GLOSSARY_ITEMS.filter((g) => {
    const q = glossaryQuery.trim().toLowerCase();
    return !q || g.term.toLowerCase().includes(q) || g.def.toLowerCase().includes(q) || g.cat.toLowerCase().includes(q);
  });

  return (
    <section className={`app-view ${active ? "is-active" : ""}`} id="view-forecast" role="tabpanel">
      <div className="single-stack">
        <section className="surface">
          <div className="surface-head">
            <div>
              <h2 id="projection-heading">
                {years}-Year Wealth Projection ({isNominal ? "Future Nominal" : "Today's"} Dollars)
              </h2>
              <p className="subcopy num" id="projection-sub">
                {years}-year outlook • 800 simulated market futures • Chart matches table in{" "}
                {isNominal ? "future nominal" : "today's"} dollars
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <div className="segmented-control" id="wealth-dollars-tabs" role="tablist">
                {(
                  [
                    ["real", "Today's $"],
                    ["nominal", "Future $"],
                  ] as const
                ).map(([mode, label]) => {
                  const sel = dollarsMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={sel}
                      data-dollars-mode={mode}
                      className={`seg-btn ${sel ? "is-active" : ""}`}
                      onClick={() => {
                        setDollarsMode(mode);
                        setHoverReadout(null);
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <span className="soft-pill num" id="total-contributed-tag">
                Total Contributed ({modeTag}): {fmtUSD(contribVal)}
              </span>
            </div>
          </div>

          <div className="chart-surface">
            <div className="chart-hover-readout num" id="wealth-hover-readout">
              {hoverReadout ?? `Hover or drag across the chart to inspect wealth (${modeTag})`}
            </div>
            <WealthFanChart
              portfolios={inv?.portfolios || []}
              totalYears={years}
              selectedMixName={chosenMix}
              dollarsMode={dollarsMode}
              palette={palette}
              onHoverText={setHoverReadout}
            />
            <div className="chart-legend" id="wealth-chart-legend">
              <span>
                <i className="swatch s1" />
                All-Stock (100/0)
              </span>
              <span>
                <i className="swatch s2" />
                Classic 20s (90/10)
              </span>
              <span>
                <i className="swatch s3" />
                Balanced (80/20)
              </span>
              <span>
                <i className="swatch s-band" />
                Typical 10th–90th Range
              </span>
            </div>
          </div>

          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Portfolio Mix</th>
                  <th>
                    Unlucky Market (10th){" "}
                    <TipButton
                      tip="90% of simulated histories ended higher than this."
                      ariaLabel="Explain 10th Percentile"
                    />
                  </th>
                  <th id="wealth-median-col-hdr">
                    Typical Outcome (Median){" "}
                    <TipButton
                      tip="Middle simulated outcome shown in your selected currency basis (Today's purchasing power vs future nominal dollars)."
                      ariaLabel="Explain Median"
                    />
                  </th>
                  <th>
                    Strong Market (90th){" "}
                    <TipButton
                      tip="Top 10% strongest market histories."
                      ariaLabel="Explain 90th Percentile"
                    />
                  </th>
                </tr>
              </thead>
              <tbody id="portfolio-table-body">
                {(inv?.portfolios || []).map((p) => {
                  const isActive = p.name === chosenMix;
                  const p10Val = isNominal ? p.p10_nominal ?? p.p10_real : p.p10_real;
                  const p50Val = isNominal ? p.p50_nominal : p.p50_real;
                  const p90Val = isNominal ? p.p90_nominal ?? p.p90_real : p.p90_real;
                  const medianSub = isNominal
                    ? `Today's $: ${fmtUSD(p.p50_real)}`
                    : `Future $: ${fmtUSD(p.p50_nominal)}`;
                  return (
                    <tr key={p.name} className={isActive ? "row-selected" : ""}>
                      <td>
                        <strong>
                          {p.name}
                          {isActive ? " ★" : ""}
                        </strong>
                        <br />
                        <span className="muted small">{PORTFOLIO_PLAIN_INFO[p.name] || p.allocation}</span>
                      </td>
                      <td>{fmtUSD(p10Val)}</td>
                      <td>
                        <strong className="text-pos">
                          {fmtUSD(p50Val)}{" "}
                          <span className="muted small" style={{ display: "block" }}>
                            {medianSub}
                          </span>
                        </strong>
                      </td>
                      <td>{fmtUSD(p90Val)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {inv && (safeMonthly > 0 || milestones.length > 0) && (
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Retirement Income, Delay Cost &amp; Decade Milestones ({modeTag})</h2>
                <p className="subcopy">
                  Translating your {years}-year projection for {chosenMix} into concrete monthly income and compounding
                  checkpoints.
                </p>
              </div>
            </div>

            <div className="lifestyle-strip num" style={{ marginBottom: 16 }}>
              <div className="lifestyle-card">
                <span className="hero-label">4% Safe Retirement Paycheck</span>
                <div className="hero-num text-pos" style={{ marginTop: 4 }}>
                  ~{fmtUSD(safeMonthly)}/mo
                </div>
                <div className="hero-sub">
                  ~{fmtUSD(safeMonthly * 12)}/yr sustainable withdrawal ({modeTag})
                </div>
              </div>
              <div className="lifestyle-card">
                <span className="hero-label">Cost of Waiting 10 Years</span>
                <div className="hero-num text-neg" style={{ marginTop: 4 }}>
                  −{fmtUSD(delayCost10)}
                </div>
                <div className="hero-sub">
                  Lost wealth if you delay investing by 10 years ({modeTag})
                </div>
              </div>
              <div className="lifestyle-card">
                <span className="hero-label">0.05% vs 0.75% Fee Savings</span>
                <div className="hero-num text-pos" style={{ marginTop: 4 }}>
                  +{fmtUSD(feeSaved)}
                </div>
                <div className="hero-sub">Extra retirement wealth kept with low-fee ETFs ({modeTag})</div>
              </div>
            </div>

            {waiting.length > 0 && (
              <div className="delay-grid num" style={{ marginBottom: 16 }}>
                {waiting.map((w) => {
                  const val = isNominal ? w.final_nominal : w.final_real;
                  const diff = Math.max(0, nowVal - val);
                  return (
                    <div key={w.delay_years} className={`delay-card ${w.delay_years === 0 ? "is-now" : ""}`}>
                      <span className="small muted">
                        {w.delay_years === 0 ? "Start Today" : `Wait ${w.delay_years} Years to Start`}
                      </span>
                      <strong style={{ fontSize: 17 }}>{fmtUSD(val)}</strong>
                      <span className="small muted">
                        {w.delay_years === 0 ? "Baseline full compounding runway" : `−${fmtUSD(diff)} vs starting today`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {milestones.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Checkpoint</th>
                      <th>Your Out-of-Pocket ({modeTag})</th>
                      <th>Projected Total ({modeTag})</th>
                      <th>Compound Market Growth</th>
                    </tr>
                  </thead>
                  <tbody id="milestones-table-body">
                    {milestones.map((m) => {
                      const contrib = isNominal ? m.contributed_nominal : m.contributed_real;
                      const bal = isNominal ? m.balance_nominal : m.balance_real;
                      const growth = Math.max(0, bal - contrib);
                      const growthShare = bal > 0 ? Math.round((growth / bal) * 100) : 0;
                      return (
                        <tr key={m.year}>
                          <td>
                            <strong>Year {m.year}</strong>
                          </td>
                          <td>{fmtUSD(contrib)}</td>
                          <td>
                            <strong>{fmtUSD(bal)}</strong>
                          </td>
                          <td className="text-pos">
                            +{fmtUSD(growth)} <span className="muted small">({growthShare}% of total)</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <section className="surface">
          <div className="surface-head">
            <div>
              <h2>Investing Guide &amp; Plain-English Terms</h2>
              <p className="subcopy">Learn what every account, fund, and metric means before investing.</p>
            </div>
            <div className="segmented-control" id="learn-filter-tabs" role="tablist">
              {(
                [
                  ["howto", "How to Start (4 Steps)"],
                  ["glossary", "Terms Explained"],
                ] as const
              ).map(([view, label]) => {
                const sel = learnView === view;
                return (
                  <button
                    key={view}
                    type="button"
                    role="tab"
                    aria-selected={sel}
                    data-learn-view={view}
                    className={`seg-btn ${sel ? "is-active" : ""}`}
                    onClick={() => setLearnView(view)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div id="learn-content">
            {learnView === "howto" ? (
              <div className="learn-grid">
                {HOW_TO_INVEST_STEPS.map((s) => (
                  <div key={s.badge} className="learn-card">
                    <span className="learn-step-num">{s.badge}</span>
                    <h4>{s.title}</h4>
                    <p>{s.body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="glossary-search">
                  <input
                    type="text"
                    id="glossary-filter-input"
                    aria-label="Search investing glossary"
                    placeholder="Search terms (e.g., APR, Roth IRA, Sharpe, VTI, Real $)..."
                    value={glossaryQuery}
                    onChange={(e) => setGlossaryQuery(e.target.value)}
                  />
                </div>
                <div className="glossary-list" id="glossary-list">
                  {filteredGlossary.length ? (
                    filteredGlossary.map((g) => (
                      <div key={g.term} className="glossary-row">
                        <div className="glossary-head">
                          <span className="glossary-term">{g.term}</span>
                          <span className="glossary-cat">{g.cat}</span>
                        </div>
                        <div className="glossary-def">{g.def}</div>
                      </div>
                    ))
                  ) : (
                    <div className="empty-state">No matching terms found.</div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
