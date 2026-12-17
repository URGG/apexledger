import type { CashflowBreakdown } from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";
import { fmtUSD } from "../../utils/format";

interface Props {
  breakdown?: Partial<CashflowBreakdown>;
  monthlyIncome: number;
  freeCashFlow: number;
  palette: ChartPalette;
}

export function CashflowDonut({ breakdown = {}, monthlyIncome, freeCashFlow, palette }: Props) {
  const segments = [
    { key: "rent", label: "Housing / Rent", val: breakdown.rent || 0, color: "#4f46e5" },
    { key: "bills", label: "Bills, Food & Transit", val: breakdown.bills_and_living || 0, color: "#0ea5e9" },
    { key: "min", label: "Debt Minimums", val: breakdown.debt_minimums || 0, color: "#f59e0b" },
    { key: "accel", label: "Extra Debt Payoff", val: breakdown.debt_accelerated || 0, color: "#ef4444" },
    { key: "inv", label: "Investing", val: breakdown.investing_now || 0, color: "#10b981" },
    { key: "buf", label: "Cash Buffer", val: breakdown.remaining_buffer || 0, color: "#94a3b8" },
  ].filter((s) => s.val > 0.5);

  const total = segments.reduce((acc, s) => acc + s.val, 0);
  const cx = 90;
  const cy = 90;
  const r = 68;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="cashflow-visual-grid">
      <div className="donut-wrap">
        <svg id="cashflow-donut" viewBox="0 0 180 180" aria-label="Monthly Cash Flow Breakdown">
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={palette.track} strokeWidth="18" />
          {total > 0 &&
            segments.map((seg) => {
              const dash = (seg.val / total) * circ;
              const currentOffset = offset;
              offset += dash;
              return (
                <circle
                  key={seg.key}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${Math.max(0, dash - 2)} ${circ}`}
                  strokeDashoffset={-currentOffset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                />
              );
            })}
        </svg>
        <div className="donut-center">
          <span className="donut-sub">Monthly Pay</span>
          <strong className="num" id="donut-center-val">
            {fmtUSD(monthlyIncome)}
          </strong>
        </div>
      </div>

      <div id="cashflow-legend" className="cashflow-legend">
        {freeCashFlow < -0.5 && (
          <div className="debt-inline-flag is-danger">
            Monthly deficit of {fmtUSD(Math.abs(freeCashFlow))} — bills &amp; minimums exceed income
          </div>
        )}
        {total <= 0 ? (
          <div className="muted small">Enter monthly income to see your cash-flow allocation.</div>
        ) : (
          segments.map((seg) => {
            const pctBase = monthlyIncome > 0 ? monthlyIncome : total;
            const pct = Math.round((seg.val / pctBase) * 100);
            return (
              <div key={seg.key} className="cf-legend-row">
                <span className="cf-legend-left">
                  <i className="swatch-sq" style={{ background: seg.color }} />
                  {seg.label}
                </span>
                <span className="cf-legend-right num">
                  <strong>{fmtUSD(seg.val)}</strong> <span className="muted">({pct}%)</span>
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
