export type PayFrequency = "weekly" | "biweekly" | "semimonthly" | "monthly";
export type DebtCategory = "credit_card" | "auto" | "student" | "personal" | "other";
export type SpendingCategory =
  | "housing"
  | "utilities"
  | "groceries"
  | "transport"
  | "dining"
  | "subscriptions"
  | "shopping"
  | "other";
export type CreditTier = "none" | "building" | "fair" | "good" | "excellent";
export type PayoffStrategy = "avalanche" | "snowball";
export type BrokerageId = "fidelity" | "vanguard" | "schwab";
export type InvestStyle = "three_fund" | "one_fund";
export type TargetPortfolio = "All-Stock Growth" | "Classic 20s (90/10)" | "Balanced Growth (80/20)";
export type MainViewId = "cashflow" | "execute" | "markets" | "forecast";
export type DollarsMode = "real" | "nominal";
export type LearnView = "howto" | "glossary";
export type AuthMode = "signin" | "signup" | "magic";

export interface IncomeSource {
  label: string;
  paystub_net: number;
  frequency: PayFrequency;
}

export interface Expenses {
  rent: number;
  utilities: number;
  groceries: number;
  transport: number;
  other: number;
}

export interface SpendingItem {
  merchant: string;
  amount: number;
  category: SpendingCategory;
}

export interface DebtItem {
  category: DebtCategory;
  name: string;
  balance: number;
  apr: number;
  min_payment: number;
  credit_limit: number;
}

export interface Holdings {
  VTI: number;
  VXUS: number;
  BND: number;
}

export interface ExecutionConfig {
  brokerage: BrokerageId;
  invest_style: InvestStyle;
  target_portfolio: TargetPortfolio;
  has_401k_match: boolean;
  match_monthly_cap: number;
  holdings: Holdings;
  rebalance_deposit: number;
  checklist: Record<string, boolean>;
}

export interface InvestingConfig {
  initial: number;
  monthly_invest: number;
  years: number;
  roll_freed_debt: boolean;
  adjust_contrib_for_inflation: boolean;
  inflation: number;
  execution: ExecutionConfig;
}

export interface PlanState {
  incomes: IncomeSource[];
  extra_income: number;
  expenses: Expenses;
  spending_items?: SpendingItem[];
  use_itemized_spending?: boolean;
  debts: DebtItem[];
  credit_tier: CreditTier;
  strategy: PayoffStrategy;
  extra_debt_pct: number;
  emergency_fund_current: number;
  emergency_fund_target: number;
  investing: InvestingConfig;
}

export interface CashflowBreakdown {
  rent: number;
  bills_and_living: number;
  debt_minimums: number;
  debt_accelerated: number;
  investing_now: number;
  remaining_buffer: number;
}

export interface HealthPillar {
  name: string;
  score: number;
  max: number;
}

export interface FinancialHealth {
  score: number;
  label: string;
  tone: "good" | "info" | "warn";
  months_runway: number;
  next_boost: string;
  pillars: HealthPillar[];
  budget_50_30_20: {
    needs_pct: number;
    wealth_pct: number;
    flex_pct: number;
  };
}

export interface DebtVsInvestItem {
  name: string;
  category: string;
  balance: number;
  apr: number;
  monthly_interest: number;
  verdict: string;
  tone: "good" | "warn" | "danger";
  reason: string;
}

export interface DebtWhatIfScenario {
  months: number;
  months_saved: number;
  interest_saved: number;
}

export interface DebtWhatIf {
  has_debt: boolean;
  alt_strategy?: PayoffStrategy;
  alt_months?: number;
  alt_interest?: number;
  plus_100?: DebtWhatIfScenario;
  plus_250?: DebtWhatIfScenario;
}

export interface PayoffOrderItem {
  name: string;
  category: string;
  apr: number;
  payoff_month: number | null;
  remaining_balance?: number;
  interest_paid: number;
}

export interface DebtTimelinePoint {
  month: number;
  remaining_balance: number;
}

export interface GuidanceActionStep {
  priority: string;
  tone: string;
  title: string;
  detail: string;
}

export interface CreditTip {
  tag: string;
  tone: string;
  title: string;
  detail: string;
}

export interface ExecutionAccount {
  bucket: string;
  monthly_dollars: number;
  annual_limit: number | null;
  why: string;
}

export interface ExecutionOrder {
  symbol: string;
  name: string;
  weight_pct: number;
  dollars: number;
  live_price: number | null;
  est_shares: number | null;
}

export interface RebalanceRow {
  symbol: string;
  current_dollars: number;
  current_pct: number;
  target_pct: number;
  buy_dollars: number;
  post_pct: number;
}

export interface WealthCurvePoint {
  year: number;
  p10: number;
  value: number;
  p90: number;
  p10_nominal?: number;
  value_nominal?: number;
  p90_nominal?: number;
}

export interface PortfolioProjection {
  name: string;
  allocation: string;
  p10_real: number;
  p50_real: number;
  p90_real: number;
  p10_nominal?: number;
  p50_nominal: number;
  p90_nominal?: number;
  curve: WealthCurvePoint[];
}

export interface WealthMilestone {
  year: number;
  contributed_real: number;
  contributed_nominal: number;
  balance_real: number;
  balance_nominal: number;
}

export interface FeeComparison {
  low_fee_pct: number;
  high_fee_pct: number;
  low_fee_real: number;
  high_fee_real: number;
  low_fee_nominal: number;
  high_fee_nominal: number;
  fee_savings_real: number;
  fee_savings_nominal: number;
}

export interface CostOfWaitingPoint {
  delay_years: number;
  final_real: number;
  final_nominal: number;
}

export interface SpendingCategorySummary {
  key: SpendingCategory;
  label: string;
  amount: number;
  pct_of_income: number;
  benchmark_pct: number;
  essential: boolean;
  status: "healthy" | "watch" | "over";
  trim_monthly: number;
  tip: string;
}

export interface SpendingAuditItem {
  merchant: string;
  category: SpendingCategory;
  category_label: string;
  amount: number;
  pct_of_income: number;
  essential: boolean;
  tag: string;
}

export interface SpendingAudit {
  total_spending: number;
  needs_total: number;
  wants_total: number;
  needs_pct: number;
  wants_pct: number;
  savings_rate_pct: number;
  item_count: number;
  categories: SpendingCategorySummary[];
  items: SpendingAuditItem[];
  verdict: {
    status: string;
    tone: "good" | "info" | "warn" | "danger";
    headline: string;
    detail: string;
    potential_monthly_save: number;
    save_40y_impact: number;
  };
}

export interface PlanResponse {
  cashflow: {
    monthly_income: number;
    monthly_expenses: number;
    total_min_payments: number;
    free_cash_flow: number;
    extra_for_debt: number;
    unallocated_buffer: number;
    post_debt_invest_capacity: number;
    emergency_gap: number;
    emergency_months: number;
    breakdown: CashflowBreakdown;
  };
  health: FinancialHealth;
  spending_audit?: SpendingAudit;
  credit: {
    card_count: number;
    total_card_balance: number;
    total_credit_limit: number;
    utilization_pct: number | null;
    paydown_for_30_pct: number;
    paydown_for_10_pct: number;
  };
  debt_plan: {
    total_debt: number;
    high_interest_debt: number;
    months: number;
    total_interest: number;
    min_only_months: number;
    min_only_interest: number;
    min_only_capped?: boolean;
    interest_saved: number;
    months_saved: number;
    payoff_order: PayoffOrderItem[];
    timeline: DebtTimelinePoint[];
    min_only_timeline: DebtTimelinePoint[];
    high_interest_months: number;
    underfunded_debts: string[];
  };
  debt_whatif?: DebtWhatIf;
  debt_vs_invest?: DebtVsInvestItem[];
  guidance: {
    needs_pct: number;
    recommended_full_ef: number;
    action_steps: GuidanceActionStep[];
    credit_tips: CreditTip[];
  };
  execution: {
    monthly_total: number;
    brokerage_name: string;
    invest_style: InvestStyle;
    target_portfolio: string;
    accounts: ExecutionAccount[];
    orders: ExecutionOrder[];
  };
  rebalance: {
    current_total: number;
    future_total: number;
    rows: RebalanceRow[];
  };
  investing: {
    initial: number;
    phase1_monthly: number;
    phase2_monthly: number;
    switch_month: number;
    years: number;
    adjust_contrib_for_inflation: boolean;
    total_contributed: number;
    total_contributed_nominal?: number;
    inflation_rate?: number;
    safe_monthly_real?: number;
    safe_monthly_nominal?: number;
    milestones?: WealthMilestone[];
    fee_comparison?: FeeComparison;
    cost_of_waiting?: CostOfWaitingPoint[];
    portfolios: PortfolioProjection[];
  };
}

export interface MarketPoint {
  t: number;
  date: string;
  price: number;
  adj: number;
}

export interface AssetMetrics {
  cagr: number;
  ann_vol: number;
  sharpe: number;
  max_drawdown: number;
  ret_1m: number | null;
  ret_3m: number | null;
  ret_6m: number | null;
  ret_1y: number | null;
  ret_5y: number | null;
  ret_all: number;
}

export interface MarketAsset {
  symbol: string;
  name: string;
  role: string;
  expense: string;
  latest_price: number;
  prev_close?: number;
  day_change?: number;
  day_change_pct?: number;
  market_state?: string;
  intraday_points?: MarketPoint[];
  points: MarketPoint[];
  metrics: AssetMetrics;
}

export interface PredictiveDriver {
  feature: string;
  raw_display: string;
  impact: number;
  effect: "bullish" | "caution";
}

export interface NNRanking {
  rank: number;
  symbol: string;
  name: string;
  role: string;
  price: number;
  expense: string;
  nn_score: number;
  pred_risk_adj_13w: number;
  mom_13w_pct: number;
  mom_52w_pct: number;
  vol_52w_pct: number;
  drawdown_52w_pct: number;
  cagr_pct: number;
  sharpe: number;
  regime?: { label: string; tone: string };
  top_drivers?: PredictiveDriver[];
}

export interface LiveQuote {
  symbol: string;
  latest_price: number;
  prev_close: number;
  day_change: number;
  day_change_pct: number;
  market_state: string;
  intraday_points: MarketPoint[];
}

export interface LiveQuotesPayload {
  source: string;
  fetched_at: string | null;
  fetched_epoch: number;
  market_state: string;
  status: string;
  quotes: Record<string, LiveQuote>;
  errors?: string[];
}

export interface PredictOutlookResponse {
  symbol: string;
  name: string;
  role: string;
  latest_price: number;
  horizon_weeks: number;
  horizon_label: string;
  amount: number;
  nn_score: number;
  regime: { label: string; tone: string };
  prediction: {
    bear_ret_pct: number;
    base_ret_pct: number;
    bull_ret_pct: number;
    bear_val: number;
    base_val: number;
    bull_val: number;
  };
  validation: {
    oos_directional_accuracy_pct: number;
    train_samples: number;
    test_samples: number;
    purge_gap_weeks: number;
  };
  top_drivers: PredictiveDriver[];
  analogs: Array<{
    date: string;
    similarity_pct: number;
    subsequent_ret_pct: number;
    projected_val: number;
  }>;
  stress_scenarios: Array<{
    label: string;
    ret_pct: number;
    value: number;
    tone: string;
  }>;
  fan: Array<{
    week: number;
    label: string;
    p10_val: number;
    p50_val: number;
    p90_val: number;
  }>;
}

export interface PortfolioBacktest {
  name: string;
  years_tested: number;
  growth_of_10k: number;
  cagr: number;
  ann_vol: number;
  sharpe: number;
  max_drawdown: number;
  curve?: Array<{ date: string; value: number }>;
}

export interface MarketPayload {
  source: string;
  fetched_at: string | null;
  fetched_epoch: number;
  status: string;
  assets: Record<string, MarketAsset>;
  portfolio_backtests: PortfolioBacktest[];
  nn?: {
    available: boolean;
    reason?: string;
    architecture?: string;
    methodology_note?: string;
    validation?: {
      train_samples: number;
      test_samples: number;
      train_end_date: string;
      test_start_date: string;
      test_end_date: string;
      purge_gap_weeks: number;
      oos_directional_accuracy_pct: number;
      oos_mae_sharpe_units: number;
      oos_top_pick_avg_13w_pct: number;
      oos_equal_weight_avg_13w_pct: number;
    };
    rankings?: NNRanking[];
  };
}

export interface OcrCapabilities {
  macosVision: boolean;
  gemini: boolean;
  pypdf: boolean;
  clientOcrFallback: boolean;
  maxUploadBytes: number;
}

export interface ParsedPaystubResult {
  employer: string | null;
  net_pay: number | null;
  gross_pay: number | null;
  frequency: PayFrequency | null;
  confidence: string;
  engine: string;
  warning?: string;
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  pillLabel?: string;
  desc: string;
}
