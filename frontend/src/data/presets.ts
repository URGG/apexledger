import type {
  BrokerageId,
  CreditTier,
  DebtCategory,
  ExecutionConfig,
  InvestStyle,
  PayFrequency,
  PayoffStrategy,
  PlanState,
  SelectOption,
  SpendingCategory,
  TargetPortfolio,
} from "../types/planner";

export const DEFAULT_EXECUTION: ExecutionConfig = {
  brokerage: "fidelity",
  invest_style: "three_fund",
  target_portfolio: "Classic 20s (90/10)",
  has_401k_match: true,
  match_monthly_cap: 200,
  holdings: { VTI: 0, VXUS: 0, BND: 0 },
  rebalance_deposit: 150,
  checklist: {},
};

export type PresetKey = "cards_and_car" | "building_credit" | "dual_income" | "debt_free" | "blank";

export const PRESETS: Record<PresetKey, PlanState> = {
  cards_and_car: {
    incomes: [{ label: "Primary Job", paystub_net: 1950, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 1350, utilities: 180, groceries: 400, transport: 280, other: 150 },
    use_itemized_spending: true,
    spending_items: [
      { merchant: "Apartment Rent", amount: 1350, category: "housing" },
      { merchant: "Electric & Fiber Wi-Fi", amount: 125, category: "utilities" },
      { merchant: "Mobile Phone Plan", amount: 55, category: "utilities" },
      { merchant: "Trader Joe's & Groceries", amount: 400, category: "groceries" },
      { merchant: "Auto Insurance & Gas", amount: 280, category: "transport" },
      { merchant: "Dining Out & Coffee", amount: 105, category: "dining" },
      { merchant: "Streaming & Gym Memberships", amount: 45, category: "subscriptions" },
    ],
    credit_tier: "fair",
    strategy: "avalanche",
    extra_debt_pct: 85,
    emergency_fund_current: 500,
    emergency_fund_target: 1500,
    debts: [
      { category: "credit_card", name: "Rewards Visa", balance: 3200, apr: 22.9, min_payment: 95, credit_limit: 5000 },
      { category: "auto", name: "Car Loan", balance: 14500, apr: 6.2, min_payment: 310, credit_limit: 0 },
    ],
    investing: {
      initial: 1000,
      monthly_invest: 150,
      years: 40,
      roll_freed_debt: true,
      adjust_contrib_for_inflation: true,
      inflation: 0.025,
      execution: { ...DEFAULT_EXECUTION, holdings: { VTI: 0, VXUS: 0, BND: 0 }, rebalance_deposit: 150, checklist: {} },
    },
  },
  building_credit: {
    incomes: [{ label: "Main Job", paystub_net: 1450, frequency: "biweekly" }],
    extra_income: 200,
    expenses: { rent: 950, utilities: 120, groceries: 320, transport: 180, other: 100 },
    use_itemized_spending: true,
    spending_items: [
      { merchant: "Shared Rent", amount: 950, category: "housing" },
      { merchant: "Utilities & Internet", amount: 120, category: "utilities" },
      { merchant: "Groceries", amount: 320, category: "groceries" },
      { merchant: "Transit & Fuel", amount: 180, category: "transport" },
      { merchant: "Dining & Streaming", amount: 100, category: "dining" },
    ],
    credit_tier: "building",
    strategy: "avalanche",
    extra_debt_pct: 80,
    emergency_fund_current: 250,
    emergency_fund_target: 1000,
    debts: [{ category: "credit_card", name: "Starter Card", balance: 450, apr: 24.9, min_payment: 35, credit_limit: 500 }],
    investing: {
      initial: 200,
      monthly_invest: 100,
      years: 42,
      roll_freed_debt: true,
      adjust_contrib_for_inflation: true,
      inflation: 0.025,
      execution: { ...DEFAULT_EXECUTION, holdings: { VTI: 0, VXUS: 0, BND: 0 }, rebalance_deposit: 100, checklist: {} },
    },
  },
  dual_income: {
    incomes: [
      { label: "Partner 1", paystub_net: 2400, frequency: "biweekly" },
      { label: "Partner 2", paystub_net: 2100, frequency: "semimonthly" },
    ],
    extra_income: 0,
    expenses: { rent: 2200, utilities: 260, groceries: 700, transport: 450, other: 250 },
    use_itemized_spending: true,
    spending_items: [
      { merchant: "Home Rent / Mortgage", amount: 2200, category: "housing" },
      { merchant: "Power, Water & Wi-Fi", amount: 260, category: "utilities" },
      { merchant: "Household Groceries", amount: 700, category: "groceries" },
      { merchant: "Gas, Tolls & Auto Insurance", amount: 450, category: "transport" },
      { merchant: "Restaurants & Takeout", amount: 180, category: "dining" },
      { merchant: "Subscriptions & Streaming", amount: 70, category: "subscriptions" },
    ],
    credit_tier: "good",
    strategy: "avalanche",
    extra_debt_pct: 85,
    emergency_fund_current: 3000,
    emergency_fund_target: 5000,
    debts: [
      { category: "credit_card", name: "Joint Card", balance: 4800, apr: 19.9, min_payment: 140, credit_limit: 12000 },
      { category: "auto", name: "SUV Loan", balance: 18500, apr: 5.9, min_payment: 390, credit_limit: 0 },
      { category: "student", name: "Student Loan", balance: 12000, apr: 4.5, min_payment: 145, credit_limit: 0 },
    ],
    investing: {
      initial: 8000,
      monthly_invest: 400,
      years: 35,
      roll_freed_debt: true,
      adjust_contrib_for_inflation: true,
      inflation: 0.025,
      execution: { ...DEFAULT_EXECUTION, holdings: { VTI: 0, VXUS: 0, BND: 0 }, rebalance_deposit: 400, checklist: {} },
    },
  },
  debt_free: {
    incomes: [{ label: "Salary", paystub_net: 2600, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 1550, utilities: 190, groceries: 450, transport: 250, other: 200 },
    use_itemized_spending: true,
    spending_items: [
      { merchant: "Apartment Rent", amount: 1550, category: "housing" },
      { merchant: "Utilities & Mobile", amount: 190, category: "utilities" },
      { merchant: "Groceries", amount: 450, category: "groceries" },
      { merchant: "Gas & Insurance", amount: 250, category: "transport" },
      { merchant: "Dining Out", amount: 140, category: "dining" },
      { merchant: "Subscriptions", amount: 60, category: "subscriptions" },
    ],
    credit_tier: "excellent",
    strategy: "avalanche",
    extra_debt_pct: 85,
    emergency_fund_current: 8000,
    emergency_fund_target: 7500,
    debts: [],
    investing: {
      initial: 12000,
      monthly_invest: 1400,
      years: 38,
      roll_freed_debt: true,
      adjust_contrib_for_inflation: true,
      inflation: 0.025,
      execution: { ...DEFAULT_EXECUTION, holdings: { VTI: 0, VXUS: 0, BND: 0 }, rebalance_deposit: 1400, checklist: {} },
    },
  },
  blank: {
    incomes: [{ label: "My Paystub", paystub_net: 0, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 0, utilities: 0, groceries: 0, transport: 0, other: 0 },
    use_itemized_spending: false,
    spending_items: [],
    credit_tier: "none",
    strategy: "avalanche",
    extra_debt_pct: 85,
    emergency_fund_current: 0,
    emergency_fund_target: 1000,
    debts: [],
    investing: {
      initial: 0,
      monthly_invest: 0,
      years: 40,
      roll_freed_debt: true,
      adjust_contrib_for_inflation: true,
      inflation: 0.025,
      execution: { ...DEFAULT_EXECUTION, holdings: { VTI: 0, VXUS: 0, BND: 0 }, rebalance_deposit: 0, checklist: {} },
    },
  },
};

export const PRESET_OPTIONS: SelectOption<PresetKey>[] = [
  { value: "cards_and_car", label: "Cards & Car Debt", pillLabel: "Sample: Cards & Car", desc: "Solo earner paying off card + auto loan" },
  { value: "building_credit", label: "Starting Out & Credit", pillLabel: "Sample: Building Credit", desc: "Early career building credit & savings" },
  { value: "dual_income", label: "Couple / Dual Income", pillLabel: "Sample: Dual Income", desc: "2 paychecks, shared bills & loans" },
  { value: "debt_free", label: "Debt-Free Builder", pillLabel: "Sample: Debt-Free", desc: "Zero debt, maximizing long-term compounding" },
  { value: "blank", label: "Start From Scratch ($0)", pillLabel: "Start From Scratch ($0)", desc: "Clear everything and enter your own numbers" },
];

export const FREQ_OPTIONS: SelectOption<PayFrequency>[] = [
  { value: "biweekly", label: "Every 2 Weeks", desc: "Bi-weekly • 26/yr" },
  { value: "semimonthly", label: "1st & 15th", desc: "Semi-monthly • 24/yr" },
  { value: "weekly", label: "Every Week", desc: "Weekly • 52/yr" },
  { value: "monthly", label: "Once a Month", desc: "Monthly • 12/yr" },
];

export const DEBT_CAT_OPTIONS: SelectOption<DebtCategory>[] = [
  { value: "credit_card", label: "Credit Card", desc: "Tracks credit utilization" },
  { value: "auto", label: "Car Loan", desc: "Auto financing" },
  { value: "student", label: "Student Loan", desc: "Education debt" },
  { value: "personal", label: "Personal Loan", desc: "Unsecured installment" },
  { value: "other", label: "Other Debt", desc: "Medical or misc" },
];

export const SPENDING_CAT_OPTIONS: SelectOption<SpendingCategory>[] = [
  { value: "housing", label: "Housing / Rent", desc: "Essential fixed shelter (≤30%)" },
  { value: "utilities", label: "Utilities & Phone", desc: "Essential bills & Wi-Fi (≤8%)" },
  { value: "groceries", label: "Groceries", desc: "Essential home food (≤12%)" },
  { value: "transport", label: "Gas, Car & Transit", desc: "Fuel, insurance, transit (≤12%)" },
  { value: "dining", label: "Dining Out & Coffee", desc: "Restaurants, bars & takeout (≤6%)" },
  { value: "subscriptions", label: "Subscriptions & Gym", desc: "Streaming, apps & memberships (≤3%)" },
  { value: "shopping", label: "Shopping & Fun", desc: "Retail, concerts & travel (≤8%)" },
  { value: "other", label: "Health & Other", desc: "Medical, gifts & misc (≤6%)" },
];

export const CREDIT_TIER_OPTIONS: SelectOption<CreditTier>[] = [
  { value: "none", label: "New / Under 580", desc: "Building credit from scratch" },
  { value: "building", label: "Building (580–669)", desc: "Lowering card balances & on-time streak" },
  { value: "fair", label: "Fair / Good (670–719)", pillLabel: "Fair (670–719)", desc: "Optimizing utilization below 10%" },
  { value: "good", label: "Very Good (720–769)", desc: "Qualifies for great auto/loan rates" },
  { value: "excellent", label: "Excellent (770+)", desc: "Protect & maintain prime credit" },
];

export const STRATEGY_OPTIONS: SelectOption<PayoffStrategy>[] = [
  { value: "avalanche", label: "Avalanche", pillLabel: "Avalanche (Save Most $)", desc: "Highest APR first • Saves most interest" },
  { value: "snowball", label: "Snowball", pillLabel: "Snowball (Quick Wins)", desc: "Smallest balance first • Fastest win" },
];

export const BROKER_OPTIONS: SelectOption<BrokerageId>[] = [
  { value: "fidelity", label: "Fidelity", desc: "$0 fees • $1 fractional shares • FFIJX" },
  { value: "vanguard", label: "Vanguard", desc: "Pioneer of index funds • VTI / VLXVX" },
  { value: "schwab", label: "Charles Schwab", desc: "$0 ETFs • 24/7 support • SWYOX" },
];

export const EXEC_STYLE_OPTIONS: SelectOption<InvestStyle>[] = [
  { value: "three_fund", label: "3-Fund ETFs", desc: "VTI + VXUS + BND • Lowest fees (0.03%)" },
  { value: "one_fund", label: "1-Fund Target 2065", desc: "Auto-rebalances forever • Zero effort" },
];

export const EXEC_MIX_OPTIONS: SelectOption<TargetPortfolio>[] = [
  { value: "All-Stock Growth", label: "All-Stock Growth (100/0)", desc: "70% VTI / 30% VXUS" },
  { value: "Classic 20s (90/10)", label: "Classic 20s (90/10)", desc: "63% VTI / 27% VXUS / 10% BND" },
  { value: "Balanced Growth (80/20)", label: "Balanced Growth (80/20)", desc: "56% VTI / 24% VXUS / 20% BND" },
];

export const PORTFOLIO_PLAIN_INFO: Record<string, string> = {
  "All-Stock Growth": "100% stocks • Highest 40Y growth potential, larger drops during crashes",
  "Classic 20s (90/10)": "90% stocks / 10% bonds • Strong growth with a small shock-absorber",
  "Balanced Growth (80/20)": "80% stocks / 20% bonds • Smoother ride if market drops make you nervous",
};

export const BROKERAGE_PLAYBOOKS: Record<
  BrokerageId,
  { name: string; highlight: string; steps: Array<{ title: string; detail: string }> }
> = {
  fidelity: {
    name: "Fidelity Investments",
    highlight: "Best for beginners — supports $1 fractional ETF buys and recurring auto-investing.",
    steps: [
      { title: "1. Open a Roth IRA ($0 fee, $0 minimum)", detail: "Choose 'Roth IRA' on Fidelity.com, link checking, and enable Core Cash (SPAXX)." },
      { title: "2. Set Recurring Transfer + Recurring Investments", detail: "Under Accounts & Trade → Account Features → Recurring Transfers, schedule automatic buys right after payday." },
      { title: "3. Turn on Dividend Reinvestment (DRIP)", detail: "Under Account Features → Brokerage & Trading → Dividends, set 'Reinvest in Security' so dividends compound automatically." },
    ],
  },
  vanguard: {
    name: "Vanguard",
    highlight: "Investor-owned pioneer of index investing with ultra-low expense ratios.",
    steps: [
      { title: "1. Open a Vanguard Roth IRA", detail: "Open online, link your bank via ACH, and route initial cash to the Federal Money Market settlement fund." },
      { title: "2. Buy VTI / VXUS / BND (or VLXVX Target Retirement)", detail: "Vanguard supports $1 fractional shares on Vanguard ETFs—set up automatic dollar-based buys on payday." },
      { title: "3. Enable Automatic Dividend Reinvestment", detail: "Under Profile & Account Settings → Dividend & Capital Gains Elections, select 'Reinvest' for all holdings." },
    ],
  },
  schwab: {
    name: "Charles Schwab",
    highlight: "24/7 live support and zero-commission ETFs or SWYOX Target Index mutual fund.",
    steps: [
      { title: "1. Open a Schwab Roth IRA", detail: "Sign up at Schwab.com ($0 minimum) and connect your checking account for automated ACH transfers." },
      { title: "2. Choose Whole-Share ETFs or SWYOX Mutual Fund", detail: "Schwab supports $1 automatic investing on Index Mutual Funds (SWYOX / SWTSX); ETFs (VTI/VXUS) trade in whole shares." },
      { title: "3. Check 'Reinvest Dividends' on Every Order", detail: "Verify 'Reinvest Dividends: Yes' in Positions so quarterly distributions buy extra shares automatically." },
    ],
  },
};

export const ETF_XRAY_INFO: Record<
  string,
  {
    holdingsCount: string;
    topSectors: string;
    plainSummary: string;
    bestFor: string;
  }
> = {
  VTI: {
    holdingsCount: "3,600+ US companies",
    topSectors: "Tech (~31%), Financials (~13%), Healthcare (~12%)",
    plainSummary: "Owns virtually the entire US stock market—Apple, Microsoft, and Nvidia down to small caps—in one trade.",
    bestFor: "Core long-term growth holding (60–70% of a young investor's stock allocation).",
  },
  VXUS: {
    holdingsCount: "8,500+ non-US stocks",
    topSectors: "Developed Europe/Japan + Emerging Asia (~25%)",
    plainSummary: "Diversifies your paycheck outside the US so you aren't relying on a single country's market cycle.",
    bestFor: "Global balance (~25–30% of stock mix) alongside US stocks.",
  },
  BND: {
    holdingsCount: "11,000+ investment-grade bonds",
    topSectors: "US Treasuries (~47%), Agency MBS (~20%), Corporates",
    plainSummary: "Pays steady interest and cushions portfolio swings when stocks experience sharp 20–35% downturns.",
    bestFor: "Shock absorber (0–20% in your 20s–30s; grows as retirement nears).",
  },
  SPY: {
    holdingsCount: "500 largest US firms",
    topSectors: "Mega-cap Tech, Financials, Consumer & Healthcare",
    plainSummary: "The classic S&P 500 benchmark tracking America's 500 biggest profitable companies.",
    bestFor: "Large-cap US exposure (note: VTI includes these exact 500 companies plus mid/small caps at 1/3 the fee).",
  },
  QQQ: {
    holdingsCount: "100 largest Nasdaq non-financials",
    topSectors: "Semiconductors, Software, AI & Big Tech (~60%+)",
    plainSummary: "Concentrated growth basket with higher historical return AND much sharper bear-market drops.",
    bestFor: "Optional small growth tilt—not a full replacement for diversified VTI + VXUS.",
  },
  FFIJX: {
    holdingsCount: "Fidelity Global All-in-One Index",
    topSectors: "54% US Stocks, 36% Intl Stocks, 10% Bonds",
    plainSummary: "Single-ticket 2065 Target-Date Index Fund that rebalances itself and gradually adds bonds toward retirement.",
    bestFor: "Hands-off Fidelity Roth IRA investors wanting zero manual rebalancing.",
  },
  VLXVX: {
    holdingsCount: "Vanguard Global All-in-One Index",
    topSectors: "54% US Stocks, 36% Intl Stocks, 10% Bonds",
    plainSummary: "Vanguard's automated 2065 target-retirement index portfolio inside one ticker.",
    bestFor: "Hands-off Vanguard investors wanting one-fund simplicity.",
  },
  SWYOX: {
    holdingsCount: "Schwab Global All-in-One Index",
    topSectors: "~55% US Stocks, ~35% Intl Stocks, ~10% Bonds",
    plainSummary: "Schwab's ultra-low-fee 2065 target-date index mutual fund supporting $1 automated investing.",
    bestFor: "Schwab users who want automatic dollar-based investing every payday.",
  },
};

export const LAUNCH_CHECKLIST_ITEMS = [
  { id: "chk_ef", text: "Build starter cash reserve in a High-Yield Savings Account (HYSA)" },
  { id: "chk_401k", text: "Turn on employer 401(k) contribution at least up to full company match" },
  { id: "chk_apr", text: "Set autopay + extra snowball/avalanche payments on any >7% APR credit cards" },
  { id: "chk_ira", text: "Open a Roth IRA (Fidelity, Vanguard, or Schwab) and link your checking account" },
  { id: "chk_auto", text: "Enable automatic monthly fractional ETF buys + Dividend Reinvestment (DRIP)" },
];

export const HOW_TO_INVEST_STEPS = [
  {
    badge: "Step 1 • Where to Open",
    title: "Use tax-advantaged accounts before a normal brokerage",
    body: "1) Contribute to your employer 401(k) up to the full match (instant 100% return; 2026 limit: $24,500/yr). 2) Open a Roth IRA at Fidelity, Vanguard, or Schwab (2026 cap: $7,500/yr or $625/mo) for tax-free retirement growth.",
  },
  {
    badge: "Step 2 • What to Buy",
    title: "Pick low-fee broad Index Funds or ETFs — not single stocks",
    body: "Use a single 2065 Target-Date Index Fund (FFIJX / VLXVX / SWYOX) or a 3-Fund ETF mix (VTI + VXUS + BND) with ultra-low expense ratios (0.03%–0.12%).",
  },
  {
    badge: "Step 3 • How to Automate",
    title: "Set automatic monthly transfers (Dollar-Cost Averaging)",
    body: "Schedule auto-investing right after payday using fractional shares. When markets dip, your fixed dollars buy more shares automatically. Turn on DRIP to reinvest dividends.",
  },
  {
    badge: "Step 4 • Credit & Debt Rules",
    title: "Protect your credit score while clearing >7% APR debt",
    body: "Pay every bill on time (35% of score) and keep card balances below 10–30% of limits (30% of score). Clear >7% APR debt first, then roll freed payments into your portfolio.",
  },
];

export const GLOSSARY_ITEMS = [
  { term: "Net Paystub (Take-Home)", cat: "Cash Flow", def: "The actual dollars deposited to your bank after taxes, insurance, and payroll deductions." },
  { term: "Monthly Leftover Cash", cat: "Cash Flow", def: "Monthly Net Income minus living expenses and minimum debt payments." },
  { term: "Emergency Fund (HYSA)", cat: "Cash Flow", def: "FDIC-insured high-yield cash cushion so unexpected bills don't land on a high-APR card." },
  { term: "50 / 30 / 20 Rule", cat: "Cash Flow", def: "Target split: ≤50% fixed essentials & minimums, ≥20% debt payoff & investing, ~30% flexible living." },
  { term: "APR (Annual Percentage Rate)", cat: "Debt & Credit", def: "Yearly borrowing cost. Clearing 22% APR debt yields a guaranteed 22% risk-free return." },
  { term: "Credit Utilization", cat: "Debt & Credit", def: "Card Balance ÷ Credit Limit. Under 30% protects your score; under 10% is optimal." },
  { term: "Avalanche vs. Snowball", cat: "Debt & Credit", def: "Avalanche pays highest APR first (saves most $); Snowball pays smallest balance first (quick wins)." },
  { term: "4% Safe Withdrawal Rule", cat: "Retirement", def: "Withdrawing 4% of your portfolio in year 1 (adjusted for inflation) historically sustains 30+ years of retirement." },
  { term: "Expense Ratio Fee Drag", cat: "Investing", def: "Even a 0.70% higher annual mutual fund fee quietly drains hundreds of thousands of dollars over 40 years." },
  { term: "CAGR & Sharpe Ratio", cat: "Markets", def: "CAGR is average annual compounded growth. Sharpe measures return above cash per unit of risk/volatility." },
  { term: "Max Drawdown", cat: "Markets", def: "Worst peak-to-trough drop in an asset's history—shows how rough a crash actually felt." },
  { term: "Index Fund / ETF (VTI, VXUS, BND)", cat: "Investing", def: "Low-fee baskets owning thousands of US stocks, international stocks, or US bonds in one ticker." },
  { term: "Roth IRA & 401(k) Match", cat: "Investing", def: "2026 IRS caps: $24,500/yr 401(k) employee limit and $7,500/yr ($625/mo) Roth IRA limit under age 50." },
  { term: "Real $ (Inflation-Adjusted)", cat: "Simulation", def: "Future wealth translated into TODAY'S purchasing power (assuming 2.5%/yr inflation)." },
  { term: "Walk-Forward Validation", cat: "Quant AI", def: "Testing an ML model strictly on unseen future dates after a purge gap—prevents backtest cheating." },
];
