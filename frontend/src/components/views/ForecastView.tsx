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
