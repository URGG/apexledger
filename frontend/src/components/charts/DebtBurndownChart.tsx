import { useState } from "react";
import type { DebtTimelinePoint } from "../../types/planner";
import { useElementSize, type ChartPalette } from "../../hooks/useElementSize";
import { usePointerScrub } from "../../hooks/usePointerScrub";
import { fmtUSD } from "../../utils/format";

interface Props {
  accelTimeline: DebtTimelinePoint[];
  minTimeline: DebtTimelinePoint[];
  palette: ChartPalette;
  onHoverText: (text: string) => void;
}

function lookupAt(timeline: DebtTimelinePoint[], month: number): number {
  if (!timeline.length) return 0;
  let best = timeline[0];
  for (const pt of timeline) {
    if (pt.month <= month) best = pt;
    else break;
  }
  return month > timeline[timeline.length - 1].month ? 0 : best.remaining_balance;
}

export function DebtBurndownChart({ accelTimeline, minTimeline, palette, onHoverText }: Props) {
  const { ref, width: W, height: H } = useElementSize<SVGSVGElement>(640, 190);
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);

  const hasData = accelTimeline.length > 0 || minTimeline.length > 0;
  const maxMonth = Math.max(
    1,
    accelTimeline[accelTimeline.length - 1]?.month || 0,
    minTimeline[minTimeline.length - 1]?.month || 0
  );

  const padL = 52;
  const padR = 14;
  const padT = 14;
  const padB = 24;

  const { svgRef, handlers } = usePointerScrub(W, padL, padR, (frac) => {
    if (frac < 0 || !hasData) {
      setHoverMonth(null);
      onHoverText(
        hasData
          ? "Hover or drag across the chart to compare payoff dates"
          : "Zero debt — 100% of leftover cash is ready to save or invest"
      );
      return;
    }
    const m = Math.round(frac * maxMonth);
    setHoverMonth(m);
    onHoverText(
      `Month ${m}  •  Fast-Track: ${fmtUSD(lookupAt(accelTimeline, m))}  vs.  Minimums: ${fmtUSD(lookupAt(minTimeline, m))}`
    );
  });

  const bindRef = (el: SVGSVGElement | null) => {
    ref.current = el;
    svgRef.current = el;
  };

  if (!hasData) {
    return (
      <svg ref={bindRef} id="debt-burndown-chart" viewBox={`0 0 ${W} ${H}`} aria-label="Debt payoff curve">
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="13" fill={palette.muted}>
          Debt-free — no active debt balances to plot.
        </text>
      </svg>
    );
  }

  const startBal = accelTimeline[0]?.remaining_balance || minTimeline[0]?.remaining_balance || 100;
  const rawMaxBal = Math.max(
    100,
    ...accelTimeline.map((p) => p.remaining_balance),
    ...minTimeline.map((p) => p.remaining_balance)
  );
  const capLimit = Math.max(startBal * 2.5, ...accelTimeline.map((p) => p.remaining_balance * 1.15), 500);
  const maxBal = Math.min(rawMaxBal, capLimit);

  const xScale = (m: number) => padL + (m / maxMonth) * (W - padL - padR);
  const yScale = (b: number) => H - padB - (Math.min(b, maxBal) / maxBal) * (H - padT - padB);

  const accelPts = accelTimeline.map((p) => `${xScale(p.month).toFixed(1)},${yScale(p.remaining_balance).toFixed(1)}`);
  const minPts = minTimeline.map((p) => `${xScale(p.month).toFixed(1)},${yScale(p.remaining_balance).toFixed(1)}`);
  const lastM = accelTimeline[accelTimeline.length - 1]?.month ?? 0;

  return (
    <svg ref={bindRef} id="debt-burndown-chart" viewBox={`0 0 ${W} ${H}`} aria-label="Debt payoff curve" {...handlers}>
      {[0, 1, 2, 3].map((i) => {
        const val = (maxBal * i) / 3;
        const y = yScale(val);
        const lbl = val >= 1000 ? `$${Math.round(val / 1000)}k` : `$${Math.round(val)}`;
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.grid} strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill={palette.muted}>
              {lbl}
            </text>
          </g>
        );
      })}
      {[0, Math.round(maxMonth / 2), maxMonth].map((m, idx) => (
        <text key={`${m}-${idx}`} x={xScale(m)} y={H - 5} textAnchor="middle" fontSize="11" fill={palette.muted}>
          Mo {m}
        </text>
      ))}
      {minPts.length > 0 && (
        <polyline fill="none" stroke={palette.neg} strokeWidth="1.8" strokeDasharray="5 4" points={minPts.join(" ")} />
      )}
      {accelPts.length > 0 && (
        <>
          <polygon
            fill={palette.pos}
            fillOpacity="0.12"
            points={`${accelPts.join(" ")} ${xScale(lastM).toFixed(1)},${yScale(0).toFixed(1)} ${xScale(0).toFixed(1)},${yScale(0).toFixed(1)}`}
          />
          <polyline
            fill="none"
            stroke={palette.pos}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={accelPts.join(" ")}
          />
        </>
      )}
      {hoverMonth !== null && (
        <line
          id="debt-crosshair"
          x1={xScale(hoverMonth)}
          y1={padT}
          x2={xScale(hoverMonth)}
          y2={H - padB}
          stroke={palette.muted}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}
