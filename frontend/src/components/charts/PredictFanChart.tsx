import { useState } from "react";
import type { PredictOutlookResponse } from "../../types/planner";
import { useElementSize, type ChartPalette } from "../../hooks/useElementSize";
import { usePointerScrub } from "../../hooks/usePointerScrub";
import { fmtUSD } from "../../utils/format";

interface Props {
  result: PredictOutlookResponse;
  palette: ChartPalette;
}

export function PredictFanChart({ result, palette }: Props) {
  const { ref, width: W, height: H } = useElementSize<SVGSVGElement>(640, 200);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const fan = result.fan || [];
  const padL = 58;
  const padR = 16;
  const padT = 14;
  const padB = 24;

  const { svgRef, handlers } = usePointerScrub(W, padL, padR, (frac) => {
    if (frac < 0 || fan.length < 2) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(Math.round(frac * (fan.length - 1)));
  });

  const bindRef = (el: SVGSVGElement | null) => {
    ref.current = el;
    svgRef.current = el;
  };

  if (fan.length < 2) return null;

  const vals = fan.flatMap((f) => [f.p10_val, f.p50_val, f.p90_val]);
  const minV = Math.min(...vals) * 0.96;
  const maxV = Math.max(...vals) * 1.03;
  const span = Math.max(1, maxV - minV);

  const xScale = (i: number) => padL + (i / Math.max(1, fan.length - 1)) * (W - padL - padR);
  const yScale = (v: number) => H - padB - ((v - minV) / span) * (H - padT - padB);

  const polyPts = [
    ...fan.map((pt, i) => `${xScale(i).toFixed(1)},${yScale(pt.p90_val).toFixed(1)}`),
    ...[...fan]
      .reverse()
      .map((pt, revIdx) => `${xScale(fan.length - 1 - revIdx).toFixed(1)},${yScale(pt.p10_val).toFixed(1)}`),
  ].join(" ");

  const p50Pts = fan.map((pt, i) => `${xScale(i).toFixed(1)},${yScale(pt.p50_val).toFixed(1)}`).join(" ");
  const p90Pts = fan.map((pt, i) => `${xScale(i).toFixed(1)},${yScale(pt.p90_val).toFixed(1)}`).join(" ");
  const p10Pts = fan.map((pt, i) => `${xScale(i).toFixed(1)},${yScale(pt.p10_val).toFixed(1)}`).join(" ");

  const active = hoverIdx !== null && fan[hoverIdx] ? fan[hoverIdx] : fan[fan.length - 1];
  const color = result.prediction.base_ret_pct >= 0 ? palette.pos : palette.neg;

  return (
    <div>
      <div className="chart-hover-readout num">
        {active.label}: Base <strong>{fmtUSD(active.p50_val)}</strong> • Bear–Bull Band ({fmtUSD(active.p10_val)} –{" "}
        {fmtUSD(active.p90_val)})
      </div>
      <div className="chart-surface">
        <svg
          ref={bindRef}
          id="predict-fan-chart"
          viewBox={`0 0 ${W} ${H}`}
          aria-label={`Predictive forecast fan for ${result.symbol}`}
          {...handlers}
        >
          {[0, 1, 2, 3].map((i) => {
            const val = minV + (span * i) / 3;
            const y = yScale(val);
            const lbl = val >= 1000 ? `$${(val / 1000).toFixed(1)}k` : `$${Math.round(val)}`;
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.grid} strokeWidth="1" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill={palette.muted}>
                  {lbl}
                </text>
              </g>
            );
          })}

          <polygon fill={palette.band} points={polyPts} />
          <polyline fill="none" stroke={palette.pos} strokeWidth="1.5" strokeDasharray="4 4" points={p90Pts} />
          <polyline fill="none" stroke={palette.neg} strokeWidth="1.5" strokeDasharray="4 4" points={p10Pts} />
          <polyline fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" points={p50Pts} />

          {hoverIdx !== null && fan[hoverIdx] && (
            <>
              <line
                x1={xScale(hoverIdx)}
                y1={padT}
                x2={xScale(hoverIdx)}
                y2={H - padB}
                stroke={palette.muted}
                strokeWidth="1"
              />
              <circle
                cx={xScale(hoverIdx)}
                cy={yScale(fan[hoverIdx].p50_val)}
                r="4.5"
                fill={color}
                stroke={palette.surface}
                strokeWidth="2"
              />
            </>
          )}

          {fan.map((pt, i) => (
            <text
              key={pt.label}
              x={xScale(i)}
              y={H - 5}
              textAnchor={i === 0 ? "start" : i === fan.length - 1 ? "end" : "middle"}
              fontSize="11"
              fill={palette.muted}
            >
              {pt.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
