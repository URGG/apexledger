import { useState } from "react";
import type { PortfolioBacktest } from "../../types/planner";
import { useElementSize, type ChartPalette } from "../../hooks/useElementSize";
import { usePointerScrub } from "../../hooks/usePointerScrub";
import { fmtUSD } from "../../utils/format";

interface Props {
  backtests: PortfolioBacktest[];
  palette: ChartPalette;
}

export function BacktestRaceChart({ backtests, palette }: Props) {
  const { ref, width: W, height: H } = useElementSize<SVGSVGElement>(680, 230);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = backtests.filter((b) => Array.isArray(b.curve) && b.curve.length >= 2);
  const refCurve = series[0]?.curve || [];

  const padL = 54;
  const padR = 16;
  const padT = 14;
  const padB = 26;

  const { svgRef, handlers } = usePointerScrub(W, padL, padR, (frac) => {
    if (frac < 0 || refCurve.length < 2) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (refCurve.length - 1)));
  });

  const bindRef = (el: SVGSVGElement | null) => {
    ref.current = el;
    svgRef.current = el;
  };

  if (!series.length) {
    return null;
  }

  const colors = [palette.pos, palette.brand, palette.warn];
  const allVals = series.flatMap((s) => (s.curve || []).map((pt) => pt.value));
  const minVal = Math.min(8500, ...allVals);
  const maxVal = Math.max(12000, ...allVals) * 1.04;
  const span = Math.max(1, maxVal - minVal);
  const maxPts = Math.max(...series.map((s) => s.curve?.length || 0));

  const xScale = (i: number, len: number) =>
    padL + (i / Math.max(1, len - 1)) * (W - padL - padR);
  const yScale = (val: number) => H - padB - ((val - minVal) / span) * (H - padT - padB);

  const activeIdx = hoverIdx !== null && hoverIdx < refCurve.length ? hoverIdx : refCurve.length - 1;
  const activeDate = refCurve[activeIdx]?.date || "";

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="backtest-legend">
        {series.map((b, idx) => {
          const curve = b.curve || [];
          const pt = curve[Math.min(activeIdx, curve.length - 1)];
          const c = colors[idx % colors.length];
          return (
            <span key={b.name} className="backtest-legend-item num">
              <i className="swatch" style={{ background: c }} />
              <strong>{b.name}</strong>
              <span className="muted">
                {pt ? fmtUSD(pt.value) : fmtUSD(b.growth_of_10k)}
              </span>
            </span>
          );
        })}
        <span className="muted small num" style={{ marginLeft: "auto" }}>
          {hoverIdx !== null ? `Date: ${activeDate}` : `As of ${refCurve[refCurve.length - 1]?.date || "Today"}`}
        </span>
      </div>

      <div className="chart-surface">
        <svg
          ref={bindRef}
          id="backtest-race-chart"
          viewBox={`0 0 ${W} ${H}`}
          aria-label="Growth of $10,000 across sample portfolios"
          {...handlers}
        >
          {[0, 1, 2, 3].map((i) => {
            const val = minVal + (span * i) / 3;
            const y = yScale(val);
            const lbl = val >= 1000 ? `$${(val / 1000).toFixed(0)}k` : `$${Math.round(val)}`;
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.grid} strokeWidth="1" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill={palette.muted}>
                  {lbl}
                </text>
              </g>
            );
          })}

          {series.map((b, idx) => {
            const curve = b.curve || [];
            const c = colors[idx % colors.length];
            const ptsStr = curve
              .map((pt, i) => `${xScale(i, curve.length).toFixed(1)},${yScale(pt.value).toFixed(1)}`)
              .join(" ");
            const last = curve[curve.length - 1];
            return (
              <g key={b.name}>
                <polyline
                  fill="none"
                  stroke={c}
                  strokeWidth={idx === 1 ? "2.6" : "2.1"}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={ptsStr}
                />
                {last && (
                  <circle
                    cx={xScale(curve.length - 1, curve.length)}
                    cy={yScale(last.value)}
                    r="3.5"
                    fill={c}
                    stroke={palette.surface}
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}

          {hoverIdx !== null && refCurve[hoverIdx] && (
            <>
              <line
                x1={xScale(hoverIdx, maxPts)}
                y1={padT}
                x2={xScale(hoverIdx, maxPts)}
                y2={H - padB}
                stroke={palette.muted}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {series.map((b, idx) => {
                const curve = b.curve || [];
                const pt = curve[Math.min(hoverIdx, curve.length - 1)];
                if (!pt) return null;
                return (
                  <circle
                    key={b.name}
                    cx={xScale(Math.min(hoverIdx, curve.length - 1), curve.length)}
                    cy={yScale(pt.value)}
                    r="4"
                    fill={colors[idx % colors.length]}
                    stroke={palette.surface}
                    strokeWidth="2"
                  />
                );
              })}
            </>
          )}

          {refCurve.length > 0 && (
            <>
              <text x={padL} y={H - 5} fontSize="11" fill={palette.muted}>
                {refCurve[0].date}
              </text>
              <text x={W - padR} y={H - 5} textAnchor="end" fontSize="11" fill={palette.muted}>
                {refCurve[refCurve.length - 1].date}
              </text>
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
