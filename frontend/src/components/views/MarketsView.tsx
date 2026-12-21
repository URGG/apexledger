import { useRef } from "react";
import type { MarketPayload } from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";
import { ETF_XRAY_INFO } from "../../data/presets";
import { aiSignalMeta, fmtUSD, fmtUSDExact } from "../../utils/format";
import { TipButton } from "../common/Tooltip";
import { EtfPriceChart } from "../charts/EtfPriceChart";
import { BacktestRaceChart } from "../charts/BacktestRaceChart";
import { Sparkline } from "../charts/Sparkline";

interface MarketsViewProps {
  active: boolean;
  marketPayload: MarketPayload | null;
  statusMessage: string;
  loading: boolean;
  selectedSymbol: string;
  timeframe: string;
  palette: ChartPalette;
  onSelectSymbol: (sym: string) => void;
  onTimeframeChange: (tf: string) => void;
  onRefresh: () => void;
}

export function MarketsView({
  active,
  marketPayload,
  statusMessage,
  loading,
  selectedSymbol,
  timeframe,
  palette,
  onSelectSymbol,
  onTimeframeChange,
  onRefresh,
}: MarketsViewProps) {
  const chartSectionRef = useRef<HTMLDivElement>(null);
  const assets = marketPayload?.assets || {};
  const assetList = Object.values(assets);
  const nn = marketPayload?.nn;
  const backtests = marketPayload?.portfolio_backtests || [];

  const nnBySym: Record<string, { nn_score: number }> = {};
  (nn?.rankings || []).forEach((r) => {
    nnBySym[r.symbol] = r;
  });

  const activeAsset = assets[selectedSymbol] || assetList[0] || null;

  return (
    <section className={`app-view ${active ? "is-active" : ""}`} id="view-markets" role="tabpanel">
      <div className="market-banner">
        <span className="subcopy" id="market-status-text" aria-live="polite">
          {statusMessage}
        </span>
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

      <div className="split-layout">
        <div className="col-stack">
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Core Index Funds &amp; ETFs</h2>
                <p className="subcopy">Tap any fund to view its live chart, historical drops, and model rank.</p>
              </div>
            </div>
            <div id="watchlist-container" className="watchlist-grid">
              {!assetList.length ? (
                <div className="empty-state">Unable to load ETF quotes while offline.</div>
              ) : (
                assetList.map((a) => {
                  const ret1y = a.metrics?.ret_1y ?? null;
                  const isUp = (ret1y ?? 0) >= 0;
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
                        <span className={`watch-ret ${isUp ? "text-pos" : "text-neg"}`}>
                          {ret1y !== null ? `${isUp ? "+" : ""}${ret1y}% 1Y` : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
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
            </section>
          )}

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
