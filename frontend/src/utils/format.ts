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
