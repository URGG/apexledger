import { useState } from "react";
import type { DollarsMode, PortfolioProjection, WealthCurvePoint } from "../../types/planner";
import { useElementSize, type ChartPalette } from "../../hooks/useElementSize";
import { usePointerScrub } from "../../hooks/usePointerScrub";
import { fmtUSD } from "../../utils/format";

interface Props {
  portfolios: PortfolioProjection[];
  totalYears: number;
  selectedMixName: string;
  dollarsMode: DollarsMode;
  palette: ChartPalette;
  onHoverText: (text: string | null) => void;
}

export function WealthFanChart({
  portfolios,
  totalYears,
  selectedMixName,
  dollarsMode,
  palette,
  onHoverText,
}: Props) {
  const { ref, width: W, height: H } = useElementSize<SVGSVGElement>(820, 250);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const isNominal = dollarsMode === "nominal";
  const pick = (pt: WealthCurvePoint, key: "p10" | "value" | "p90"): number => {
    if (!isNominal) return pt[key];
    const nomKey = `${key}_nominal` as const;
    return pt[nomKey] ?? pt[key];
  };

  const bandPortfolio =
    portfolios.find((p) => p.name === selectedMixName) || portfolios[1] || portfolios[0];
  const checkpoints = bandPortfolio?.curve || [];
  const modeTag = isNominal ? "Future $" : "Today's $";

  const padL = 62;
  const padR = 16;
  const padT = 16;
  const padB = 26;

  const { svgRef, handlers } = usePointerScrub(W, padL, padR, (frac) => {
    if (frac < 0 || !checkpoints.length) {
      setHoverIdx(null);
      onHoverText(null);
      return;
    }
    const targetYr = frac * totalYears;
    let bestIdx = 0;
    let bestDist = Infinity;
    checkpoints.forEach((pt, i) => {
      const d = Math.abs(pt.year - targetYr);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    });
    setHoverIdx(bestIdx);
    const bandPt = checkpoints[bestIdx];
    onHoverText(
      `Year ${bandPt.year} (${modeTag})  •  ${bandPortfolio.name}: ${fmtUSD(pick(bandPt, "value"))} (10th–90th: ${fmtUSD(pick(bandPt, "p10"))} – ${fmtUSD(pick(bandPt, "p90"))})`
    );
  });

  const bindRef = (el: SVGSVGElement | null) => {
    ref.current = el;
    svgRef.current = el;
  };

  if (!portfolios.length) return <svg ref={bindRef} id="growth-chart" viewBox={`0 0 ${W} ${H}`} />;

  const maxVal = Math.max(
    10000,
    ...portfolios.flatMap((p) => p.curve.map((pt) => pick(pt, "value"))),
    ...(bandPortfolio?.curve.map((pt) => pick(pt, "p90") || pick(pt, "value")) || [])
  );

  const xScale = (yr: number) => padL + (yr / totalYears) * (W - padL - padR);
  const yScale = (val: number) => H - padB - (val / maxVal) * (H - padT - padB);
  const colors = [palette.pos, palette.brand, palette.warn];

  const xTicks = Array.from(
    new Set([0, Math.round(totalYears / 4), Math.round(totalYears / 2), Math.round((3 * totalYears) / 4), totalYears])
  );

  const bandPoints = bandPortfolio?.curve?.length
    ? [
        ...bandPortfolio.curve.map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "p90")).toFixed(1)}`),
        ...[...bandPortfolio.curve]
          .reverse()
          .map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "p10")).toFixed(1)}`),
      ].join(" ")
    : "";

  return (
    <svg ref={bindRef} id="growth-chart" viewBox={`0 0 ${W} ${H}`} aria-label="40-year Monte Carlo fan chart" {...handlers}>
      {[0, 1, 2, 3, 4].map((i) => {
        const val = (maxVal * i) / 4;
        const y = yScale(val);
        const label = val >= 1_000_000 ? `$${(val / 1_000_000).toFixed(1)}M` : `$${Math.round(val / 1000)}k`;
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.grid} strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill={palette.muted}>
              {label}
            </text>
          </g>
        );
      })}
      {xTicks.map((yr) => (
        <text key={yr} x={xScale(yr)} y={H - 6} textAnchor="middle" fontSize="11" fill={palette.muted}>
          Yr {yr}
        </text>
      ))}
      {bandPoints && <polygon fill={palette.band} points={bandPoints} />}
      {portfolios.map((p, idx) => {
        const isFocus = p.name === bandPortfolio?.name;
        const points = p.curve.map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "value")).toFixed(1)}`).join(" ");
        return (
          <polyline
            key={p.name}
            fill="none"
            stroke={colors[idx]}
            strokeWidth={isFocus ? 3 : 2}
            strokeOpacity={isFocus ? 1 : 0.8}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
        );
      })}
      {hoverIdx !== null && checkpoints[hoverIdx] && (
        <line
          id="wealth-crosshair"
          x1={xScale(checkpoints[hoverIdx].year)}
          y1={padT}
          x2={xScale(checkpoints[hoverIdx].year)}
          y2={H - padB}
          stroke={palette.muted}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}
