import { useState } from "react";
import type { BrokerageId, InvestStyle, LiveQuotesPayload, PlanResponse, PlanState, TargetPortfolio } from "../../types/planner";
import {
  BROKERAGE_PLAYBOOKS,
  BROKER_OPTIONS,
  EXEC_MIX_OPTIONS,
  EXEC_STYLE_OPTIONS,
  LAUNCH_CHECKLIST_ITEMS,
} from "../../data/presets";
import { fmtUSD, fmtUSDExact } from "../../utils/format";
import { CustomSelect } from "../common/CustomSelect";

interface ExecuteViewProps {
  active: boolean;
  state: PlanState;
  plan: PlanResponse | null;
  liveQuotes?: LiveQuotesPayload | null;
  onUpdateState: (updater: (prev: PlanState) => PlanState) => void;
  onMarkRebManual: () => void;
}

export function ExecuteView({ active, state, plan, liveQuotes, onUpdateState, onMarkRebManual }: ExecuteViewProps) {
  const [copyLabel, setCopyLabel] = useState("Copy Order List");
  const execCfg = state.investing.execution;
  const execPlan = plan?.execution;
  const rebPlan = plan?.rebalance;
  const feeComp = plan?.investing?.fee_comparison;
  const playbook = BROKERAGE_PLAYBOOKS[execCfg.brokerage] || BROKERAGE_PLAYBOOKS.fidelity;
  const isOneFund = execCfg.invest_style === "one_fund";
  const doneCount = LAUNCH_CHECKLIST_ITEMS.filter((i) => Boolean(execCfg.checklist[i.id])).length;

  const updateExecution = (patch: Partial<PlanState["investing"]["execution"]>) => {
    onUpdateState((prev) => ({
      ...prev,
      investing: {
        ...prev.investing,
        execution: { ...prev.investing.execution, ...patch },
      },
    }));
  };

  const handleCopyTicket = async () => {
    if (!execPlan) return;
    const lines = [
      `ApexLedger Payday Buy Ticket (${execPlan.brokerage_name} • ${execPlan.target_portfolio})`,
      ...execPlan.accounts
        .filter((a) => a.monthly_dollars > 0)
        .map((a) => `- ${a.bucket}: ${fmtUSDExact(a.monthly_dollars)}/mo`),
      "Orders:",
      ...execPlan.orders.map((o) => `- ${o.symbol} (${o.weight_pct}%): ${fmtUSDExact(o.dollars)}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyLabel("Copied ✓");
    } catch {
      setCopyLabel("Copy blocked");
    }
    setTimeout(() => setCopyLabel("Copy Order List"), 1800);
  };

  return (
    <section className={`app-view ${active ? "is-active" : ""}`} id="view-execute" role="tabpanel">
      <div className="split-layout">
        <div className="col-stack">
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Choose Where &amp; How You Invest</h2>
                <p className="subcopy">
                  We split your monthly contribution across tax-advantaged accounts using 2026 IRS caps.
                </p>
              </div>
            </div>

            <div className="field-grid cols-2">
              <div className="field-label">
                <span>Brokerage Platform</span>
                <CustomSelect<BrokerageId>
                  id="exec-broker-select"
                  options={BROKER_OPTIONS}
                  value={execCfg.brokerage}
                  onChange={(brokerage) => updateExecution({ brokerage })}
                />
              </div>

              <div className="field-label">
                <span>Fund Approach</span>
                <CustomSelect<InvestStyle>
                  id="exec-style-select"
                  options={EXEC_STYLE_OPTIONS}
                  value={execCfg.invest_style}
                  onChange={(invest_style) => updateExecution({ invest_style })}
                />
              </div>
            </div>

            <div className={`field-label ${isOneFund ? "is-dimmed" : ""}`} id="exec-mix-wrap" style={{ marginTop: 12 }}>
              <span>
                Risk &amp; Growth Mix{" "}
                <span className="muted small" id="exec-mix-hint">
                  {isOneFund ? "(Auto-balanced by Target 2065; still shapes 40Y band)" : ""}
                </span>
              </span>
              <CustomSelect<TargetPortfolio>
                id="exec-mix-select"
                options={EXEC_MIX_OPTIONS}
                value={execCfg.target_portfolio}
                disabled={isOneFund}
                onChange={(target_portfolio) => updateExecution({ target_portfolio })}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                id="exec_has_401k"
                checked={execCfg.has_401k_match}
                onChange={(e) => updateExecution({ has_401k_match: e.target.checked })}
              />
              <span>My employer offers a 401(k) / 403(b) match</span>
            </label>

            <div className="field-grid cols-2" style={{ marginTop: 10 }}>
              <label id="exec-match-wrap" className={!execCfg.has_401k_match ? "is-dimmed" : ""}>
                Monthly Match Target ($/mo)
                <input
                  type="number"
                  id="exec_match_cap"
                  min={0}
                  step={25}
                  disabled={!execCfg.has_401k_match}
                  value={execCfg.match_monthly_cap}
                  onChange={(e) =>
                    updateExecution({ match_monthly_cap: Math.max(0, Number(e.target.value || 0)) })
                  }
                />
              </label>

              <label>
                Monthly Investment ($/mo)
                <input
                  type="number"
                  id="exec_monthly_mirror"
                  min={0}
                  step={50}
                  value={state.investing.monthly_invest}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value || 0));
                    onUpdateState((prev) => ({
                      ...prev,
                      investing: {
                        ...prev.investing,
                        monthly_invest: val,
                        execution: {
                          ...prev.investing.execution,
                          rebalance_deposit: val,
                        },
                      },
                    }));
                  }}
                />
              </label>
            </div>
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>What to Buy This Month (Rebalancer)</h2>
                <p className="subcopy">
                  Already own some ETFs? Enter current balances to fix drift using only new cash—no selling.
                </p>
              </div>
            </div>

            <div className="field-grid cols-2">
              {(["VTI", "VXUS", "BND"] as const).map((sym) => (
                <label key={sym}>
                  Current {sym} ($)
                  <input
                    type="number"
                    id={`reb_${sym.toLowerCase()}`}
                    min={0}
                    step={50}
                    value={execCfg.holdings[sym]}
                    onChange={(e) =>
                      updateExecution({
                        holdings: {
                          ...execCfg.holdings,
                          [sym]: Math.max(0, Number(e.target.value || 0)),
                        },
                      })
                    }
                  />
                </label>
              ))}
              <label>
                New Deposit ($)
                <input
                  type="number"
                  id="reb_deposit"
                  min={0}
                  step={50}
                  value={execCfg.rebalance_deposit}
                  onChange={(e) => {
                    onMarkRebManual();
                    updateExecution({ rebalance_deposit: Math.max(0, Number(e.target.value || 0)) });
                  }}
                />
              </label>
            </div>
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>How to Automate at {playbook.name}</h2>
                <p className="subcopy">{playbook.highlight}</p>
              </div>
            </div>
            <div className="playbook-steps">
              {playbook.steps.map((s, idx) => (
                <div key={s.title} className="playbook-step">
                  <span className="playbook-num">{idx + 1}</span>
                  <div>
                    <strong style={{ display: "block", marginBottom: 2 }}>{s.title}</strong>
                    <span className="muted">{s.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="col-stack">
          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Your Payday Investing Blueprint</h2>
                <p className="subcopy">Exact accounts and fractional-share buy orders at today&apos;s market prices.</p>
              </div>
              <button type="button" id="copy-ticket-btn" className="primary-soft-btn" onClick={handleCopyTicket}>
                {copyLabel}
              </button>
            </div>

            <h3 className="section-kicker">1. Where to Send Each Dollar (2026 IRS Caps)</h3>
            <div id="waterfall-list" className="advice-list" style={{ marginBottom: 18 }}>
              {(execPlan?.accounts || []).map((acc) => (
                <div key={acc.bucket} className={`advice-item tone-${acc.monthly_dollars > 0 ? "good" : "info"}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="advice-title" style={{ margin: 0 }}>
                      {acc.bucket}
                    </span>
                    <strong className="num text-pos">{fmtUSDExact(acc.monthly_dollars)}/mo</strong>
                  </div>
                  <div className="advice-detail">{acc.why}</div>
                </div>
              ))}
            </div>

            <h3 className="section-kicker">2. Exact Ticker Buy List</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fund</th>
                    <th>Share</th>
                    <th>Price</th>
                    <th>Est. Shares</th>
                    <th>Buy ($)</th>
                  </tr>
                </thead>
                <tbody id="order-ticket-body">
                  {(execPlan?.orders || []).map((o) => {
                    const livePx = liveQuotes?.quotes?.[o.symbol]?.latest_price ?? o.live_price;
                    const estSh = livePx && livePx > 0 ? o.dollars / livePx : o.est_shares;
                    return (
                      <tr key={o.symbol}>
                        <td>
                          <strong>{o.symbol}</strong>
                          <br />
                          <span className="muted small">{o.name}</span>
                        </td>
                        <td>{o.weight_pct}%</td>
                        <td>{livePx ? fmtUSDExact(livePx) : "—"}</td>
                        <td>{estSh !== null ? estSh.toFixed(3) : "—"}</td>
                        <td>
                          <strong className="text-pos">{fmtUSDExact(o.dollars)}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="surface">
            <div className="surface-head">
              <div>
                <h2>Rebalance Plan &amp; Launch Checklist</h2>
                <p className="subcopy">Check off each step once complete—saves to your profile.</p>
              </div>
            </div>

            <div className="table-wrap" style={{ marginBottom: 18 }}>
              <table>
                <thead>
                  <tr>
                    <th>ETF</th>
                    <th>Now</th>
                    <th>Target</th>
                    <th>Buy This Month</th>
                    <th>After Buy</th>
                  </tr>
                </thead>
                <tbody id="rebalance-table-body">
                  {(rebPlan?.rows || []).map((r) => (
                    <tr key={r.symbol}>
                      <td>
                        <strong>{r.symbol}</strong> <span className="muted small">({fmtUSD(r.current_dollars)})</span>
                      </td>
                      <td>{r.current_pct}%</td>
                      <td>{r.target_pct}%</td>
                      <td>
                        <strong className="text-pos">{fmtUSDExact(r.buy_dollars)}</strong>
                      </td>
                      <td>{r.post_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <h3 className="section-kicker" style={{ margin: 0 }}>
                Getting Started Checklist
              </h3>
              <span className="soft-pill num" id="checklist-progress-badge">
                {doneCount} of {LAUNCH_CHECKLIST_ITEMS.length} complete
              </span>
            </div>

            <div id="launch-checklist" className="checklist-grid">
              {LAUNCH_CHECKLIST_ITEMS.map((item) => {
                const checked = Boolean(execCfg.checklist[item.id]);
                return (
                  <label key={item.id} className={`check-item ${checked ? "is-done" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        updateExecution({
                          checklist: { ...execCfg.checklist, [item.id]: e.target.checked },
                        })
                      }
                    />
                    <span>{item.text}</span>
                  </label>
                );
              })}
            </div>
          </section>

          {feeComp && feeComp.fee_savings_real > 0 && (
            <section className="surface">
              <div className="surface-head">
                <div>
                  <h2>Why Low-Fee Index Funds Matter</h2>
                  <p className="subcopy">
                    Same monthly investments over {plan?.investing?.years ?? 40} years (in today&apos;s purchasing power) —
                    comparing a 0.05% index ETF vs. a 0.75% traditional fund.
                  </p>
                </div>
                <span className="pill text-pos num">+{fmtUSD(feeComp.fee_savings_real)} kept</span>
              </div>

              <div className="fee-bars num">
                <div className="fee-bar-row">
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <strong>Low-Fee Index ETF ({feeComp.low_fee_pct}%/yr)</strong>
                    <strong className="text-pos">{fmtUSD(feeComp.low_fee_real)}</strong>
                  </div>
                  <div className="fee-bar-track">
                    <div className="fee-bar-fill" style={{ width: "100%", background: "var(--pos)" }} />
                  </div>
                </div>
                <div className="fee-bar-row">
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>High-Fee Mutual Fund / Advisor ({feeComp.high_fee_pct}%/yr)</span>
                    <span className="text-warn">{fmtUSD(feeComp.high_fee_real)}</span>
                  </div>
                  <div className="fee-bar-track">
                    <div
                      className="fee-bar-fill"
                      style={{
                        width: `${Math.max(15, Math.round((feeComp.high_fee_real / Math.max(1, feeComp.low_fee_real)) * 100))}%`,
                        background: "var(--warn)",
                      }}
                    />
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
