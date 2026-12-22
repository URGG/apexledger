import { useEffect, useRef, useState } from "react";
import type { MarketPayload, PredictOutlookResponse } from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";
import { ETF_XRAY_INFO } from "../../data/presets";
import { aiSignalMeta, fmtUSD, fmtUSDExact } from "../../utils/format";
import { TipButton } from "../common/Tooltip";
import { EtfPriceChart } from "../charts/EtfPriceChart";
import { BacktestRaceChart } from "../charts/BacktestRaceChart";
import { PredictFanChart } from "../charts/PredictFanChart";
import { Sparkline } from "../charts/Sparkline";

interface MarketsViewProps {
  active: boolean;
  marketPayload: MarketPayload | null;
  statusMessage: string;
  loading: boolean;
  autoLive: boolean;
  marketState: string;
  lastQuoteTime: string | null;
  selectedSymbol: string;
  timeframe: string;
  palette: ChartPalette;
  onSelectSymbol: (sym: string) => void;
  onTimeframeChange: (tf: string) => void;
  onToggleAutoLive: () => void;
  onRefresh: () => void;
  onRunPredict: (symbol: string, horizonWeeks: number, amount: number) => Promise<PredictOutlookResponse>;
}

const QUICK_PREDICT_SYMS = ["VTI", "QQQ", "VXUS", "BND", "SPY", "AAPL", "MSFT", "NVDA"];
const HORIZON_OPTIONS = [
  { weeks: 4, label: "1M" },
  { weeks: 13, label: "3M" },
  { weeks: 26, label: "6M" },
  { weeks: 52, label: "1Y" },
] as const;

export function MarketsView({
  active,
  marketPayload,
  statusMessage,
  loading,
  autoLive,
  marketState,
  lastQuoteTime,
  selectedSymbol,
  timeframe,
  palette,
  onSelectSymbol,
  onTimeframeChange,
  onToggleAutoLive,
  onRefresh,
  onRunPredict,
}: MarketsViewProps) {
  const chartSectionRef = useRef<HTMLDivElement>(null);
  const [predSym, setPredSym] = useState("VTI");
  const [predHorizon, setPredHorizon] = useState(13);
  const [predAmount, setPredAmount] = useState(10000);
  const [predResult, setPredResult] = useState<PredictOutlookResponse | null>(null);
  const [predLoading, setPredLoading] = useState(false);
  const [predError, setPredError] = useState<string | null>(null);
  const predBootedRef = useRef(false);

  const executePredict = async (sym = predSym, horizon = predHorizon, amt = predAmount) => {
    const cleaned = sym.trim().toUpperCase();
    if (!cleaned) return;
    setPredLoading(true);
    setPredError(null);
    try {
      const res = await onRunPredict(cleaned, horizon, amt);
      setPredResult(res);
    } catch (err) {
      setPredError(err instanceof Error ? err.message : "Prediction failed.");
    } finally {
      setPredLoading(false);
    }
  };

  useEffect(() => {
    if (active && !predBootedRef.current && marketPayload?.assets?.VTI) {
      predBootedRef.current = true;
      executePredict("VTI", 13, 10000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, marketPayload]);

  const assets = marketPayload?.assets || {};
  const assetList = Object.values(assets);
  const nn = marketPayload?.nn;
  const backtests = marketPayload?.portfolio_backtests || [];

  const nnBySym: Record<string, NonNullable<NonNullable<MarketPayload["nn"]>["rankings"]>[number]> = {};
  (nn?.rankings || []).forEach((r) => {
    nnBySym[r.symbol] = r;
  });

  const activeAsset = assets[selectedSymbol] || assetList[0] || null;
  const activeNn = activeAsset ? nnBySym[activeAsset.symbol] : undefined;

  const marketStateLabel =
    marketState === "REGULAR"
      ? "Market Open • Live"
      : marketState === "PRE"
        ? "Pre-Market • Live"
        : marketState === "POST"
          ? "After Hours • Live"
          : "Market Closed • Last Close";
  const isSessionLive = marketState === "REGULAR" || marketState === "PRE" || marketState === "POST";

  return (
    <section className={`app-view ${active ? "is-active" : ""}`} id="view-markets" role="tabpanel">
      <div className="market-banner">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className={`live-status-pill ${isSessionLive ? "is-live" : ""}`} id="market-session-badge">
            <span className={`live-dot ${isSessionLive ? "is-pulsing" : ""}`} />
            {marketStateLabel}
          </span>
          <span className="subcopy num" id="market-status-text" aria-live="polite" style={{ margin: 0 }}>
            {lastQuoteTime ? `Quotes synced ${lastQuoteTime}` : statusMessage}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            id="toggle-auto-live-btn"
            className={autoLive ? "primary-soft-btn" : "soft-btn"}
            onClick={onToggleAutoLive}
          >
            {autoLive ? "Auto-Live: ON (20s)" : "Auto-Live: OFF"}
          </button>
          <button
            type="button"
            id="refresh-market-btn"
            className="soft-btn"
            disabled={loading}
            onClick={onRefresh}
          >
            {loading ? "Refreshing..." : "Refresh Live Quotes"}
          </button>
        </div>
      </div>

      <div className="split-layout">
        <div className="col-stack">
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Core Index Funds &amp; ETFs</h2>
                <p className="subcopy">Tap any fund to view its live chart, intraday move, and model drivers.</p>
              </div>
            </div>
            <div id="watchlist-container" className="watchlist-grid">
              {!assetList.length ? (
                <div className="empty-state">Unable to load ETF quotes while offline.</div>
              ) : (
                assetList.map((a) => {
                  const dayPct = a.day_change_pct ?? null;
                  const ret1y = a.metrics?.ret_1y ?? null;
                  const displayPct = dayPct !== null && timeframe === "1d" ? dayPct : ret1y;
                  const isUp = (displayPct ?? 0) >= 0;
                  const nnInfo = nnBySym[a.symbol];
                  return (
                    <button
                      key={a.symbol}
                      type="button"
                      className={`watch-card ${a.symbol === selectedSymbol ? "is-selected" : ""}`}
                      onClick={() => onSelectSymbol(a.symbol)}
                    >
                      <div>
                        <span className="watch-sym">{a.symbol}</span>
                        <span className="watch-role">
                          {a.role}
                          {nnInfo ? ` • AI ${nnInfo.nn_score}` : ""}
                        </span>
                      </div>
                      <Sparkline points={a.points} isUp={isUp} palette={palette} />
                      <div className="watch-price-col num">
                        <span className="watch-price">{fmtUSDExact(a.latest_price)}</span>
                        <span className={`watch-ret ${(dayPct ?? ret1y ?? 0) >= 0 ? "text-pos" : "text-neg"}`}>
                          {dayPct !== null
                            ? `${dayPct >= 0 ? "+" : ""}${dayPct}% today`
                            : ret1y !== null
                              ? `${ret1y >= 0 ? "+" : ""}${ret1y}% 1Y`
                              : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {activeAsset && ETF_XRAY_INFO[activeAsset.symbol] && (
            <section className="surface">
              <div className="surface-head">
                <div>
                  <h2>ETF X-Ray: Inside {activeAsset.symbol}</h2>
                  <p className="subcopy">{ETF_XRAY_INFO[activeAsset.symbol].plainSummary}</p>
                </div>
                <span className="pill num">Fee: {activeAsset.expense}</span>
              </div>
              <div className="xray-grid">
                <div className="xray-cell">
                  <span>Diversification</span>
                  <strong>{ETF_XRAY_INFO[activeAsset.symbol].holdingsCount}</strong>
                </div>
                <div className="xray-cell">
                  <span>Top Sectors / Mix</span>
                  <strong>{ETF_XRAY_INFO[activeAsset.symbol].topSectors}</strong>
                </div>
              </div>
              <p className="subcopy" style={{ marginTop: 10 }}>
                <strong>Portfolio Fit:</strong> {ETF_XRAY_INFO[activeAsset.symbol].bestFor}
              </p>

              {activeNn?.top_drivers && activeNn.top_drivers.length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--hairline)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    <strong style={{ fontSize: 12.5 }}>Why AI Scored {activeAsset.symbol} ({activeNn.nn_score})</strong>
                    {activeNn.regime && <span className="pill">{activeNn.regime.label}</span>}
                  </div>
                  <div className="driver-mini-list">
                    {activeNn.top_drivers.map((d) => (
                      <div key={d.feature} className="driver-mini-row">
                        <span>
                          {d.feature} <span className="muted num">({d.raw_display})</span>
                        </span>
                        <span className={`signal-badge ${d.effect === "bullish" ? "tone-pos" : "tone-warn"}`}>
                          {d.effect === "bullish" ? "Tailwind" : "Headwind"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <div className="col-stack">
          <div ref={chartSectionRef}>
            <EtfPriceChart
              asset={activeAsset}
              timeframe={timeframe}
              onTimeframeChange={onTimeframeChange}
              palette={palette}
            />
          </div>

          <section className="surface" id="predict-lab-card">
            <div className="surface-head">
              <div>
                <h2>Predictive Model Simulator (Walk-Forward MLP)</h2>
                <p className="subcopy">
                  Run a purged walk-forward neural network forecast on any US stock or ETF with out-of-sample calibrated
                  uncertainty bands &amp; historical pattern analogs.
                </p>
              </div>
              {predResult && (
                <span className="pill num" id="pred-oos-pill">
                  OOS Hit Rate: {predResult.validation.oos_directional_accuracy_pct}%
                </span>
              )}
            </div>

            <div className="pred-controls">
              <label style={{ minWidth: 110, flex: "1 1 110px" }}>
                Ticker Symbol
                <input
                  type="text"
                  id="pred-symbol-input"
                  value={predSym}
                  maxLength={10}
                  placeholder="VTI, QQQ, AAPL..."
                  onChange={(e) => setPredSym(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") executePredict(predSym, predHorizon, predAmount);
                  }}
                />
              </label>

              <div>
                <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 5 }}>
                  Forecast Horizon
                </span>
                <div className="segmented-control" id="pred-horizon-tabs" role="tablist">
                  {HORIZON_OPTIONS.map((h) => (
                    <button
                      key={h.weeks}
                      type="button"
                      role="tab"
                      aria-selected={predHorizon === h.weeks}
                      data-horizon={h.weeks}
                      className={`seg-btn ${predHorizon === h.weeks ? "is-active" : ""}`}
                      onClick={() => {
                        setPredHorizon(h.weeks);
                        executePredict(predSym, h.weeks, predAmount);
                      }}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <label style={{ minWidth: 120, flex: "1 1 120px" }}>
                Test Amount ($)
                <input
                  type="number"
                  id="pred-amount-input"
                  min={100}
                  step={500}
                  value={predAmount}
                  onChange={(e) => setPredAmount(Math.max(100, Number(e.target.value || 10000)))}
                />
              </label>

              <button
                type="button"
                id="run-predict-btn"
                className="btn-primary"
                style={{ alignSelf: "end", height: 34 }}
                disabled={predLoading}
                onClick={() => executePredict(predSym, predHorizon, predAmount)}
              >
                {predLoading ? "Training..." : "Run Prediction"}
              </button>
            </div>

            <div className="pred-chips">
              {QUICK_PREDICT_SYMS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  className={`pred-chip ${predSym === sym ? "is-active" : ""}`}
                  onClick={() => {
                    setPredSym(sym);
                    executePredict(sym, predHorizon, predAmount);
                  }}
                >
                  {sym}
                </button>
              ))}
            </div>

            {predError && (
              <div className="auth-msg is-error" style={{ marginTop: 10 }}>
                {predError}
              </div>
            )}

            {predResult && (
              <div id="predict-output" style={{ marginTop: 14 }}>
                <div className="pred-meta-bar">
                  <div>
                    <strong style={{ fontSize: 15 }}>
                      {predResult.symbol} — {predResult.name}
                    </strong>{" "}
                    <span className="muted small num">(${predResult.latest_price.toFixed(2)})</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="signal-badge tone-brand">{predResult.regime.label}</span>
                    <span className="nn-score-pill">AI Signal {predResult.nn_score}</span>
                  </div>
                </div>

                <div className="pred-summary-grid num">
                  <div className="pred-scenario-card">
                    <span className="muted small">Bear Case (10th %ile)</span>
                    <strong className="text-neg" style={{ fontSize: 17 }}>
                      {predResult.prediction.bear_ret_pct >= 0 ? "+" : ""}
                      {predResult.prediction.bear_ret_pct}%
                    </strong>
                    <span className="small muted">{fmtUSD(predResult.prediction.bear_val)}</span>
                  </div>
                  <div className="pred-scenario-card is-base">
                    <span className="muted small">MLP Base Forecast ({predResult.horizon_label})</span>
                    <strong className={predResult.prediction.base_ret_pct >= 0 ? "text-pos" : "text-neg"} style={{ fontSize: 18 }}>
                      {predResult.prediction.base_ret_pct >= 0 ? "+" : ""}
                      {predResult.prediction.base_ret_pct}%
                    </strong>
                    <strong className="small">{fmtUSD(predResult.prediction.base_val)}</strong>
                  </div>
                  <div className="pred-scenario-card">
                    <span className="muted small">Bull Case (90th %ile)</span>
                    <strong className="text-pos" style={{ fontSize: 17 }}>
                      {predResult.prediction.bull_ret_pct >= 0 ? "+" : ""}
                      {predResult.prediction.bull_ret_pct}%
                    </strong>
                    <span className="small muted">{fmtUSD(predResult.prediction.bull_val)}</span>
                  </div>
                </div>

                <PredictFanChart result={predResult} palette={palette} />

                <div className="pred-split">
                  <div>
                    <strong style={{ display: "block", fontSize: 12.5, marginBottom: 8 }}>
                      Top Model Drivers (Gradient Attribution)
                    </strong>
                    <div className="driver-list">
                      {predResult.top_drivers.map((d) => {
                        const width = Math.min(100, Math.max(14, Math.round(Math.abs(d.impact) * 140)));
                        return (
                          <div key={d.feature} className="driver-row">
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                              <span>
                                {d.feature} <span className="muted num">({d.raw_display})</span>
                              </span>
                              <strong className={d.effect === "bullish" ? "text-pos" : "text-warn"}>
                                {d.effect === "bullish" ? "+ Bullish" : "− Caution"}
                              </strong>
                            </div>
                            <div className="driver-bar-track">
                              <div
                                className="driver-bar-fill"
                                style={{
                                  width: `${width}%`,
                                  background: d.effect === "bullish" ? "var(--pos)" : "var(--warn)",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <strong style={{ display: "block", fontSize: 12.5, marginBottom: 8 }}>
                      Historical Similar Setups &amp; 10Y Stress Test
                    </strong>
                    <div className="driver-list">
                      {predResult.analogs.map((a) => (
                        <div key={a.date} className="analog-row num">
                          <span>
                            <strong>{a.date}</strong>{" "}
                            <span className="muted small">({a.similarity_pct}% pattern match)</span>
                          </span>
                          <span className={a.subsequent_ret_pct >= 0 ? "text-pos" : "text-neg"}>
                            <strong>
                              {a.subsequent_ret_pct >= 0 ? "+" : ""}
                              {a.subsequent_ret_pct}%
                            </strong>{" "}
                            <span className="muted small">({fmtUSD(a.projected_val)})</span>
                          </span>
                        </div>
                      ))}
                      <div className="stress-grid num">
                        {predResult.stress_scenarios.map((s) => (
                          <div key={s.label} className="stress-pill">
                            <span className="muted" style={{ fontSize: 10.5 }}>{s.label}</span>
                            <strong className={s.ret_pct >= 0 ? "text-pos" : "text-neg"}>
                              {s.ret_pct >= 0 ? "+" : ""}
                              {s.ret_pct}% ({fmtUSD(s.value)})
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="subcopy" style={{ marginTop: 10, fontSize: 11.5 }}>
                  Educational quantitative forecast trained on 10Y causal price/volatility/RSI factors with{" "}
                  {predResult.validation.purge_gap_weeks}-week purge gap ({predResult.validation.train_samples} train /{" "}
                  {predResult.validation.test_samples} unseen test rows). Markets are uncertain; forecasts are statistical
                  scenarios, not financial advice.
                </p>
              </div>
            )}
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>10-Year Real Historical Comparison</h2>
                <p className="subcopy">How $10,000 actually grew over the last 10 years using real ETF history.</p>
              </div>
            </div>
            <BacktestRaceChart backtests={backtests} palette={palette} />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Portfolio Mix</th>
                    <th>$10k Grew To</th>
                    <th>10Y Annual Avg</th>
                    <th>Swing Risk</th>
                    <th>Sharpe</th>
                    <th>Worst Drop</th>
                  </tr>
                </thead>
                <tbody id="backtest-table-body">
                  {!backtests.length ? (
                    <tr>
                      <td colSpan={6} className="muted">
                        Historical comparison waiting for live ETF data.
                      </td>
                    </tr>
                  ) : (
                    backtests.map((b) => (
                      <tr key={b.name}>
                        <td>
                          <strong>{b.name}</strong>
                          <br />
                          <span className="muted small">{b.years_tested}Y real history</span>
                        </td>
                        <td>
                          <strong className="text-pos">{fmtUSD(b.growth_of_10k)}</strong>
                        </td>
                        <td>{b.cagr}%</td>
                        <td>{b.ann_vol}%</td>
                        <td>{b.sharpe}</td>
                        <td className="text-neg">{b.max_drawdown}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Quantitative AI Factor Model (Research Signal)</h2>
                <p className="subcopy" id="nn-arch-sub">
                  {nn?.available && nn.architecture
                    ? `Walk-forward MLP neural network (${nn.architecture})`
                    : "Neural network trained strictly on past data to score 13-week risk-adjusted momentum"}
                </p>
              </div>
              <span className="soft-pill num" id="nn-oos-badge">
                {nn?.available && nn.validation
                  ? `Out-of-Sample Hit Rate: ${nn.validation.oos_directional_accuracy_pct}%`
                  : "Out-of-Sample: Unavailable"}
              </span>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Rank / ETF</th>
                    <th>
                      AI Score{" "}
                      <TipButton
                        tip="0-100 signal from our walk-forward neural network comparing forward 13-week return per unit of risk across core ETFs. Click any row to load its chart."
                        ariaLabel="Explain AI Score"
                      />
                    </th>
                    <th>3-Mo Return</th>
                    <th>52W Drop</th>
                    <th>10Y Avg</th>
                    <th>Sharpe</th>
                  </tr>
                </thead>
                <tbody id="nn-rankings-body">
                  {nn?.available && nn.rankings?.length ? (
                    nn.rankings.map((r) => {
                      const sig = aiSignalMeta(r.nn_score);
                      const sigClass =
                        sig.tone === "good" ? "tone-pos" : sig.tone === "info" ? "tone-brand" : "tone-warn";
                      return (
                        <tr
                          key={r.symbol}
                          className={`clickable-row ${r.symbol === selectedSymbol ? "row-selected" : ""}`}
                          onClick={() => {
                            onSelectSymbol(r.symbol);
                            chartSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                          }}
                        >
                          <td>
                            <strong>
                              #{r.rank} {r.symbol}
                            </strong>
                            <br />
                            <span className="muted small">{r.role}</span>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span className="nn-score-pill">{r.nn_score}</span>
                              <span className={`signal-badge ${sigClass}`}>{sig.label}</span>
                            </div>
                          </td>
                          <td className={r.mom_13w_pct >= 0 ? "text-pos" : "text-neg"}>
                            {r.mom_13w_pct >= 0 ? "+" : ""}
                            {r.mom_13w_pct}%
                          </td>
                          <td className="text-neg">{r.drawdown_52w_pct}%</td>
                          <td>{r.cagr_pct}%</td>
                          <td>{r.sharpe}</td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="muted">
                        {nn?.reason || "Quantitative model waiting for market data."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <details className="audit-drawer">
              <summary>How this neural network was tested (Walk-Forward Validation Audit)</summary>
              {nn?.available && nn.validation && (
                <div className="stats-grid num" id="nn-val-strip" style={{ marginTop: 10 }}>
                  <div>
                    <span className="muted small">Train Samples</span>
                    <strong>
                      {nn.validation.train_samples.toLocaleString()} (thru {nn.validation.train_end_date})
                    </strong>
                  </div>
                  <div>
                    <span className="muted small">Purge Gap</span>
                    <strong>{nn.validation.purge_gap_weeks} weeks</strong>
                  </div>
                  <div>
                    <span className="muted small">Unseen Test</span>
                    <strong>
                      {nn.validation.test_samples.toLocaleString()} ({nn.validation.test_start_date} →{" "}
                      {nn.validation.test_end_date})
                    </strong>
                  </div>
                  <div>
                    <span className="muted small">Top-Pick 13W Avg</span>
                    <strong className="text-pos">
                      {nn.validation.oos_top_pick_avg_13w_pct}% vs {nn.validation.oos_equal_weight_avg_13w_pct}% eq
                    </strong>
                  </div>
                </div>
              )}
              <p className="subcopy" id="nn-methodology-note" style={{ marginTop: 8 }}>
                {nn?.methodology_note || ""}
              </p>
            </details>
          </section>
        </div>
      </div>
    </section>
  );
}
