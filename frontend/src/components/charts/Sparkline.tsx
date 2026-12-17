import type { MarketPoint } from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";

export function Sparkline({ points, isUp, palette }: { points?: MarketPoint[]; isUp: boolean; palette: ChartPalette }) {
  if (!points || points.length < 2) return null;
  const slice = points.slice(-52);
  const vals = slice.map((p) => p.adj);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(1e-6, maxV - minV);
  const pts = vals
    .map((v, i) => `${((i / (vals.length - 1)) * 68).toFixed(1)},${(22 - ((v - minV) / span) * 18).toFixed(1)}`)
    .join(" ");

  return (
    <svg className="sparkline" viewBox="0 0 68 24" width="68" height="24" aria-hidden="true">
      <polyline fill="none" stroke={isUp ? palette.pos : palette.neg} strokeWidth="1.8" strokeLinecap="round" points={pts} />
    </svg>
  );
}
