import { useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type {
  CreditTier,
  DebtCategory,
  PayFrequency,
  PayoffStrategy,
  ParsedPaystubResult,
  PlanResponse,
  PlanState,
} from "../../types/planner";
import type { ChartPalette } from "../../hooks/useElementSize";
import {
  CREDIT_TIER_OPTIONS,
  DEBT_CAT_OPTIONS,
  FREQ_OPTIONS,
  STRATEGY_OPTIONS,
} from "../../data/presets";
import { scanPaystubUpload } from "../../services/api";
import { getCapabilities, recordPaystubScan } from "../../services/cloud";
import { fmtMonths, fmtTargetMonthYear, fmtUSD, fmtUSDExact } from "../../utils/format";
import { CustomSelect } from "../common/CustomSelect";
import { TipButton } from "../common/Tooltip";
import { CashflowDonut } from "../charts/CashflowDonut";
import { DebtBurndownChart } from "../charts/DebtBurndownChart";

interface CashflowViewProps {
  active: boolean;
  state: PlanState;
  plan: PlanResponse | null;
  user: User | null;
  palette: ChartPalette;
  onUpdateState: (updater: (prev: PlanState) => PlanState, options?: { syncNow?: boolean }) => void;
  onUpdateMonthlyInvest: (val: number) => void;
  onJumpToExecute: () => void;
}

const SAFE_TONES = new Set(["good", "warn", "danger", "info"]);

export function CashflowView({
  active,
  state,
  plan,
  user,
  palette,
  onUpdateState,
  onUpdateMonthlyInvest,
  onJumpToExecute,
}: CashflowViewProps) {
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [adviceTab, setAdviceTab] = useState<"plan" | "health" | "compare" | "credit">("plan");
  const [yearsWarn, setYearsWarn] = useState(false);
  const [debtHoverText, setDebtHoverText] = useState(
    "Hover or drag across the chart to compare payoff dates"
  );

  // Paystub scanner local UI state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [archiveVault, setArchiveVault] = useState(false);
  const [scanPreview, setScanPreview] = useState<{
    employer: string;
    netPay: string;
    frequency: PayFrequency;
    confidence: string;
    engine: string;
    warning?: string;
    file: File;
    rawParsed: ParsedPaystubResult;
  } | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    setScanPreview(null);
    setScanStatus({ text: `Scanning "${file.name}"...`, isError: false });

    try {
      const caps = getCapabilities();
      const { parsed, uploadFile } = await scanPaystubUpload(file, caps, (msg) =>
        setScanStatus({ text: msg, isError: false })
      );
      setScanStatus(null);
      setScanPreview({
        employer: parsed.employer || "Paystub",
        netPay: parsed.net_pay != null ? String(parsed.net_pay) : "",
        frequency: parsed.frequency || "biweekly",
        confidence: parsed.confidence || "medium",
        engine: parsed.engine || "",
        warning: parsed.warning,
        file: uploadFile,
        rawParsed: parsed,
      });
    } catch (err) {
      setScanStatus({
        text: err instanceof Error ? err.message : "Unable to read file. Try a clearer PDF/photo or enter Net Pay manually.",
        isError: true,
      });
    } finally {
      setScanning(false);
    }
  };

  const commitScan = async (replacePrimary: boolean) => {
    if (!scanPreview) return;
    const label = scanPreview.employer.trim() || "Scanned Paystub";
    const netVal = Math.max(0, Number(scanPreview.netPay || 0));
    const freq = scanPreview.frequency || "biweekly";

    onUpdateState(
      (prev) => {
        const nextIncomes = [...prev.incomes];
        if (replacePrimary && nextIncomes.length > 0) {
          nextIncomes[0] = { label, paystub_net: netVal, frequency: freq };
        } else {
          nextIncomes.push({ label, paystub_net: netVal, frequency: freq });
        }
        return { ...prev, incomes: nextIncomes };
      },
      { syncNow: true }
    );

    if (user) {
      try {
        await recordPaystubScan(
          scanPreview.file,
          { ...scanPreview.rawParsed, employer: label, net_pay: netVal, frequency: freq },
          archiveVault
        );
      } catch {
        // Non-blocking cloud archive log
      }
    }

    setScanPreview(null);
  };

  const cf = plan?.cashflow;
  const dp = plan?.debt_plan;
  const cr = plan?.credit;
  const guidance = plan?.guidance;
  const inv = plan?.investing;
  const health = plan?.health;
  const whatif = plan?.debt_whatif;
  const dvi = plan?.debt_vs_invest || [];

  const isStepVisible = (step: 1 | 2 | 3 | 4) => showAllSteps || activeStep === step;

  return (
    <section className={`app-view ${active ? "is-active" : ""}`} id="view-cashflow" role="tabpanel">
      <div className="split-layout">
        <div className={`col-stack ${showAllSteps ? "show-all-steps" : ""}`}>
          <div className="step-pill-bar">
            <div className="step-tabs" id="step-tabs" role="tablist" aria-label="Setup Steps">
              {(
                [
                  [1, "1. Income"],
                  [2, "2. Bills"],
                  [3, "3. Debt & Credit"],
                  [4, "4. Investing"],
                ] as const
              ).map(([num, label]) => {
                const isSel = activeStep === num;
                return (
                  <button
                    key={num}
                    type="button"
                    role="tab"
                    aria-selected={isSel}
                    data-step={num}
                    className={`step-tab ${isSel ? "is-active" : ""}`}
                    onClick={() => {
                      setShowAllSteps(false);
                      setActiveStep(num);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              id="toggle-all-steps"
              className="link-btn"
              onClick={() => setShowAllSteps((prev) => !prev)}
            >
              {showAllSteps ? "Step View" : "Show All"}
            </button>
          </div>

          {/* Step 1: Take-Home Pay */}
          <section className={`surface step-panel ${isStepVisible(1) ? "is-active" : ""}`} data-step-panel="1">
            <div className="surface-head">
              <div>
                <h2>Your Take-Home Pay</h2>
                <p className="subcopy">Enter what hits your bank account after taxes, or scan a paystub.</p>
              </div>
              <button
                type="button"
                id="add-income-btn"
                className="soft-btn"
                onClick={() =>
                  onUpdateState((prev) => ({
                    ...prev,
                    incomes: [
                      ...prev.incomes,
                      { label: `Income ${prev.incomes.length + 1}`, paystub_net: 1200, frequency: "biweekly" },
                    ],
                  }))
                }
              >
                + Add Job / Partner
              </button>
            </div>

            <div className="scan-banner">
              <div className="scan-banner-text">
                <strong>Skip typing — scan a paystub</strong>
                <span>Upload a PDF or snap a photo to auto-fill pay &amp; schedule</span>
              </div>
              <div className="scan-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  id="paystub-file-input"
                  accept="application/pdf,image/*"
                  hidden
                  onChange={(e) => {
                    handleFileSelected(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  id="paystub-camera-input"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    handleFileSelected(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  id="upload-paystub-btn"
                  className="soft-btn"
                  disabled={scanning}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload PDF / Photo
                </button>
                <button
                  type="button"
                  id="camera-paystub-btn"
                  className="primary-soft-btn"
                  disabled={scanning}
                  onClick={() => cameraInputRef.current?.click()}
                >
                  Use Camera
                </button>
              </div>
            </div>

            {user && (
              <label className="checkbox-row scan-vault-opt" id="vault-option-row">
                <input
                  type="checkbox"
                  id="archive_paystub_vault"
                  checked={archiveVault}
                  onChange={(e) => setArchiveVault(e.target.checked)}
                />
                <span>Save copy privately in my Supabase Paystub Vault</span>
              </label>
            )}

            {scanStatus && (
              <div
                id="scan-status"
                className={`scan-status ${scanStatus.isError ? "is-error" : ""}`}
                aria-live="polite"
              >
                {scanStatus.text}
              </div>
            )}

            {scanPreview && (
              <div id="scan-preview" className="scan-preview">
                <div className="scan-preview-head">
                  <span
                    className={`pill-tag ${scanPreview.netPay !== "" ? "tone-good" : "tone-warn"}`}
                    id="scan-confidence-tag"
                  >
                    {scanPreview.netPay !== ""
                      ? `Paystub Detected (${scanPreview.confidence} confidence)`
                      : scanPreview.warning || "Could not read Net Pay — enter manually below"}
                  </span>
                  <span className="muted small" id="scan-engine-tag">
                    {scanPreview.engine}
                  </span>
                </div>

                <div className="field-grid cols-3" style={{ marginTop: 10 }}>
                  <label>
                    Employer
                    <input
                      type="text"
                      id="scan_employer"
                      placeholder="Employer"
                      value={scanPreview.employer}
                      onChange={(e) =>
                        setScanPreview((prev) => (prev ? { ...prev, employer: e.target.value } : prev))
                      }
                    />
                  </label>
                  <label>
                    Net Pay ($)
                    <input
                      type="number"
                      id="scan_net_pay"
                      min={0}
                      step={10}
                      value={scanPreview.netPay}
                      onChange={(e) =>
                        setScanPreview((prev) => (prev ? { ...prev, netPay: e.target.value } : prev))
                      }
                    />
                  </label>
                  <div className="field-label">
                    <span>Pay Schedule</span>
                    <CustomSelect<PayFrequency>
                      id="scan-freq-select"
                      options={FREQ_OPTIONS}
                      value={scanPreview.frequency}
                      onChange={(frequency) =>
                        setScanPreview((prev) => (prev ? { ...prev, frequency } : prev))
                      }
                    />
                  </div>
                </div>

                <div className="scan-preview-btns">
                  <button
                    type="button"
                    id="apply-scan-replace"
                    className="btn-primary"
                    onClick={() => commitScan(true)}
                  >
                    Apply to Primary Pay
                  </button>
                  <button
                    type="button"
                    id="apply-scan-add"
                    className="soft-btn"
                    onClick={() => commitScan(false)}
                  >
                    + Add as Second Income
                  </button>
                  <button
                    type="button"
                    id="dismiss-scan-btn"
                    className="link-btn"
                    onClick={() => setScanPreview(null)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            <div id="income-list" className="dynamic-list" style={{ marginTop: 12 }}>
              {state.incomes.map((inc, idx) => (
                <div key={idx} className="income-row">
                  <label>
                    Job / Person
                    <input
                      type="text"
                      maxLength={60}
                      data-field="label"
                      value={inc.label}
                      onChange={(e) =>
                        onUpdateState((prev) => {
                          const next = [...prev.incomes];
                          next[idx] = { ...next[idx], label: e.target.value };
                          return { ...prev, incomes: next };
                        })
                      }
                    />
                  </label>
                  <label>
                    Net Pay ($)
                    <input
                      type="number"
                      min={0}
                      step={50}
                      data-field="paystub_net"
                      value={inc.paystub_net}
                      onChange={(e) =>
                        onUpdateState((prev) => {
                          const next = [...prev.incomes];
                          next[idx] = {
                            ...next[idx],
                            paystub_net: Math.max(0, Number(e.target.value || 0)),
                          };
                          return { ...prev, incomes: next };
                        })
                      }
                    />
                  </label>
                  <div className="field-label">
                    <span>Schedule</span>
                    <CustomSelect<PayFrequency>
                      options={FREQ_OPTIONS}
                      value={inc.frequency}
                      onChange={(frequency) =>
                        onUpdateState((prev) => {
                          const next = [...prev.incomes];
                          next[idx] = { ...next[idx], frequency };
                          return { ...prev, incomes: next };
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-remove"
                    aria-label="Remove income source"
                    title="Remove income"
                    onClick={() =>
                      onUpdateState((prev) => {
                        const next = [...prev.incomes];
                        if (next.length > 1) next.splice(idx, 1);
                        else next[0] = { ...next[0], paystub_net: 0 };
                        return { ...prev, incomes: next };
                      })
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="field-grid cols-1" style={{ marginTop: 12 }}>
              <label>
                Extra Monthly Income or Side Work ($/mo)
                <input
                  type="number"
                  id="extra_income"
                  min={0}
                  step={50}
                  value={state.extra_income}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      extra_income: Math.max(0, Number(e.target.value || 0)),
                    }))
                  }
                />
              </label>
            </div>

            <div className="step-footer">
              <span />
              <button type="button" className="btn-primary" onClick={() => setActiveStep(2)}>
                Continue to Monthly Bills →
              </button>
            </div>
          </section>

          {/* Step 2: Living Bills */}
          <section className={`surface step-panel ${isStepVisible(2) ? "is-active" : ""}`} data-step-panel="2">
            <div className="surface-head">
              <div>
                <h2>Essential Monthly Bills</h2>
                <p className="subcopy">Rent, food, and utilities before debt payoff or investing.</p>
              </div>
              <span className="soft-pill num" id="needs-pct-tag">
                {guidance?.needs_pct ?? 0}% of pay
              </span>
            </div>

            <div className="field-grid cols-2">
              {(
                [
                  ["rent", "Rent / Mortgage ($)", 25],
                  ["utilities", "Utilities & Internet ($)", 10],
                  ["groceries", "Groceries ($)", 25],
                  ["transport", "Gas, Transit & Insurance ($)", 25],
                  ["other", "Phone & Subscriptions ($)", 10],
                ] as const
              ).map(([field, label, step]) => (
                <label key={field}>
                  {label}
                  <input
                    type="number"
                    id={`exp_${field}`}
                    min={0}
                    step={step}
                    value={state.expenses[field]}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        expenses: {
                          ...prev.expenses,
                          [field]: Math.max(0, Number(e.target.value || 0)),
                        },
                      }))
                    }
                  />
                </label>
              ))}
            </div>

            <div className="step-footer">
              <button type="button" className="soft-btn" onClick={() => setActiveStep(1)}>
                ← Back
              </button>
              <button type="button" className="btn-primary" onClick={() => setActiveStep(3)}>
                Continue to Debt &amp; Credit →
              </button>
            </div>
          </section>

          {/* Step 3: Debts & Credit */}
          <section className={`surface step-panel ${isStepVisible(3) ? "is-active" : ""}`} data-step-panel="3">
            <div className="surface-head">
              <div>
                <h2>Debts &amp; Credit Health</h2>
                <p className="subcopy">Leave blank if debt-free. High-rate cards (&gt;7% APR) get prioritized first.</p>
              </div>
              <button
                type="button"
                id="add-debt-btn"
                className="soft-btn"
                onClick={() =>
                  onUpdateState((prev) => ({
                    ...prev,
                    debts: [
                      ...prev.debts,
                      {
                        category: "credit_card",
                        name: "Credit Card",
                        balance: 1500,
                        apr: 19.9,
                        min_payment: 50,
                        credit_limit: 3000,
                      },
                    ],
                  }))
                }
              >
                + Add Debt
              </button>
            </div>

            <div className="field-grid cols-2" style={{ marginBottom: 12 }}>
              <div className="field-label">
                <span>Current Credit Score</span>
                <CustomSelect<CreditTier>
                  id="credit-tier-select"
                  options={CREDIT_TIER_OPTIONS}
                  value={state.credit_tier}
                  onChange={(credit_tier) => onUpdateState((prev) => ({ ...prev, credit_tier }))}
                />
              </div>

              <div className="field-label">
                <span>
                  Payoff Style{" "}
                  <TipButton
                    tip="Avalanche clears the highest interest rate first (saves the most money). Snowball clears the smallest balance first (quickest momentum)."
                    ariaLabel="Explain payoff style"
                  />
                </span>
                <CustomSelect<PayoffStrategy>
                  id="strategy-select"
                  options={STRATEGY_OPTIONS}
                  value={state.strategy}
                  onChange={(strategy) => onUpdateState((prev) => ({ ...prev, strategy }))}
                />
              </div>
            </div>

            <div id="debt-list" className="dynamic-list">
              {!state.debts.length ? (
                <div className="empty-state">
                  No debts listed — click <strong>+ Add Debt</strong> to add cards or loans.
                </div>
              ) : (
                state.debts.map((d, idx) => {
                  const isCard = d.category === "credit_card";
                  const bal = Math.max(0, Number(d.balance || 0));
                  const apr = Math.max(0, Number(d.apr || 0));
                  const minPay = Math.max(0, Number(d.min_payment || 0));
                  const limit = Math.max(0, Number(d.credit_limit || 0));
                  const monthlyInt = bal * (apr / 100.0 / 12.0);
                  const underfundedFlag = bal > 0.01 && monthlyInt > 0 && minPay <= monthlyInt;
                  const missingLimitFlag = !underfundedFlag && isCard && bal > 0.01 && limit <= 0;

                  return (
                    <div key={idx} className="debt-card-row">
                      <div className="debt-row-top">
                        <div className="field-label">
                          <span>Type</span>
                          <CustomSelect<DebtCategory>
                            options={DEBT_CAT_OPTIONS}
                            value={d.category}
                            onChange={(category) =>
                              onUpdateState((prev) => {
                                const next = [...prev.debts];
                                next[idx] = {
                                  ...next[idx],
                                  category,
                                  credit_limit: category === "credit_card" ? next[idx].credit_limit : 0,
                                };
                                return { ...prev, debts: next };
                              })
                            }
                          />
                        </div>
                        <label>
                          Account Name
                          <input
                            type="text"
                            maxLength={60}
                            data-field="name"
                            value={d.name}
                            onChange={(e) =>
                              onUpdateState((prev) => {
                                const next = [...prev.debts];
                                next[idx] = { ...next[idx], name: e.target.value };
                                return { ...prev, debts: next };
                              })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="btn-remove"
                          aria-label="Remove debt account"
                          title="Remove debt"
                          onClick={() =>
                            onUpdateState((prev) => {
                              const next = [...prev.debts];
                              next.splice(idx, 1);
                              return { ...prev, debts: next };
                            })
                          }
                        >
                          ✕
                        </button>
                      </div>

                      <div className={`debt-row-nums ${isCard ? "" : "no-limit"}`}>
                        <label>
                          Balance ($)
                          <input
                            type="number"
                            min={0}
                            step={100}
                            data-field="balance"
                            value={d.balance}
                            onChange={(e) =>
                              onUpdateState((prev) => {
                                const next = [...prev.debts];
                                next[idx] = { ...next[idx], balance: Math.max(0, Number(e.target.value || 0)) };
                                return { ...prev, debts: next };
                              })
                            }
                          />
                        </label>
                        <label>
                          APR (%)
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.1}
                            data-field="apr"
                            value={d.apr}
                            onChange={(e) =>
                              onUpdateState((prev) => {
                                const next = [...prev.debts];
                                next[idx] = {
                                  ...next[idx],
                                  apr: Math.min(100, Math.max(0, Number(e.target.value || 0))),
                                };
                                return { ...prev, debts: next };
                              })
                            }
                          />
                        </label>
                        <label>
                          Min Pay ($)
                          <input
                            type="number"
                            min={0}
                            step={10}
                            data-field="min_payment"
                            value={d.min_payment}
                            onChange={(e) =>
                              onUpdateState((prev) => {
                                const next = [...prev.debts];
                                next[idx] = { ...next[idx], min_payment: Math.max(0, Number(e.target.value || 0)) };
                                return { ...prev, debts: next };
                              })
                            }
                          />
                        </label>
                        {isCard && (
                          <label>
                            Credit Limit ($)
                            <input
                              type="number"
                              min={0}
                              step={100}
                              data-field="credit_limit"
                              value={d.credit_limit}
                              onChange={(e) =>
                                onUpdateState((prev) => {
                                  const next = [...prev.debts];
                                  next[idx] = { ...next[idx], credit_limit: Math.max(0, Number(e.target.value || 0)) };
                                  return { ...prev, debts: next };
                                })
                              }
                            />
                          </label>
                        )}
                      </div>

                      {underfundedFlag && (
                        <div className="debt-inline-flag is-danger">
                          Minimum payment ({fmtUSDExact(minPay)}) does not cover ~{fmtUSDExact(monthlyInt)}/mo interest — balance grows if unpaid.
                        </div>
                      )}
                      {missingLimitFlag && (
                        <div className="debt-inline-flag">
                          Add your Credit Limit to measure credit utilization %.
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="slider-card">
              <div className="slider-head">
                <span>Extra Leftover Cash Put Toward Debt</span>
                <strong className="num" id="extra-debt-pct-label">
                  {state.extra_debt_pct}%
                </strong>
              </div>
              <input
                type="range"
                id="extra_debt_pct"
                min={0}
                max={100}
                step={5}
                className="range-input"
                value={state.extra_debt_pct}
                onChange={(e) =>
                  onUpdateState((prev) => ({ ...prev, extra_debt_pct: Number(e.target.value || 0) }))
                }
              />
              <div className="slider-foot">
                <span>0% (Minimums only)</span>
                <span>100% (Max speed)</span>
              </div>
            </div>

            <div className="field-grid cols-2" style={{ marginTop: 12 }}>
              <label>
                Emergency Cash Saved ($)
                <input
                  type="number"
                  id="ef_current"
                  min={0}
                  step={100}
                  value={state.emergency_fund_current}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      emergency_fund_current: Math.max(0, Number(e.target.value || 0)),
                    }))
                  }
                />
              </label>
              <label>
                Starter Cash Goal ($)
                <input
                  type="number"
                  id="ef_target"
                  min={0}
                  step={100}
                  value={state.emergency_fund_target}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      emergency_fund_target: Math.max(0, Number(e.target.value || 0)),
                    }))
                  }
                />
              </label>
            </div>

            <div className="step-footer">
              <button type="button" className="soft-btn" onClick={() => setActiveStep(2)}>
                ← Back
              </button>
              <button type="button" className="btn-primary" onClick={() => setActiveStep(4)}>
                Continue to Investing →
              </button>
            </div>
          </section>

          {/* Step 4: Investing Pace */}
          <section className={`surface step-panel ${isStepVisible(4) ? "is-active" : ""}`} data-step-panel="4">
            <div className="surface-head">
              <div>
                <h2>Your Investing Pace</h2>
                <p className="subcopy">Start small while paying off debt, then automatically scale up once debt-free.</p>
              </div>
            </div>

            <div className="field-grid cols-3">
              <label>
                Starting ($)
                <input
                  type="number"
                  id="inv_initial"
                  min={0}
                  step={100}
                  value={state.investing.initial}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      investing: { ...prev.investing, initial: Math.max(0, Number(e.target.value || 0)) },
                    }))
                  }
                />
              </label>
              <label>
                Monthly Now ($)
                <input
                  type="number"
                  id="inv_monthly"
                  min={0}
                  step={50}
                  value={state.investing.monthly_invest}
                  onChange={(e) => onUpdateMonthlyInvest(Math.max(0, Number(e.target.value || 0)))}
                />
              </label>
              <label>
                Years to Grow
                <input
                  type="number"
                  id="inv_years"
                  min={5}
                  max={50}
                  step={1}
                  className={yearsWarn ? "field-warn" : ""}
                  value={state.investing.years}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      investing: { ...prev.investing, years: Number(e.target.value || 40) },
                    }))
                  }
                  onBlur={() => {
                    const raw = Number(state.investing.years || 40);
                    const clamped = Math.min(50, Math.max(5, Math.round(raw)));
                    if (raw !== clamped) {
                      setYearsWarn(true);
                      setTimeout(() => setYearsWarn(false), 1500);
                      onUpdateState((prev) => ({
                        ...prev,
                        investing: { ...prev.investing, years: clamped },
                      }));
                    }
                  }}
                />
              </label>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                id="roll_freed_debt"
                checked={state.investing.roll_freed_debt}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    investing: { ...prev.investing, roll_freed_debt: e.target.checked },
                  }))
                }
              />
              <span>Automatically roll old debt payments into investing once debt-free</span>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                id="adjust_contrib_inflation"
                checked={state.investing.adjust_contrib_for_inflation}
                onChange={(e) =>
                  onUpdateState((prev) => ({
                    ...prev,
                    investing: { ...prev.investing, adjust_contrib_for_inflation: e.target.checked },
                  }))
                }
              />
              <span>Keep monthly contributions steady in today&apos;s buying power (+2.5%/yr)</span>
            </label>

            <div className="callout-pill num" id="phase-banner">
              {inv && inv.switch_month > 0 && inv.phase2_monthly > inv.phase1_monthly
                ? `Now (Mos 1–${inv.switch_month}): ${fmtUSD(inv.phase1_monthly)}/mo → After Debt: ${fmtUSD(inv.phase2_monthly)}/mo`
                : inv
                  ? `Steady Plan: ${fmtUSD(inv.phase1_monthly)}/mo for ${inv.years} yrs`
                  : `Now: ${fmtUSD(state.investing.monthly_invest)}/mo → After Debt: ${fmtUSD(state.investing.monthly_invest)}/mo`}
            </div>

            <div className="step-footer" style={{ flexWrap: "wrap", gap: 8 }}>
              <button type="button" className="soft-btn" onClick={() => setActiveStep(3)}>
                ← Back
              </button>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  id="use-post-debt-btn"
                  className="primary-soft-btn"
                  onClick={() =>
                    onUpdateMonthlyInvest(Math.round((cf?.post_debt_invest_capacity ?? 0) * 0.5))
                  }
                >
                  Use 50% of Post-Debt Cash
                </button>
                <button type="button" className="btn-primary" data-jump-view="execute" onClick={onJumpToExecute}>
                  See How to Invest →
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Rocket Money Visuals & Guidance */}
        <div className="col-stack">
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Where Your Paycheck Goes</h2>
                <p className="subcopy">Monthly breakdown of bills, debt payoff, and savings.</p>
              </div>
              <button type="button" className="primary-soft-btn" data-jump-view="execute" onClick={onJumpToExecute}>
                See How to Invest →
              </button>
            </div>

            <CashflowDonut
              breakdown={cf?.breakdown}
              monthlyIncome={cf?.monthly_income ?? 0}
              freeCashFlow={cf?.free_cash_flow ?? 0}
              palette={palette}
            />

            {health?.budget_50_30_20 && (cf?.monthly_income ?? 0) > 0 && (
              <div className="rule-bar-wrap">
                <div className="rule-bar-head">
                  <strong>
                    50 / 30 / 20 Paycheck Check{" "}
                    <TipButton
                      tip="Guideline: keep fixed essentials & minimum debt under 50%, put at least 20% toward debt payoff + investing, and keep ~30% for flexible spending."
                      ariaLabel="Explain 50/30/20 rule"
                    />
                  </strong>
                  <span className="muted num">
                    Needs {health.budget_50_30_20.needs_pct}% • Wealth {health.budget_50_30_20.wealth_pct}% • Flex{" "}
                    {health.budget_50_30_20.flex_pct}%
                  </span>
                </div>
                <div className="rule-bar-track" aria-label="Needs vs Wealth vs Flexible allocation">
                  <div
                    className="rule-bar-seg is-needs"
                    style={{ width: `${Math.max(0, Math.min(100, health.budget_50_30_20.needs_pct))}%` }}
                  />
                  <div
                    className="rule-bar-seg is-wealth"
                    style={{ width: `${Math.max(0, Math.min(100, health.budget_50_30_20.wealth_pct))}%` }}
                  />
                  <div
                    className="rule-bar-seg is-flex"
                    style={{ width: `${Math.max(0, Math.min(100, health.budget_50_30_20.flex_pct))}%` }}
                  />
                </div>
                <div className="rule-bar-legend num">
                  <span>
                    <i className="swatch-sq" style={{ background: "#3b82f6" }} /> Needs (Target ≤50%)
                  </span>
                  <span>
                    <i className="swatch-sq" style={{ background: "#10b981" }} /> Debt Payoff &amp; Investing (Target ≥20%)
                  </span>
                  <span>
                    <i className="swatch-sq" style={{ background: "#94a3b8" }} /> Flex &amp; Cash Buffer (~30%)
                  </span>
                </div>
              </div>
            )}
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Debt Payoff Timeline</h2>
                <p className="subcopy" id="debt-hover-readout">
                  {debtHoverText}
                </p>
              </div>
              <div className="debt-kpis num">
                <span>
                  Fast-Track:{" "}
                  <strong id="fast-track-time">
                    {dp && dp.months > 0 ? `${fmtTargetMonthYear(dp.months)} (${fmtMonths(dp.months)})` : dp ? "Debt-Free" : "—"}
                  </strong>
                </span>
                <span>
                  Minimums:{" "}
                  <strong id="min-only-time">
                    {dp && dp.min_only_months > 0
                      ? dp.min_only_capped
                        ? "50+ yrs (capped)"
                        : fmtMonths(dp.min_only_months)
                      : "—"}
                  </strong>
                </span>
                <span className="text-pos">
                  Saved: <strong id="interest-saved-box">{fmtUSD(dp?.interest_saved ?? 0)}</strong>
                </span>
              </div>
            </div>

            <div className="chart-surface">
              <DebtBurndownChart
                accelTimeline={dp?.timeline || []}
                minTimeline={dp?.min_only_timeline || []}
                palette={palette}
                onHoverText={setDebtHoverText}
              />
              <div className="chart-legend" id="debt-chart-legend">
                <span>
                  <i className="swatch s1" />
                  Your Fast-Track (<span id="legend-strat-name">{state.strategy === "snowball" ? "Snowball" : "Avalanche"}</span>)
                </span>
                <span>
                  <i className="swatch s-neg-dashed" />
                  Minimum Payments Only
                </span>
              </div>
            </div>

            <div id="payoff-order" className="payoff-order" style={{ marginTop: 12 }}>
              {dp && !dp.payoff_order.length ? (
                <div className="empty-state">
                  No active debts — your full leftover cash can go straight into reserves and investing.
                </div>
              ) : (
                (dp?.payoff_order || []).map((item, idx) => (
                  <div key={`${item.name}-${idx}`} className="payoff-step">
                    <div>
                      <strong>
                        {idx + 1}. {item.name}
                      </strong>
                      <span className={`pill ${item.apr > 7 ? "pill-high" : "pill-low"}`}>{item.apr}% APR</span>
                    </div>
                    <div>
                      {item.payoff_month != null ? (
                        <>
                          <strong>Paid off {fmtTargetMonthYear(item.payoff_month)}</strong>{" "}
                          <span className="muted small">
                            ({fmtMonths(item.payoff_month)} • {fmtUSD(item.interest_paid)} int)
                          </span>
                        </>
                      ) : (
                        <>
                          <strong className="text-neg">Not paid off within 50 yrs</strong>{" "}
                          <span className="muted small">({fmtUSD(item.remaining_balance || 0)} left)</span>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {whatif?.has_debt && (
              <div className="whatif-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>Payoff Speed Boosters &amp; Strategy Comparison</strong>
                  <span className="muted small">What extra cash or switching strategy does</span>
                </div>
                <div className="whatif-grid num">
                  {whatif.plus_100 && (
                    <div className="whatif-pill">
                      <span className="whatif-pill-title">Add +$100/mo Extra</span>
                      <span className="whatif-pill-main">
                        {whatif.plus_100.months_saved > 0
                          ? `${whatif.plus_100.months_saved} mo faster (${fmtTargetMonthYear(whatif.plus_100.months)})`
                          : `Done ${fmtTargetMonthYear(whatif.plus_100.months)}`}
                      </span>
                      <span className="whatif-pill-sub">
                        Saves {fmtUSD(whatif.plus_100.interest_saved)} more interest
                      </span>
                    </div>
                  )}
                  {whatif.plus_250 && (
                    <div className="whatif-pill">
                      <span className="whatif-pill-title">Add +$250/mo Extra</span>
                      <span className="whatif-pill-main">
                        {whatif.plus_250.months_saved > 0
                          ? `${whatif.plus_250.months_saved} mo faster (${fmtTargetMonthYear(whatif.plus_250.months)})`
                          : `Done ${fmtTargetMonthYear(whatif.plus_250.months)}`}
                      </span>
                      <span className="whatif-pill-sub">
                        Saves {fmtUSD(whatif.plus_250.interest_saved)} more interest
                      </span>
                    </div>
                  )}
                  {whatif.alt_strategy && (
                    <div className="whatif-pill">
                      <span className="whatif-pill-title">
                        vs. {whatif.alt_strategy === "avalanche" ? "Avalanche" : "Snowball"}
                      </span>
                      <span className="whatif-pill-main" style={{ color: "var(--text)" }}>
                        {fmtMonths(whatif.alt_months)} ({fmtUSD(whatif.alt_interest)} int)
                      </span>
                      <span className="whatif-pill-sub">
                        {dp && (whatif.alt_interest ?? 0) < dp.total_interest
                          ? `Alt saves ${fmtUSD(dp.total_interest - (whatif.alt_interest ?? 0))} more`
                          : dp && (whatif.alt_interest ?? 0) > dp.total_interest
                            ? `Current saves ${fmtUSD((whatif.alt_interest ?? 0) - dp.total_interest)}`
                            : "Identical total cost"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Your Financial Coach</h2>
                <p className="subcopy">Tailored diagnosis across action plan, health pillars, APR math, and credit.</p>
              </div>
              <div className="segmented-control" id="advice-tabs" role="tablist">
                {(
                  [
                    ["plan", "Action Plan"],
                    ["health", "Health Score"],
                    ["compare", "Pay vs. Invest"],
                    ["credit", "Build Credit"],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={adviceTab === tabId}
                    className={`seg-btn ${adviceTab === tabId ? "is-active" : ""}`}
                    onClick={() => setAdviceTab(tabId)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`advice-pane ${adviceTab === "plan" ? "is-active" : ""}`} id="pane-plan">
              <div id="action-steps-list" className="advice-list">
                {(guidance?.action_steps || []).map((step, i) => {
                  const tone = SAFE_TONES.has(step.tone) ? step.tone : "info";
                  return (
                    <div key={`${step.title}-${i}`} className={`advice-item tone-${tone}`}>
                      <span className="advice-tag">{step.priority}</span>
                      <div className="advice-title">{step.title}</div>
                      <div className="advice-detail">{step.detail}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={`advice-pane ${adviceTab === "health" ? "is-active" : ""}`} id="pane-health">
              {health ? (
                <>
                  <div className="health-score-banner">
                    <div>
                      <span className="advice-tag" style={{ marginBottom: 2 }}>
                        Overall Financial Health • {health.months_runway} mo emergency runway
                      </span>
                      <div className="health-score-num num">
                        {health.score} <span className="muted" style={{ fontSize: 15 }}>/ 100 ({health.label})</span>
                      </div>
                      <div className="subcopy">{health.next_boost}</div>
                    </div>
                  </div>
                  <div className="health-pillars-grid">
                    {health.pillars.map((p) => {
                      const pct = p.max > 0 ? Math.round((p.score / p.max) * 100) : 0;
                      const barColor = pct >= 75 ? "var(--pos)" : pct >= 45 ? "var(--brand)" : "var(--warn)";
                      return (
                        <div key={p.name} className="health-pillar-card">
                          <div className="health-pillar-top">
                            <span>{p.name}</span>
                            <span className="num">
                              {p.score} / {p.max}
                            </span>
                          </div>
                          <div className="pillar-bar-track">
                            <div className="pillar-bar-fill" style={{ width: `${pct}%`, background: barColor }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="empty-state">Calculating your health breakdown...</div>
              )}
            </div>

            <div className={`advice-pane ${adviceTab === "compare" ? "is-active" : ""}`} id="pane-compare">
              {!dvi.length ? (
                <div className="advice-item tone-good">
                  <span className="advice-tag">Debt-Free Advantage</span>
                  <div className="advice-title">100% Focused on Investing</div>
                  <div className="advice-detail">
                    With zero active debt balances, every dollar of free cash flow goes straight toward your emergency
                    reserve and low-cost index funds.
                  </div>
                </div>
              ) : (
                <div className="dvi-list">
                  {dvi.map((item, idx) => {
                    const badgeClass =
                      item.tone === "danger"
                        ? "tone-pay"
                        : item.tone === "warn"
                          ? "tone-balanced"
                          : "tone-invest";
                    return (
                      <div key={`${item.name}-${idx}`} className="dvi-item">
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong>{item.name}</strong>
                            <span className="muted small num">
                              {fmtUSD(item.balance)} @ {item.apr}% APR ({fmtUSD(item.monthly_interest)}/mo int)
                            </span>
                          </div>
                          <div className="advice-detail" style={{ marginTop: 4 }}>
                            {item.reason}
                          </div>
                        </div>
                        <span className={`dvi-badge ${badgeClass}`}>{item.verdict}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={`advice-pane ${adviceTab === "credit" ? "is-active" : ""}`} id="pane-credit">
              <div id="util-meter-box" className="util-meter-box">
                {cr?.utilization_pct == null ? (
                  <div className="util-header">
                    <span>Credit Card Utilization</span>
                    <span className="muted">Add a Credit Card with a limit in Step 3 to measure utilization</span>
                  </div>
                ) : (
                  (() => {
                    const pct = Math.min(100, Math.max(0, cr.utilization_pct));
                    const fillColor = pct <= 10 ? "var(--pos)" : pct <= 30 ? "var(--warn)" : "var(--neg)";
                    return (
                      <>
                        <div className="util-header">
                          <span>
                            Credit Card Utilization ({fmtUSD(cr.total_card_balance)} / {fmtUSD(cr.total_credit_limit)} limit)
                          </span>
                          <strong className="num" style={{ color: fillColor }}>
                            {cr.utilization_pct}% (Target: &lt;10%)
                          </strong>
                        </div>
                        <div className="util-track">
                          <div className="util-fill" style={{ width: `${pct}%`, background: fillColor }} />
                        </div>
                      </>
                    );
                  })()
                )}
              </div>

              <div id="credit-tips-list" className="advice-list">
                {(guidance?.credit_tips || []).map((tip, i) => {
                  const tone = SAFE_TONES.has(tip.tone) ? tip.tone : "info";
                  return (
                    <div key={`${tip.title}-${i}`} className={`advice-item tone-${tone}`}>
                      <span className="advice-tag">{tip.tag}</span>
                      <div className="advice-title">{tip.title}</div>
                      <div className="advice-detail">{tip.detail}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
