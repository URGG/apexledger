export const fmtUSD = (val: number | null | undefined): string =>
  "$" + Math.round(Number(val || 0)).toLocaleString("en-US");

export const fmtUSDExact = (val: number | null | undefined): string =>
  "$" +
  Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const fmtCompactUSD = (val: number | null | undefined): string => {
  const n = Number(val || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return fmtUSD(n);
};

export const fmtMonths = (m: number | null | undefined): string => {
  if (!m || m <= 0) return "0 mo";
  if (m >= 600) return "50+ yrs";
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${rem} mo`;
  if (rem === 0) return `${yrs} yr`;
  return `${yrs} yr ${rem} mo`;
};

export const fmtTargetMonthYear = (monthsFromNow: number | null | undefined): string => {
  if (!monthsFromNow || monthsFromNow <= 0) return "Now";
  if (monthsFromNow >= 600) return "50+ yrs out";
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + Math.round(monthsFromNow));
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
};

export const aiSignalMeta = (score: number | undefined): { label: string; tone: "good" | "info" | "warn" } => {
  if (score == null) return { label: "Unavailable", tone: "info" };
  if (score >= 55) return { label: "Momentum Leader", tone: "good" };
  if (score >= 50) return { label: "Constructive Tilt", tone: "info" };
  return { label: "Neutral / Hold Steady", tone: "warn" };
};
