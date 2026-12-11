const PRESETS = {
  cards_and_car: {
    incomes: [{ label: "Primary Job", paystub_net: 1950, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 1350, utilities: 180, groceries: 400, transport: 280, other: 150 },
    credit_tier: "fair",
    strategy: "avalanche",
    extra_debt_pct: 85,
    ef_current: 500,
    ef_target: 1500,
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
    },
  },
  building_credit: {
    incomes: [{ label: "Main Job", paystub_net: 1450, frequency: "biweekly" }],
    extra_income: 200,
    expenses: { rent: 950, utilities: 120, groceries: 320, transport: 180, other: 100 },
    credit_tier: "building",
    strategy: "avalanche",
    extra_debt_pct: 80,
    ef_current: 250,
    ef_target: 1000,
    debts: [
      { category: "credit_card", name: "Starter Card", balance: 450, apr: 24.9, min_payment: 35, credit_limit: 500 },
    ],
    investing: { initial: 200, monthly_invest: 100, years: 42, roll_freed_debt: true, adjust_contrib_for_inflation: true },
  },
  dual_income: {
    incomes: [
      { label: "Partner 1", paystub_net: 2400, frequency: "biweekly" },
      { label: "Partner 2", paystub_net: 2100, frequency: "semimonthly" },
    ],
    extra_income: 0,
    expenses: { rent: 2200, utilities: 260, groceries: 700, transport: 450, other: 250 },
    credit_tier: "good",
    strategy: "avalanche",
    extra_debt_pct: 85,
    ef_current: 3000,
    ef_target: 5000,
    debts: [
      { category: "credit_card", name: "Joint Card", balance: 4800, apr: 19.9, min_payment: 140, credit_limit: 12000 },
      { category: "auto", name: "SUV Loan", balance: 18500, apr: 5.9, min_payment: 390, credit_limit: 0 },
      { category: "student", name: "Student Loan", balance: 12000, apr: 4.5, min_payment: 145, credit_limit: 0 },
    ],
    investing: { initial: 8000, monthly_invest: 400, years: 35, roll_freed_debt: true, adjust_contrib_for_inflation: true },
  },
  debt_free: {
    incomes: [{ label: "Salary", paystub_net: 2600, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 1550, utilities: 190, groceries: 450, transport: 250, other: 200 },
    credit_tier: "excellent",
    strategy: "avalanche",
    extra_debt_pct: 85,
    ef_current: 8000,
    ef_target: 7500,
    debts: [],
    investing: { initial: 12000, monthly_invest: 1400, years: 38, roll_freed_debt: true, adjust_contrib_for_inflation: true },
  },
  blank: {
    incomes: [{ label: "My Paystub", paystub_net: 0, frequency: "biweekly" }],
    extra_income: 0,
    expenses: { rent: 0, utilities: 0, groceries: 0, transport: 0, other: 0 },
    credit_tier: "none",
    strategy: "avalanche",
    extra_debt_pct: 85,
    ef_current: 0,
    ef_target: 1000,
    debts: [],
    investing: { initial: 0, monthly_invest: 0, years: 40, roll_freed_debt: true, adjust_contrib_for_inflation: true },
  },
};

const PORTFOLIO_PLAIN_INFO = {
  "All-Stock Growth": "100% stocks • Highest 40Y growth potential, larger drops during crashes",
  "Classic 20s (90/10)": "90% stocks / 10% bonds • Strong growth with a small shock-absorber",
  "Balanced Growth (80/20)": "80% stocks / 20% bonds • Smoother ride if market drops make you nervous",
};

const LAUNCH_CHECKLIST_ITEMS = [
  { id: "chk_ef", text: "Build starter cash reserve in a High-Yield Savings Account (HYSA)" },
  { id: "chk_401k", text: "Turn on employer 401(k) contribution at least up to full company match" },
  { id: "chk_apr", text: "Set autopay + extra snowball/avalanche payments on any >7% APR credit cards" },
  { id: "chk_ira", text: "Open a Roth IRA (Fidelity, Vanguard, or Schwab) and link your checking account" },
  { id: "chk_auto", text: "Enable automatic monthly fractional ETF buys + Dividend Reinvestment (DRIP)" },
];

const HOW_TO_INVEST_STEPS = [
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

const GLOSSARY_ITEMS = [
  { term: "Net Paystub (Take-Home)", cat: "Cash Flow", def: "The actual dollars deposited to your bank after taxes, insurance, and payroll deductions." },
  { term: "Monthly Leftover Cash", cat: "Cash Flow", def: "Monthly Net Income minus living expenses and minimum debt payments." },
  { term: "Emergency Fund (HYSA)", cat: "Cash Flow", def: "FDIC-insured high-yield cash cushion so unexpected bills don't land on a high-APR card." },
  { term: "APR (Annual Percentage Rate)", cat: "Debt & Credit", def: "Yearly borrowing cost. Clearing 22% APR debt yields a guaranteed 22% risk-free return." },
  { term: "Credit Utilization", cat: "Debt & Credit", def: "Card Balance ÷ Credit Limit. Under 30% protects your score; under 10% is optimal." },
  { term: "Avalanche vs. Snowball", cat: "Debt & Credit", def: "Avalanche pays highest APR first (saves most $); Snowball pays smallest balance first (quick wins)." },
  { term: "CAGR & Sharpe Ratio", cat: "Markets", def: "CAGR is average annual compounded growth. Sharpe measures return above cash per unit of risk/volatility." },
  { term: "Max Drawdown", cat: "Markets", def: "Worst peak-to-trough drop in an asset's history—shows how rough a crash actually felt." },
  { term: "Index Fund / ETF (VTI, VXUS, BND)", cat: "Investing", def: "Low-fee baskets owning thousands of US stocks, international stocks, or US bonds in one ticker." },
  { term: "Roth IRA & 401(k) Match", cat: "Investing", def: "2026 IRS caps: $24,500/yr 401(k) employee limit and $7,500/yr ($625/mo) Roth IRA limit under age 50." },
  { term: "Real $ (Inflation-Adjusted)", cat: "Simulation", def: "Future wealth translated into TODAY'S purchasing power (assuming 2.5%/yr inflation)." },
  { term: "Walk-Forward Validation", cat: "Quant AI", def: "Testing an ML model strictly on unseen future dates after a purge gap—prevents backtest cheating." },
];

const FREQ_OPTIONS = [
  { value: "biweekly", label: "Every 2 Weeks", desc: "Bi-weekly • 26/yr" },
  { value: "semimonthly", label: "1st & 15th", desc: "Semi-monthly • 24/yr" },
  { value: "weekly", label: "Every Week", desc: "Weekly • 52/yr" },
  { value: "monthly", label: "Once a Month", desc: "Monthly • 12/yr" },
];

const DEBT_CAT_OPTIONS = [
  { value: "credit_card", label: "Credit Card", desc: "Tracks credit utilization" },
  { value: "auto", label: "Car Loan", desc: "Auto financing" },
  { value: "student", label: "Student Loan", desc: "Education debt" },
  { value: "personal", label: "Personal Loan", desc: "Unsecured installment" },
  { value: "other", label: "Other Debt", desc: "Medical or misc" },
];

const LOCAL_STORAGE_KEY = "apexledger_guest_state_v2";
const THEME_KEY = "apexledger_theme_v1";

let incomes = [];
let debts = [];
let checklistState = {};
let latestPostDebtCapacity = 0;
let latestExecutionPlan = null;
let latestPlanResponse = null;
let marketPayload = null;
let selectedSymbol = "VTI";
let selectedTimeframe = "1y";
let currentLearnView = "howto";
let authMode = "signin";
let pendingScanFile = null;
let pendingScanParsed = null;
let debounceTimer = null;
let cloudSaveTimer = null;

const fmtUSD = (val) => "$" + Math.round(Number(val || 0)).toLocaleString("en-US");
const fmtUSDExact = (val) => "$" + Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtCompactUSD = (val) => {
  const n = Number(val || 0);
  if (n >= 1000000) return `$${(n / 1000000).toFixed(2)}M`;
  return fmtUSD(n);
};

const fmtMonths = (m) => {
  if (!m || m <= 0) return "0 mo";
  if (m >= 600) return "50+ yrs";
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${rem} mo`;
  if (rem === 0) return `${yrs} yr`;
  return `${yrs} yr ${rem} mo`;
};

function applyTheme(theme) {
  const t = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  const icon = document.getElementById("theme-icon");
  if (icon) icon.textContent = t === "dark" ? "☀" : "☾";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "dark" ? "#0c0d11" : "#f5f6f8");
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch (_err) {
    // Ignore
  }
  if (latestPlanResponse) renderResults(latestPlanResponse);
  if (marketPayload) renderMarketsAndNN(marketPayload);
}

function closeAllDropdowns(except = null) {
  document.querySelectorAll(".custom-select").forEach((sel) => {
    if (sel !== except) {
      sel.classList.remove("is-open");
      sel.querySelector(".select-trigger")?.setAttribute("aria-expanded", "false");
    }
  });
}

function wireCustomSelect(selEl, onChange) {
  if (!selEl) return;
  const trigger = selEl.querySelector(".select-trigger");
  const valueSpan = selEl.querySelector(".select-value");
  const hiddenInput = selEl.querySelector('input[type="hidden"]');
  const options = selEl.querySelectorAll(".select-option");

  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const willOpen = !selEl.classList.contains("is-open");
    closeAllDropdowns(selEl);
    selEl.classList.toggle("is-open", willOpen);
    trigger.setAttribute("aria-expanded", String(willOpen));
  });

  options.forEach((opt) => {
    opt.addEventListener("click", (e) => {
      e.stopPropagation();
      const val = opt.dataset.value;
      const label = opt.dataset.label || opt.querySelector(".opt-title").textContent;
      if (hiddenInput) hiddenInput.value = val;
      valueSpan.textContent = label;
      options.forEach((o) => o.classList.remove("is-selected"));
      opt.classList.add("is-selected");
      closeAllDropdowns();
      onChange(val);
    });
  });
}

function buildDropdownHTML(options, currentVal) {
  const active = options.find((o) => o.value === currentVal) || options[0];
  const items = options
    .map(
      (o) => `
      <li class="select-option ${o.value === active.value ? "is-selected" : ""}" role="option" data-value="${o.value}" data-label="${o.label}">
        <span class="opt-title">${o.label}</span>
        <span class="opt-desc">${o.desc}</span>
      </li>`
    )
    .join("");
  return `
    <div class="custom-select">
      <button type="button" class="select-trigger" aria-haspopup="listbox" aria-expanded="false">
        <span class="select-value">${active.label}</span>
        <svg class="select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <ul class="select-menu" role="listbox">${items}</ul>
    </div>
  `;
}

function setStaticDropdownValue(containerId, value) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const hidden = container.querySelector('input[type="hidden"]');
  const valueSpan = container.querySelector(".select-value");
  container.querySelectorAll(".select-option").forEach((opt) => {
    const match = opt.dataset.value === value;
    opt.classList.toggle("is-selected", match);
    if (match) {
      if (hidden) hidden.value = value;
      valueSpan.textContent = opt.dataset.label || opt.querySelector(".opt-title").textContent;
    }
  });
}

function renderIncomes() {
  const container = document.getElementById("income-list");
  container.innerHTML = "";

  incomes.forEach((inc, idx) => {
    const row = document.createElement("div");
    row.className = "income-row";
    row.innerHTML = `
      <label>
        Job / Person
        <input type="text" value="${inc.label}" data-idx="${idx}" data-field="label" />
      </label>
      <label>
        Net Pay ($)
        <input type="number" value="${inc.paystub_net}" min="0" step="50" data-idx="${idx}" data-field="paystub_net" />
      </label>
      <div class="field-label">
        <span>Schedule</span>
        ${buildDropdownHTML(FREQ_OPTIONS, inc.frequency)}
      </div>
      <button type="button" class="btn-remove" data-remove-inc="${idx}" title="Remove income">✕</button>
    `;
    container.appendChild(row);

    wireCustomSelect(row.querySelector(".custom-select"), (val) => {
      incomes[idx].frequency = val;
      scheduleUpdate();
    });
  });

  container.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const idx = Number(e.target.dataset.idx);
      const field = e.target.dataset.field;
      incomes[idx][field] = field === "label" ? e.target.value : Number(e.target.value || 0);
      scheduleUpdate();
    });
  });

  container.querySelectorAll("button[data-remove-inc]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.removeInc);
      if (incomes.length > 1) incomes.splice(idx, 1);
      else incomes[0].paystub_net = 0;
      renderIncomes();
      scheduleUpdate();
    });
  });
}

function renderDebts() {
  const container = document.getElementById("debt-list");
  container.innerHTML = "";

  if (!debts.length) {
    container.innerHTML = `<div class="empty-state">No debts listed — click <strong>+ Add Debt</strong> to add cards or loans.</div>`;
    return;
  }

  debts.forEach((d, idx) => {
    const isCard = d.category === "credit_card";
    const card = document.createElement("div");
    card.className = "debt-card-row";
    card.innerHTML = `
      <div class="debt-row-top">
        <div class="field-label">
          <span>Type</span>
          ${buildDropdownHTML(DEBT_CAT_OPTIONS, d.category || "other")}
        </div>
        <label>
          Account Name
          <input type="text" value="${d.name}" data-idx="${idx}" data-field="name" />
        </label>
        <button type="button" class="btn-remove" data-remove-debt="${idx}" title="Remove debt">✕</button>
      </div>
      <div class="debt-row-nums ${isCard ? "" : "no-limit"}">
        <label>
          Balance ($)
          <input type="number" value="${d.balance}" min="0" step="100" data-idx="${idx}" data-field="balance" />
        </label>
        <label>
          APR (%)
          <input type="number" value="${d.apr}" min="0" max="60" step="0.1" data-idx="${idx}" data-field="apr" />
        </label>
        <label>
          Min Pay ($)
          <input type="number" value="${d.min_payment}" min="0" step="10" data-idx="${idx}" data-field="min_payment" />
        </label>
        ${
          isCard
            ? `<label>
                Credit Limit ($)
                <input type="number" value="${d.credit_limit || 0}" min="0" step="100" data-idx="${idx}" data-field="credit_limit" />
              </label>`
            : ""
        }
      </div>
    `;
    container.appendChild(card);

    wireCustomSelect(card.querySelector(".custom-select"), (val) => {
      debts[idx].category = val;
      if (val !== "credit_card") debts[idx].credit_limit = 0;
      renderDebts();
      scheduleUpdate();
    });
  });

  container.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const idx = Number(e.target.dataset.idx);
      const field = e.target.dataset.field;
      debts[idx][field] = field === "name" ? e.target.value : Number(e.target.value || 0);
      scheduleUpdate();
    });
  });

  container.querySelectorAll("button[data-remove-debt]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.removeDebt);
      debts.splice(idx, 1);
      renderDebts();
      scheduleUpdate();
    });
  });
}

function renderChecklist() {
  const el = document.getElementById("launch-checklist");
  if (!el) return;
  el.innerHTML = LAUNCH_CHECKLIST_ITEMS.map((item) => {
    const checked = Boolean(checklistState[item.id]);
    return `
      <label class="check-item ${checked ? "is-done" : ""}">
        <input type="checkbox" data-chk-id="${item.id}" ${checked ? "checked" : ""} />
        <span>${item.text}</span>
      </label>
    `;
  }).join("");

  el.querySelectorAll("input[data-chk-id]").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      checklistState[e.target.dataset.chkId] = e.target.checked;
      renderChecklist();
      scheduleCloudOrLocalSave(collectPayload());
    });
  });
}

function collectPayload() {
  return {
    incomes,
    extra_income: Number(document.getElementById("extra_income").value || 0),
    expenses: {
      rent: Number(document.getElementById("exp_rent").value || 0),
      utilities: Number(document.getElementById("exp_utilities").value || 0),
      groceries: Number(document.getElementById("exp_groceries").value || 0),
      transport: Number(document.getElementById("exp_transport").value || 0),
      other: Number(document.getElementById("exp_other").value || 0),
    },
    debts,
    credit_tier: document.getElementById("credit_tier").value,
    strategy: document.getElementById("strategy").value,
    extra_debt_pct: Number(document.getElementById("extra_debt_pct").value || 0),
    emergency_fund_current: Number(document.getElementById("ef_current").value || 0),
    emergency_fund_target: Number(document.getElementById("ef_target").value || 0),
    investing: {
      initial: Number(document.getElementById("inv_initial").value || 0),
      monthly_invest: Number(document.getElementById("inv_monthly").value || 0),
      years: Number(document.getElementById("inv_years").value || 40),
      roll_freed_debt: document.getElementById("roll_freed_debt").checked,
      adjust_contrib_for_inflation: document.getElementById("adjust_contrib_inflation")?.checked ?? true,
      inflation: 0.025,
      execution: {
        brokerage: document.getElementById("exec_brokerage").value,
        invest_style: document.getElementById("exec_style").value,
        target_portfolio: document.getElementById("exec_mix").value,
        has_401k_match: document.getElementById("exec_has_401k").checked,
        match_monthly_cap: Number(document.getElementById("exec_match_cap").value || 0),
        holdings: {
          VTI: Number(document.getElementById("reb_vti").value || 0),
          VXUS: Number(document.getElementById("reb_vxus").value || 0),
          BND: Number(document.getElementById("reb_bnd").value || 0),
        },
        rebalance_deposit: Number(document.getElementById("reb_deposit").value || 0),
        checklist: checklistState,
      },
    },
  };
}

function applyPlanState(state, skipSave = true) {
  incomes = JSON.parse(
    JSON.stringify(state.incomes?.length ? state.incomes : [{ label: "Primary Job", paystub_net: 0, frequency: "biweekly" }])
  );
  debts = JSON.parse(JSON.stringify(state.debts || []));

  document.getElementById("extra_income").value = state.extra_income ?? 0;
  document.getElementById("exp_rent").value = state.expenses?.rent ?? 0;
  document.getElementById("exp_utilities").value = state.expenses?.utilities ?? 0;
  document.getElementById("exp_groceries").value = state.expenses?.groceries ?? 0;
  document.getElementById("exp_transport").value = state.expenses?.transport ?? 0;
  document.getElementById("exp_other").value = state.expenses?.other ?? 0;

  const pct = state.extra_debt_pct ?? 85;
  document.getElementById("extra_debt_pct").value = pct;
  document.getElementById("extra-debt-pct-label").textContent = `${pct}%`;

  document.getElementById("ef_current").value = state.emergency_fund_current ?? state.ef_current ?? 0;
  document.getElementById("ef_target").value = state.emergency_fund_target ?? state.ef_target ?? 1500;

  setStaticDropdownValue("credit-tier-select", state.credit_tier || "fair");
  setStaticDropdownValue("strategy-select", state.strategy || "avalanche");

  const inv = state.investing || {};
  const monthlyVal = inv.monthly_invest ?? 150;
  document.getElementById("inv_initial").value = inv.initial ?? 1000;
  document.getElementById("inv_monthly").value = monthlyVal;
  document.getElementById("exec_monthly_mirror").value = monthlyVal;
  document.getElementById("inv_years").value = inv.years ?? 40;
  document.getElementById("roll_freed_debt").checked = inv.roll_freed_debt ?? true;
  const adjEl = document.getElementById("adjust_contrib_inflation");
  if (adjEl) adjEl.checked = inv.adjust_contrib_for_inflation ?? true;

  const exec = inv.execution || {};
  setStaticDropdownValue("exec-broker-select", exec.brokerage || "fidelity");
  setStaticDropdownValue("exec-style-select", exec.invest_style || "three_fund");
  setStaticDropdownValue("exec-mix-select", exec.target_portfolio || "Classic 20s (90/10)");
  document.getElementById("exec_has_401k").checked = exec.has_401k_match ?? true;
  document.getElementById("exec_match_cap").value = exec.match_monthly_cap ?? 200;
  document.getElementById("reb_vti").value = exec.holdings?.VTI ?? 0;
  document.getElementById("reb_vxus").value = exec.holdings?.VXUS ?? 0;
  document.getElementById("reb_bnd").value = exec.holdings?.BND ?? 0;
  document.getElementById("reb_deposit").value = exec.rebalance_deposit ?? monthlyVal;
  checklistState = exec.checklist ? { ...exec.checklist } : {};

  renderIncomes();
  renderDebts();
  renderChecklist();
  runPlan(skipSave);
}

function loadPreset(presetKey) {
  const p = PRESETS[presetKey];
  if (!p) return;
  setStaticDropdownValue("preset-select", presetKey);
  applyPlanState(p, false);
}

function renderAdviceCards(containerId, items, tagKey) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = items
    .map(
      (item) => `
      <div class="advice-item tone-${item.tone || "info"}">
        <span class="advice-tag">${item[tagKey]}</span>
        <div class="advice-title">${item.title}</div>
        <div class="advice-detail">${item.detail}</div>
      </div>
    `
    )
    .join("");
}

function renderExecutionAndRebalancer(exec, reb) {
  latestExecutionPlan = exec;
  const wfEl = document.getElementById("waterfall-list");
  if (wfEl && exec) {
    wfEl.innerHTML = exec.accounts
      .map(
        (acc) => `
        <div class="advice-item tone-${acc.monthly_dollars > 0 ? "good" : "info"}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span class="advice-title" style="margin:0;">${acc.bucket}</span>
            <strong class="num text-pos">${fmtUSDExact(acc.monthly_dollars)}/mo</strong>
          </div>
          <div class="advice-detail">${acc.why}</div>
        </div>
      `
      )
      .join("");
  }

  const orderBody = document.getElementById("order-ticket-body");
  if (orderBody && exec) {
    orderBody.innerHTML = exec.orders
      .map(
        (o) => `
        <tr>
          <td><strong>${o.symbol}</strong><br /><span class="muted small">${o.name}</span></td>
          <td>${o.weight_pct}%</td>
          <td>${o.live_price ? fmtUSDExact(o.live_price) : "—"}</td>
          <td>${o.est_shares !== null ? o.est_shares.toFixed(3) : "—"}</td>
          <td><strong class="text-pos">${fmtUSDExact(o.dollars)}</strong></td>
        </tr>
      `
      )
      .join("");
  }

  const rebBody = document.getElementById("rebalance-table-body");
  if (rebBody && reb) {
    rebBody.innerHTML = reb.rows
      .map(
        (r) => `
        <tr>
          <td><strong>${r.symbol}</strong> <span class="muted small">(${fmtUSD(r.current_dollars)})</span></td>
          <td>${r.current_pct}%</td>
          <td>${r.target_pct}%</td>
          <td><strong class="text-pos">${fmtUSDExact(r.buy_dollars)}</strong></td>
          <td>${r.post_pct}%</td>
        </tr>
      `
      )
      .join("");
  }
}

function renderResults(data) {
  latestPlanResponse = data;
  const cf = data.cashflow;
  const dp = data.debt_plan;
  const cr = data.credit;
  const g = data.guidance;
  const inv = data.investing;

  latestPostDebtCapacity = cf.post_debt_invest_capacity;

  // Hero Cards
  const freeEl = document.getElementById("kpi-free");
  freeEl.textContent = `${fmtUSD(cf.free_cash_flow)}/mo`;
  freeEl.className = `hero-num num ${cf.free_cash_flow > 0 ? "text-pos" : "text-neg"}`;
  document.getElementById("kpi-cashflow-sub").textContent =
    `Income ${fmtUSD(cf.monthly_income)} − Bills & Min ${fmtUSD(cf.monthly_expenses + cf.total_min_payments)}`;

  const utilBadge = document.getElementById("kpi-util-badge");
  if (cr.utilization_pct === null) {
    utilBadge.textContent = "Util: N/A";
    utilBadge.className = "hero-badge num";
  } else {
    utilBadge.textContent = `Card Util: ${cr.utilization_pct}%`;
    utilBadge.className = `hero-badge num ${
      cr.utilization_pct <= 10 ? "text-pos" : cr.utilization_pct <= 30 ? "text-warn" : "text-neg"
    }`;
  }

  document.getElementById("kpi-debt-months").textContent = dp.months > 0 ? fmtMonths(dp.months) : "Debt-Free";
  document.getElementById("kpi-interest-saved").textContent =
    dp.interest_saved > 0 ? `Saves ${fmtUSD(dp.interest_saved)} vs. minimums` : "Zero active debt";

  const classicPort = inv.portfolios[1] || inv.portfolios[0];
  document.getElementById("kpi-wealth-hero").textContent = classicPort ? fmtCompactUSD(classicPort.p50_real) : "$0";
  document.getElementById("kpi-wealth-sub").textContent =
    inv.switch_month > 0 && inv.phase2_monthly > inv.phase1_monthly
      ? `${inv.years}Y Classic 90/10 • ${fmtUSD(inv.phase1_monthly)} → ${fmtUSD(inv.phase2_monthly)}/mo`
      : `${inv.years}Y Classic 90/10 • ${fmtUSD(inv.phase1_monthly)}/mo in today's $`;

  document.getElementById("needs-pct-tag").textContent = `${g.needs_pct}% of pay`;

  const phaseBanner = document.getElementById("phase-banner");
  if (inv.switch_month > 0 && inv.phase2_monthly > inv.phase1_monthly) {
    phaseBanner.textContent = `Now (Mos 1–${inv.switch_month}): ${fmtUSD(inv.phase1_monthly)}/mo → After Debt: ${fmtUSD(inv.phase2_monthly)}/mo`;
  } else {
    phaseBanner.textContent = `Steady Plan: ${fmtUSD(inv.phase1_monthly)}/mo for ${inv.years} yrs`;
  }

  window.ApexCharts.renderCashflowDonut(cf.breakdown || {}, cf.monthly_income);
  document.getElementById("legend-strat-name").textContent =
    document.getElementById("strategy").value === "snowball" ? "Snowball" : "Avalanche";
  window.ApexCharts.renderDebtBurndown(dp.timeline || [], dp.min_only_timeline || []);

  renderAdviceCards("action-steps-list", g.action_steps, "priority");
  renderAdviceCards("credit-tips-list", g.credit_tips, "tag");

  const utilBox = document.getElementById("util-meter-box");
  if (cr.utilization_pct === null) {
    utilBox.innerHTML = `<div class="util-header"><span>Credit Card Utilization</span><span class="muted">Add a Credit Card with a limit in Step 3 to measure utilization</span></div>`;
  } else {
    const pct = Math.min(100, Math.max(0, cr.utilization_pct));
    const fillColor = pct <= 10 ? "var(--pos)" : pct <= 30 ? "var(--warn)" : "var(--neg)";
    utilBox.innerHTML = `
      <div class="util-header">
        <span>Credit Card Utilization (${fmtUSD(cr.total_card_balance)} / ${fmtUSD(cr.total_credit_limit)} limit)</span>
        <strong class="num" style="color:${fillColor}">${cr.utilization_pct}% (Target: &lt;10%)</strong>
      </div>
      <div class="util-track"><div class="util-fill" style="width:${pct}%; background:${fillColor}"></div></div>
    `;
  }

  document.getElementById("fast-track-time").textContent = dp.months > 0 ? fmtMonths(dp.months) : "Debt-Free";
  document.getElementById("min-only-time").textContent = dp.min_only_months > 0 ? fmtMonths(dp.min_only_months) : "—";
  document.getElementById("interest-saved-box").textContent = fmtUSD(dp.interest_saved);

  const orderEl = document.getElementById("payoff-order");
  if (!dp.payoff_order.length) {
    orderEl.innerHTML = `<div class="empty-state">No active debts — your full leftover cash can go straight into reserves and investing.</div>`;
  } else {
    orderEl.innerHTML = dp.payoff_order
      .map((item, idx) => {
        const isHigh = item.apr > 7;
        return `
          <div class="payoff-step">
            <div>
              <strong>${idx + 1}. ${item.name}</strong>
              <span class="pill ${isHigh ? "pill-high" : "pill-low"}">${item.apr}% APR</span>
            </div>
            <div>
              <strong>Paid off in ${fmtMonths(item.payoff_month)}</strong>
              <span class="muted small">(${fmtUSD(item.interest_paid)} int)</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  renderExecutionAndRebalancer(data.execution, data.rebalance);

  document.getElementById("total-contributed-tag").textContent = `Total Contributed (Real $): ${fmtUSD(inv.total_contributed)}`;
  document.getElementById("projection-sub").textContent =
    `${inv.years}-year outlook • 800 simulated market futures • Chart matches table to the exact dollar`;

  const tbody = document.getElementById("portfolio-table-body");
  tbody.innerHTML = inv.portfolios
    .map(
      (p) => `
      <tr>
        <td>
          <strong>${p.name}</strong><br />
          <span class="muted small">${PORTFOLIO_PLAIN_INFO[p.name] || p.allocation}</span>
        </td>
        <td>${fmtUSD(p.p10_real)}</td>
        <td><strong class="text-pos">${fmtUSD(p.p50_real)}</strong></td>
        <td>${fmtUSD(p.p90_real)}</td>
      </tr>
    `
    )
    .join("");

  window.ApexCharts.renderWealthFanChart(inv.portfolios, inv.years);
}

function renderMarketsAndNN(payload) {
  marketPayload = payload;
  const statusEl = document.getElementById("market-status-text");
  const assets = payload.assets || {};
  const nn = payload.nn || {};

  if (!Object.keys(assets).length) {
    statusEl.textContent = "Market API offline — connect to internet and click Refresh Live Quotes.";
    return;
  }

  statusEl.textContent = `${payload.source} • Updated ${payload.fetched_at || "recently"}`;

  const nnBySym = {};
  (nn.rankings || []).forEach((r) => {
    nnBySym[r.symbol] = r;
  });

  const watchEl = document.getElementById("watchlist-container");
  watchEl.innerHTML = Object.values(assets)
    .map((a) => {
      const m = a.metrics || {};
      const ret1y = m.ret_1y;
      const isUp = (ret1y ?? 0) >= 0;
      const nnInfo = nnBySym[a.symbol];
      return `
        <button type="button" class="watch-card ${a.symbol === selectedSymbol ? "is-selected" : ""}" data-symbol="${a.symbol}">
          <div>
            <span class="watch-sym">${a.symbol}</span>
            <span class="watch-role">${a.role}${nnInfo ? ` • AI ${nnInfo.nn_score}` : ""}</span>
          </div>
          ${window.ApexCharts.renderSparkline(a.points, isUp)}
          <div class="watch-price-col num">
            <span class="watch-price">${fmtUSDExact(a.latest_price)}</span>
            <span class="watch-ret ${isUp ? "text-pos" : "text-neg"}">${ret1y !== null ? `${isUp ? "+" : ""}${ret1y}% 1Y` : "—"}</span>
          </div>
        </button>
      `;
    })
    .join("");

  watchEl.querySelectorAll(".watch-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectedSymbol = card.dataset.symbol;
      renderMarketsAndNN(marketPayload);
    });
  });

  if (assets[selectedSymbol]) {
    window.ApexCharts.renderRobinhoodPriceChart(assets[selectedSymbol], selectedTimeframe);
  }

  if (nn.available && nn.validation) {
    const v = nn.validation;
    document.getElementById("nn-arch-sub").textContent = `Walk-forward MLP neural network (${nn.architecture})`;
    document.getElementById("nn-oos-badge").textContent = `Out-of-Sample Hit Rate: ${v.oos_directional_accuracy_pct}%`;

    document.getElementById("nn-val-strip").innerHTML = `
      <div><span class="muted small">Train Samples</span><strong>${v.train_samples.toLocaleString()} (thru ${v.train_end_date})</strong></div>
      <div><span class="muted small">Purge Gap</span><strong>${v.purge_gap_weeks} weeks</strong></div>
      <div><span class="muted small">Unseen Test</span><strong>${v.test_samples.toLocaleString()} (${v.test_start_date} → ${v.test_end_date})</strong></div>
      <div><span class="muted small">Top-Pick 13W Avg</span><strong class="text-pos">${v.oos_top_pick_avg_13w_pct}% vs ${v.oos_equal_weight_avg_13w_pct}% eq</strong></div>
    `;

    document.getElementById("nn-rankings-body").innerHTML = nn.rankings
      .map(
        (r) => `
        <tr>
          <td><strong>#${r.rank} ${r.symbol}</strong><br /><span class="muted small">${r.role}</span></td>
          <td><span class="nn-score-pill">${r.nn_score}</span></td>
          <td class="${r.mom_13w_pct >= 0 ? "text-pos" : "text-neg"}">${r.mom_13w_pct >= 0 ? "+" : ""}${r.mom_13w_pct}%</td>
          <td class="text-neg">${r.drawdown_52w_pct}%</td>
          <td>${r.cagr_pct}%</td>
          <td>${r.sharpe}</td>
        </tr>
      `
      )
      .join("");

    document.getElementById("nn-methodology-note").textContent = nn.methodology_note;
  }

  const btBody = document.getElementById("backtest-table-body");
  if (btBody) {
    btBody.innerHTML = (payload.portfolio_backtests || [])
      .map(
        (b) => `
        <tr>
          <td><strong>${b.name}</strong><br /><span class="muted small">${b.years_tested}Y real history</span></td>
          <td><strong class="text-pos">${fmtUSD(b.growth_of_10k)}</strong></td>
          <td>${b.cagr}%</td>
          <td>${b.ann_vol}%</td>
          <td>${b.sharpe}</td>
          <td class="text-neg">${b.max_drawdown}%</td>
        </tr>
      `
      )
      .join("");
  }
}

async function fetchMarketData(force = false) {
  const statusEl = document.getElementById("market-status-text");
  if (force && statusEl) statusEl.textContent = "Fetching live Yahoo Finance quotes & updating model...";
  try {
    const res = await fetch(`/api/market${force ? "?refresh=1" : ""}`);
    if (!res.ok) return;
    const data = await res.json();
    renderMarketsAndNN(data);
  } catch (_err) {
    if (statusEl) statusEl.textContent = "Unable to load market data.";
  }
}

function setSyncState(label, synced = false) {
  const textEl = document.getElementById("auth-btn-text");
  const dotEl = document.getElementById("sync-dot");
  if (textEl) textEl.textContent = label;
  if (dotEl) dotEl.classList.toggle("is-synced", synced);
}

function scheduleCloudOrLocalSave(payload) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  } catch (_err) {
    // Ignore
  }

  if (!window.ApexCloud?.getUser()) return;

  setSyncState("Saving...", false);
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(async () => {
    try {
      await window.ApexCloud.saveUserPlan(payload);
      setSyncState("Synced", true);
    } catch (_err) {
      setSyncState("Retry Sync", false);
    }
  }, 900);
}

async function runPlan(skipSave = false) {
  const payload = collectPayload();
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return;
  const data = await res.json();
  renderResults(data);
  if (!skipSave) {
    scheduleCloudOrLocalSave(payload);
  }
}

function scheduleUpdate() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runPlan(false), 160);
}

function switchMainView(viewName) {
  document.querySelectorAll("#main-nav .nav-pill").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.view === viewName);
  });
  document.querySelectorAll(".app-view").forEach((v) => {
    v.classList.toggle("is-active", v.id === `view-${viewName}`);
  });
}

function setActiveStep(stepNum) {
  document.querySelectorAll(".step-tab").forEach((t) => {
    t.classList.toggle("is-active", t.dataset.step === String(stepNum));
  });
  document.querySelectorAll(".step-panel").forEach((p) => {
    p.classList.toggle("is-active", p.dataset.stepPanel === String(stepNum));
  });
}

function renderLearnContent(filterText = "") {
  const container = document.getElementById("learn-content");
  if (!container) return;

  if (currentLearnView === "howto") {
    container.innerHTML = `
      <div class="learn-grid">
        ${HOW_TO_INVEST_STEPS.map(
          (s) => `
          <div class="learn-card">
            <span class="learn-step-num">${s.badge}</span>
            <h4>${s.title}</h4>
            <p>${s.body}</p>
          </div>
        `
        ).join("")}
      </div>
    `;
    return;
  }

  const q = filterText.trim().toLowerCase();
  const filtered = GLOSSARY_ITEMS.filter(
    (g) => !q || g.term.toLowerCase().includes(q) || g.def.toLowerCase().includes(q) || g.cat.toLowerCase().includes(q)
  );

  container.innerHTML = `
    <div class="glossary-search">
      <input type="text" id="glossary-filter-input" value="${filterText.replace(/"/g, "&quot;")}" placeholder="Search terms (e.g., APR, Roth IRA, Sharpe, VTI, Real $)..." />
    </div>
    <div class="glossary-list">
      ${
        filtered.length
          ? filtered
              .map(
                (g) => `
            <div class="glossary-row">
              <div class="glossary-head">
                <span class="glossary-term">${g.term}</span>
                <span class="glossary-cat">${g.cat}</span>
              </div>
              <div class="glossary-def">${g.def}</div>
            </div>
          `
              )
              .join("")
          : `<div class="empty-state">No matching terms found.</div>`
      }
    </div>
  `;

  const searchInp = document.getElementById("glossary-filter-input");
  if (searchInp) {
    searchInp.focus();
    searchInp.setSelectionRange(searchInp.value.length, searchInp.value.length);
    searchInp.addEventListener("input", (e) => renderLearnContent(e.target.value));
  }
}

function initTooltips() {
  const tipEl = document.createElement("div");
  tipEl.className = "floating-tooltip";
  tipEl.setAttribute("role", "tooltip");
  document.body.appendChild(tipEl);

  const showTip = (btn) => {
    const text = btn.dataset.tip;
    if (!text) return;
    tipEl.textContent = text;
    tipEl.classList.add("is-visible");
    const rect = btn.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const left = Math.min(window.innerWidth - tipRect.width - 12, Math.max(12, rect.left - tipRect.width / 2 + rect.width / 2));
    const top = rect.bottom + 8 + tipRect.height > window.innerHeight ? rect.top - tipRect.height - 8 : rect.bottom + 8;
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${Math.max(8, top)}px`;
  };

  const hideTip = () => tipEl.classList.remove("is-visible");

  document.addEventListener("mouseover", (e) => {
    const btn = e.target.closest(".tip-btn");
    if (btn) showTip(btn);
  });
  document.addEventListener("mouseout", (e) => {
    if (e.target.closest(".tip-btn")) hideTip();
  });
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".tip-btn");
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      if (tipEl.classList.contains("is-visible") && tipEl.textContent === btn.dataset.tip) hideTip();
      else showTip(btn);
    } else {
      hideTip();
    }
  });
}

// Event Listeners
document.getElementById("theme-toggle-btn").addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(cur === "light" ? "dark" : "light");
});

document.getElementById("main-nav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-pill");
  if (!btn) return;
  switchMainView(btn.dataset.view);
});

document.querySelectorAll("[data-jump-view]").forEach((btn) => {
  btn.addEventListener("click", () => switchMainView(btn.dataset.jumpView));
});

document.getElementById("step-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".step-tab");
  if (!btn) return;
  document.querySelector("#view-cashflow .col-stack").classList.remove("show-all-steps");
  document.getElementById("toggle-all-steps").textContent = "Show All";
  setActiveStep(btn.dataset.step);
});

document.querySelectorAll("[data-goto-step]").forEach((btn) => {
  btn.addEventListener("click", () => setActiveStep(btn.dataset.gotoStep));
});

document.getElementById("toggle-all-steps").addEventListener("click", (e) => {
  const rail = document.querySelector("#view-cashflow .col-stack");
  const isAll = rail.classList.toggle("show-all-steps");
  e.target.textContent = isAll ? "Step View" : "Show All";
});

document.getElementById("advice-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  const tab = btn.dataset.adviceTab;
  document.querySelectorAll("#advice-tabs .seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
  document.querySelectorAll("#view-cashflow .advice-pane").forEach((p) => p.classList.toggle("is-active", p.id === `pane-${tab}`));
});

document.getElementById("extra_debt_pct").addEventListener("input", (e) => {
  document.getElementById("extra-debt-pct-label").textContent = `${e.target.value}%`;
});

document.getElementById("add-income-btn").addEventListener("click", () => {
  incomes.push({ label: `Income ${incomes.length + 1}`, paystub_net: 1200, frequency: "biweekly" });
  renderIncomes();
  scheduleUpdate();
});

document.getElementById("add-debt-btn").addEventListener("click", () => {
  debts.push({ category: "credit_card", name: "Credit Card", balance: 1500, apr: 19.9, min_payment: 50, credit_limit: 3000 });
  renderDebts();
  scheduleUpdate();
});

document.getElementById("use-post-debt-btn").addEventListener("click", () => {
  const val = Math.round(latestPostDebtCapacity * 0.5);
  document.getElementById("inv_monthly").value = val;
  document.getElementById("exec_monthly_mirror").value = val;
  runPlan();
});

document.getElementById("inv_monthly").addEventListener("input", (e) => {
  document.getElementById("exec_monthly_mirror").value = e.target.value;
});
document.getElementById("exec_monthly_mirror").addEventListener("input", (e) => {
  document.getElementById("inv_monthly").value = e.target.value;
  scheduleUpdate();
});

document.querySelectorAll("#view-cashflow input, #view-execute input").forEach((el) => {
  if (
    el.type === "file" ||
    el.type === "hidden" ||
    ["scan_employer", "scan_net_pay", "archive_paystub_vault", "exec_monthly_mirror"].includes(el.id) ||
    el.dataset.chkId
  ) {
    return;
  }
  el.addEventListener("input", scheduleUpdate);
  el.addEventListener("change", scheduleUpdate);
});

wireCustomSelect(document.getElementById("preset-select"), (val) => loadPreset(val));
wireCustomSelect(document.getElementById("credit-tier-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("strategy-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("scan-freq-select"), () => {});
wireCustomSelect(document.getElementById("exec-broker-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("exec-style-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("exec-mix-select"), scheduleUpdate);

document.getElementById("rh-timeframes").addEventListener("click", (e) => {
  const btn = e.target.closest(".tf-btn");
  if (!btn) return;
  selectedTimeframe = btn.dataset.tf;
  document.querySelectorAll("#rh-timeframes .tf-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
  if (marketPayload?.assets?.[selectedSymbol]) {
    window.ApexCharts.renderRobinhoodPriceChart(marketPayload.assets[selectedSymbol], selectedTimeframe);
  }
});

document.getElementById("refresh-market-btn").addEventListener("click", () => fetchMarketData(true));

document.getElementById("copy-ticket-btn").addEventListener("click", async () => {
  if (!latestExecutionPlan) return;
  const lines = [
    `ApexLedger Payday Buy Ticket (${latestExecutionPlan.brokerage_name} • ${latestExecutionPlan.target_portfolio})`,
    ...latestExecutionPlan.accounts.filter((a) => a.monthly_dollars > 0).map((a) => `- ${a.bucket}: ${fmtUSDExact(a.monthly_dollars)}/mo`),
    "Orders:",
    ...latestExecutionPlan.orders.map((o) => `- ${o.symbol} (${o.weight_pct}%): ${fmtUSDExact(o.dollars)}`),
  ];
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    const btn = document.getElementById("copy-ticket-btn");
    btn.textContent = "Copied ✓";
    setTimeout(() => {
      btn.textContent = "Copy Order List";
    }, 1800);
  } catch (_err) {
    // Clipboard blocked
  }
});

document.getElementById("learn-filter-tabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  currentLearnView = btn.dataset.learnView;
  document.querySelectorAll("#learn-filter-tabs .seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
  renderLearnContent();
});

document.addEventListener("click", () => closeAllDropdowns());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAllDropdowns();
    document.getElementById("auth-modal-backdrop").hidden = true;
  }
});

// Paystub PDF / Photo Scanner
async function handlePaystubFile(file) {
  if (!file) return;
  pendingScanFile = file;
  const statusEl = document.getElementById("scan-status");
  const previewEl = document.getElementById("scan-preview");
  statusEl.hidden = false;
  statusEl.textContent = `Scanning "${file.name}"...`;
  previewEl.hidden = true;

  try {
    const res = await fetch("/api/parse-paystub", {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Filename": encodeURIComponent(file.name),
      },
      body: file,
    });
    if (!res.ok) throw new Error("Upload failed");
    const parsed = await res.json();
    pendingScanParsed = parsed;

    document.getElementById("scan_employer").value = parsed.employer || "Paystub";
    document.getElementById("scan_net_pay").value = parsed.net_pay ?? "";
    setStaticDropdownValue("scan-freq-select", parsed.frequency || "biweekly");

    const confTag = document.getElementById("scan-confidence-tag");
    confTag.textContent =
      parsed.net_pay != null
        ? `Paystub Detected (${parsed.confidence || "medium"} confidence)`
        : parsed.warning || "Could not read Net Pay — enter manually below";
    document.getElementById("scan-engine-tag").textContent = parsed.engine || "";

    statusEl.hidden = true;
    previewEl.hidden = false;
  } catch (_err) {
    statusEl.textContent = "Unable to read file. Try a clearer PDF/photo or enter Net Pay manually.";
  }
}

document.getElementById("upload-paystub-btn").addEventListener("click", () => {
  document.getElementById("paystub-file-input").click();
});
document.getElementById("camera-paystub-btn").addEventListener("click", () => {
  document.getElementById("paystub-camera-input").click();
});
document.getElementById("paystub-file-input").addEventListener("change", (e) => {
  handlePaystubFile(e.target.files?.[0]);
  e.target.value = "";
});
document.getElementById("paystub-camera-input").addEventListener("change", (e) => {
  handlePaystubFile(e.target.files?.[0]);
  e.target.value = "";
});

async function commitScannedPaystub(replacePrimary) {
  const label = document.getElementById("scan_employer").value.trim() || "Scanned Paystub";
  const netVal = Number(document.getElementById("scan_net_pay").value || 0);
  const freq = document.getElementById("scan_frequency").value || "biweekly";

  if (replacePrimary && incomes.length > 0) {
    incomes[0] = { label, paystub_net: netVal, frequency: freq };
  } else {
    incomes.push({ label, paystub_net: netVal, frequency: freq });
  }
  renderIncomes();
  runPlan();

  if (window.ApexCloud?.getUser() && pendingScanFile) {
    const archive = document.getElementById("archive_paystub_vault").checked;
    try {
      await window.ApexCloud.recordPaystubScan(
        pendingScanFile,
        { ...(pendingScanParsed || {}), employer: label, net_pay: netVal, frequency: freq },
        archive
      );
    } catch (_err) {
      // Non-blocking
    }
  }

  document.getElementById("scan-preview").hidden = true;
  pendingScanFile = null;
  pendingScanParsed = null;
}

document.getElementById("apply-scan-replace").addEventListener("click", () => commitScannedPaystub(true));
document.getElementById("apply-scan-add").addEventListener("click", () => commitScannedPaystub(false));
document.getElementById("dismiss-scan-btn").addEventListener("click", () => {
  document.getElementById("scan-preview").hidden = true;
  pendingScanFile = null;
});

// Supabase Auth Modal & Sync
function updateAuthUI(user) {
  const loggedOutView = document.getElementById("auth-logged-out-view");
  const loggedInView = document.getElementById("auth-logged-in-view");
  const vaultRow = document.getElementById("vault-option-row");

  if (user) {
    loggedOutView.hidden = true;
    loggedInView.hidden = false;
    document.getElementById("auth-user-email").textContent = user.email || "Signed-in User";
    vaultRow.style.display = "flex";
    setSyncState("Synced", true);
  } else {
    loggedOutView.hidden = false;
    loggedInView.hidden = true;
    vaultRow.style.display = "none";
    setSyncState("Save Plan", false);
  }
}

async function syncFromCloudOrSeed() {
  if (!window.ApexCloud?.getUser()) return;
  try {
    setSyncState("Loading...", false);
    const cloud = await window.ApexCloud.loadUserPlan();
    if (cloud) {
      applyPlanState(
        {
          incomes: cloud.incomes,
          debts: cloud.debts,
          extra_income: Number(cloud.profile.extra_income || 0),
          expenses: cloud.profile.expenses,
          credit_tier: cloud.profile.credit_tier,
          strategy: cloud.profile.strategy,
          extra_debt_pct: Number(cloud.profile.extra_debt_pct || 85),
          emergency_fund_current: Number(cloud.profile.emergency_fund_current || 0),
          emergency_fund_target: Number(cloud.profile.emergency_fund_target || 1500),
          investing: cloud.profile.investing,
        },
        true
      );
    } else {
      await window.ApexCloud.saveUserPlan(collectPayload());
    }
    setSyncState("Synced", true);
  } catch (_err) {
    setSyncState("Retry Sync", false);
  }
}

document.getElementById("open-auth-btn").addEventListener("click", () => {
  document.getElementById("auth-modal-backdrop").hidden = false;
  document.getElementById("auth-email")?.focus();
});
document.getElementById("close-auth-btn").addEventListener("click", () => {
  document.getElementById("auth-modal-backdrop").hidden = true;
});
document.getElementById("auth-modal-backdrop").addEventListener("click", (e) => {
  if (e.target.id === "auth-modal-backdrop") e.target.hidden = true;
});

document.getElementById("auth-mode-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  authMode = btn.dataset.authMode;
  document.querySelectorAll("#auth-mode-tabs .seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
  const pwWrap = document.getElementById("auth-password-wrap");
  const pwInput = document.getElementById("auth-password");
  const submitBtn = document.getElementById("auth-submit-btn");
  if (authMode === "magic") {
    pwWrap.style.display = "none";
    pwInput.required = false;
    submitBtn.textContent = "Send Magic Login Link";
  } else {
    pwWrap.style.display = "flex";
    pwInput.required = true;
    submitBtn.textContent = authMode === "signup" ? "Create Free Account" : "Sign In";
  }
  document.getElementById("auth-msg").hidden = true;
});

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const msgEl = document.getElementById("auth-msg");
  msgEl.hidden = false;
  msgEl.className = "auth-msg";
  msgEl.textContent = "Connecting to Supabase...";

  try {
    if (authMode === "magic") {
      await window.ApexCloud.sendMagicLink(email);
      msgEl.className = "auth-msg is-success";
      msgEl.textContent = "Magic link sent! Check your email to finish signing in.";
    } else if (authMode === "signup") {
      const data = await window.ApexCloud.signUpPassword(email, password);
      if (data.session) {
        msgEl.className = "auth-msg is-success";
        msgEl.textContent = "Account created & signed in!";
        updateAuthUI(data.user);
        await syncFromCloudOrSeed();
      } else {
        msgEl.className = "auth-msg is-success";
        msgEl.textContent = "Account created! Check your email inbox to confirm your address, then sign in.";
      }
    } else {
      const data = await window.ApexCloud.signInPassword(email, password);
      msgEl.className = "auth-msg is-success";
      msgEl.textContent = "Signed in!";
      updateAuthUI(data.user);
      await syncFromCloudOrSeed();
      document.getElementById("auth-modal-backdrop").hidden = true;
    }
  } catch (err) {
    msgEl.className = "auth-msg is-error";
    msgEl.textContent = err?.message || "Authentication failed.";
  }
});

document.getElementById("force-sync-btn").addEventListener("click", async () => {
  setSyncState("Saving...", false);
  try {
    await window.ApexCloud.saveUserPlan(collectPayload());
    setSyncState("Synced", true);
  } catch (_err) {
    setSyncState("Retry Sync", false);
  }
});

document.getElementById("sign-out-btn").addEventListener("click", async () => {
  await window.ApexCloud.signOut();
  updateAuthUI(null);
  document.getElementById("auth-modal-backdrop").hidden = true;
});

// Boot
(async function bootApp() {
  let savedTheme = "light";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "light";
  } catch (_err) {
    savedTheme = "light";
  }
  applyTheme(savedTheme);

  initTooltips();
  renderLearnContent();

  let restored = false;
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      applyPlanState(JSON.parse(saved), true);
      restored = true;
    }
  } catch (_err) {
    restored = false;
  }
  if (!restored) {
    loadPreset("cards_and_car");
  }

  fetchMarketData(false);

  if (window.ApexCloud) {
    const { user } = await window.ApexCloud.init(async (nextUser) => {
      updateAuthUI(nextUser);
      if (nextUser) await syncFromCloudOrSeed();
    });
    updateAuthUI(user);
    if (user) await syncFromCloudOrSeed();
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
})();
