import { useState } from "react";
import type { MarketAsset, MarketPoint } from "../../types/planner";
import { useElementSize, type ChartPalette } from "../../hooks/useElementSize";
import { usePointerScrub } from "../../hooks/usePointerScrub";
import { fmtUSDExact } from "../../utils/format";

const TF_WEEKS: Record<string, number> = {
  "1d": 0,
  "1m": 5,
  "3m": 14,
  "6m": 27,
  "1y": 53,
  "5y": 261,
  "10y": 9999,
};

interface Props {
  asset: MarketAsset | null;
  timeframe: string;
  onTimeframeChange: (tf: string) => void;
  palette: ChartPalette;
}

export function EtfPriceChart({ asset, timeframe, onTimeframeChange, palette }: Props) {
  const { ref, width: W, height: H } = useElementSize<SVGSVGElement>(640, 220);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const isIntraday = timeframe === "1d";
  const count = TF_WEEKS[timeframe] || 53;
  const pts: MarketPoint[] = isIntraday
    ? (asset?.intraday_points?.length || 0) >= 2
      ? asset!.intraday_points!
      : asset?.points?.slice(-8) || []
    : asset?.points?.slice(-count) || [];

  const padL = 10;
  const padR = 10;
  const padT = 14;
  const padB = 24;

  const { svgRef, handlers } = usePointerScrub(W, padL, padR, (frac) => {
    if (frac < 0 || pts.length < 2) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (pts.length - 1)));
  });

  const bindRef = (el: SVGSVGElement | null) => {
    ref.current = el;
    svgRef.current = el;
  };

  const hasPts = pts.length >= 2 && asset;
  const startPx = hasPts
    ? isIntraday && asset.prev_close && asset.prev_close > 0
      ? asset.prev_close
      : pts[0].adj
    : 0;
  const endPx = hasPts ? (isIntraday ? asset.latest_price : pts[pts.length - 1].adj) : 0;
  const activePt = hasPts
    ? hoverIdx !== null && pts[hoverIdx]
      ? pts[hoverIdx]
      : {
          price: asset.latest_price,
          adj: endPx,
          date: isIntraday ? "Today (Intraday 5m)" : `${timeframe.toUpperCase()} Total Return`,
        }
    : null;
  const delta = activePt ? activePt.adj - startPx : 0;
  const pct = startPx > 0 ? (delta / startPx) * 100.0 : 0;
  const sign = delta >= 0 ? "+" : "";
  const dayDelta = asset?.day_change ?? null;
  const dayPct = asset?.day_change_pct ?? null;
  const color = endPx >= startPx ? palette.pos : palette.neg;

  const vals = pts.map((p) => p.adj);
  const minV = hasPts ? Math.min(...vals) * 0.985 : 0;
  const maxV = hasPts ? Math.max(...vals) * 1.015 : 1;
  const span = Math.max(1e-6, maxV - minV);
  const xScale = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * (W - padL - padR);
  const yScale = (v: number) => H - padB - ((v - minV) / span) * (H - padT - padB);
  const linePts = hasPts ? pts.map((p, i) => `${xScale(i).toFixed(1)},${yScale(p.adj).toFixed(1)}`) : [];
  const baseY = H - padB;
  const metrics = asset?.metrics;

  return (
    <section className="surface">
      <div className="rh-head">
        <div>
          <div className="rh-symbol-row">
            <strong className="rh-symbol" id="rh-symbol">
              {asset?.symbol || "VTI"}
            </strong>
            <span className="subcopy" id="rh-name">
              {asset?.name || "Vanguard Total Stock Market ETF"}
            </span>
          </div>
          <div className="rh-price num" id="rh-price" style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span>{activePt ? fmtUSDExact(activePt.price) : "$—"}</span>
            {dayDelta !== null && dayPct !== null && (
              <span className={`signal-badge ${dayDelta >= 0 ? "tone-pos" : "tone-warn"}`} style={{ fontSize: 11.5 }}>
                {dayDelta >= 0 ? "+" : ""}
                {fmtUSDExact(dayDelta)} ({dayPct >= 0 ? "+" : ""}
                {dayPct}%) today
              </span>
            )}
          </div>
          <div className={`rh-change num ${activePt ? (delta >= 0 ? "text-pos" : "text-neg") : ""}`} id="rh-change">
            {activePt
              ? `${sign}${fmtUSDExact(delta)} (${sign}${pct.toFixed(2)}% ${isIntraday ? "vs prev close" : "adj."}) • ${activePt.date}`
              : "Market history unavailable"}
          </div>
        </div>

        <div className="segmented-control" id="rh-timeframes" role="tablist">
          {(["1d", "1m", "3m", "6m", "1y", "5y", "10y"] as const).map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                role="tab"
                aria-selected={active}
                data-tf={tf}
                className={`tf-btn ${active ? "is-active" : ""}`}
                onClick={() => onTimeframeChange(tf)}
              >
                {tf.toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>

      <div className="chart-surface" style={{ marginTop: 12 }}>
        <svg ref={bindRef} id="rh-price-chart" viewBox={`0 0 ${W} ${H}`} aria-label="ETF price history" {...handlers}>
          {hasPts && (
            <>
              <defs>
                <linearGradient id="rhGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
              </defs>
              <line
                x1={padL}
                y1={yScale(startPx)}
                x2={W - padR}
                y2={yScale(startPx)}
                stroke={palette.grid}
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
              <polygon
                fill="url(#rhGrad)"
                points={`${linePts.join(" ")} ${xScale(pts.length - 1)},${baseY} ${xScale(0)},${baseY}`}
              />
              <polyline
                fill="none"
                stroke={color}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={linePts.join(" ")}
              />
              {hoverIdx !== null && pts[hoverIdx] && (
                <>
                  <line
                    id="rh-crosshair"
                    x1={xScale(hoverIdx)}
                    y1={padT}
                    x2={xScale(hoverIdx)}
                    y2={baseY}
                    stroke={palette.muted}
                    strokeWidth="1"
                  />
                  <circle
                    id="rh-dot"
                    cx={xScale(hoverIdx)}
                    cy={yScale(pts[hoverIdx].adj)}
                    r="4.5"
                    fill={color}
                    stroke={palette.surface}
                    strokeWidth="2"
                  />
                </>
              )}
              <text x={padL} y={H - 5} fontSize="11" fill={palette.muted}>
                {pts[0].date}
              </text>
              <text x={W - padR} y={H - 5} textAnchor="end" fontSize="11" fill={palette.muted}>
                {pts[pts.length - 1].date}
              </text>
            </>
          )}
        </svg>
      </div>

      <div className="stats-grid num" id="rh-stats-strip" style={{ marginTop: 12 }}>
        <div>
          <span className="muted small">10Y Annual Avg</span>
          <strong>{metrics?.cagr ?? "—"}%</strong>
        </div>
        <div>
          <span className="muted small">Swing Risk (Vol)</span>
          <strong>{metrics?.ann_vol ?? "—"}%</strong>
        </div>
        <div>
          <span className="muted small">Sharpe (4% rf)</span>
          <strong>{metrics?.sharpe ?? "—"}</strong>
        </div>
        <div>
          <span className="muted small">Worst Drop</span>
          <strong className="text-neg">{metrics?.max_drawdown ?? "—"}%</strong>
        </div>
        <div>
          <span className="muted small">Annual Fee</span>
          <strong>{asset?.expense || "—"}</strong>
        </div>
      </div>
    </section>
  );
}
