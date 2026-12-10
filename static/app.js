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
    investing: { initial: 1000, monthly_invest: 150, years: 40, roll_freed_debt: true },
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
    investing: { initial: 200, monthly_invest: 100, years: 42, roll_freed_debt: true },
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
    investing: { initial: 8000, monthly_invest: 400, years: 35, roll_freed_debt: true },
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
    investing: { initial: 12000, monthly_invest: 1400, years: 38, roll_freed_debt: true },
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
    investing: { initial: 0, monthly_invest: 0, years: 40, roll_freed_debt: true },
  },
};

const PORTFOLIO_PLAIN_INFO = {
  "All-Stock Growth": "100% stocks • Highest 40-year growth potential, larger drops during crashes",
  "Classic 20s (90/10)": "90% stocks / 10% bonds • Strong growth with a small shock-absorber",
  "Balanced Growth (80/20)": "80% stocks / 20% bonds • Smoother ride if market drops make you nervous",
};

const HOW_TO_INVEST_STEPS = [
  {
    badge: "Step 1 • Where to Open",
    title: "Use tax-advantaged accounts before a normal brokerage",
    body: "1) Contribute to your employer 401(k) up to the full company match (that's an instant 100% return). 2) Open a Roth IRA at a major low-cost broker (Fidelity, Vanguard, or Charles Schwab) — growth and withdrawals in retirement are tax-free.",
  },
  {
    badge: "Step 2 • What to Buy",
    title: "Pick low-fee broad Index Funds or ETFs — not single stocks",
    body: "An index fund owns hundreds of companies in one click (like the S&P 500 or Total Stock Market). Look for an Expense Ratio under 0.15% (many are 0.03%–0.08%), or pick a single Target-Date 2065 Index Fund that rebalances automatically.",
  },
  {
    badge: "Step 3 • How to Automate",
    title: "Set automatic monthly transfers (Dollar-Cost Averaging)",
    body: "Set an auto-transfer right after payday to buy the same dollar amount every month. When prices drop, your dollars automatically buy more shares. Turn on DRIP (reinvest dividends) and ignore daily news.",
  },
  {
    badge: "Step 4 • Credit & Debt Rules",
    title: "Protect your credit score while clearing >7% APR debt",
    body: "Pay every bill on time (35% of credit score) and keep credit card balances under 10–30% of your limit (30% of score). Wipe out >7% APR debt before heavy investing, then roll those old payments straight into your portfolio.",
  },
];

const GLOSSARY_ITEMS = [
  { term: "Net Paystub (Take-Home)", cat: "Cash Flow", def: "The actual amount hitting your bank account after federal/state taxes, health insurance, and 401(k) deductions." },
  { term: "Free Cash Flow (FCF)", cat: "Cash Flow", def: "Monthly Net Income minus living expenses and minimum debt payments. This is the surplus you can use to build savings, crush debt, and invest." },
  { term: "Emergency Fund (HYSA)", cat: "Cash Flow", def: "Cash kept in a High-Yield Savings Account (earning ~4%+, FDIC-insured) so sudden repairs don't force you onto a 23% credit card." },
  { term: "APR (Annual Percentage Rate)", cat: "Debt & Credit", def: "The yearly cost of borrowing money. Clearing a 22% APR credit card gives you a guaranteed 22% return — better than any stock market average." },
  { term: "Credit Utilization", cat: "Debt & Credit", def: "Card Balance ÷ Credit Limit. Using $3,000 of a $5,000 limit = 60% utilization (hurts score). Under 30% is safe; under 10% is ideal." },
  { term: "Avalanche vs. Snowball", cat: "Debt & Credit", def: "Avalanche pays the highest APR debt first (saves the most money). Snowball pays the smallest balance first (gives quick motivation wins)." },
  { term: "Index Fund / ETF", cat: "Investing", def: "A single basket holding shares of hundreds or thousands of companies (e.g., Total US Market + International). Instant diversification with very low fees." },
  { term: "Expense Ratio", cat: "Investing", def: "The annual fee a fund charges. A 0.04% index fund costs $4/yr per $10,000 invested, whereas a 1.00% active fund costs $100/yr and compounds against you." },
  { term: "401(k) Match & Roth IRA", cat: "Investing", def: "A 401(k) match is free employer money. A Roth IRA uses after-tax dollars today so every dollar of growth over 40 years is 100% tax-free." },
  { term: "Dollar-Cost Averaging", cat: "Investing", def: "Investing a fixed dollar amount on a steady schedule (like every paycheck) regardless of whether the market is up or down." },
  { term: "Real $ (Inflation-Adjusted)", cat: "Simulation", def: "Future wealth translated into TODAY'S buying power (assuming 2.5%/yr inflation), so you know what that money would actually buy today." },
  { term: "10th / Median / 90th Pct", cat: "Simulation", def: "From 800 simulated 40-year markets: 10th Pct = unusually rough market history, Median = middle historical outcome, 90th Pct = unusually strong decades." },
];

const FREQ_OPTIONS = [
  { value: "biweekly", label: "Bi-weekly", desc: "Every 2 weeks • 26/yr" },
  { value: "semimonthly", label: "Semi-monthly", desc: "1st & 15th • 24/yr" },
  { value: "weekly", label: "Weekly", desc: "Every week • 52/yr" },
  { value: "monthly", label: "Monthly", desc: "Once a month • 12/yr" },
];

const DEBT_CAT_OPTIONS = [
  { value: "credit_card", label: "Credit Card", desc: "Tracks credit utilization" },
  { value: "auto", label: "Car Loan", desc: "Auto financing" },
  { value: "student", label: "Student Loan", desc: "Education debt" },
  { value: "personal", label: "Personal Loan", desc: "Unsecured installment" },
  { value: "other", label: "Other Debt", desc: "Medical or misc" },
];

let incomes = [];
let debts = [];
let latestPostDebtCapacity = 0;
let debounceTimer = null;

const fmtUSD = (val) => "$" + Math.round(Number(val || 0)).toLocaleString("en-US");

const fmtMonths = (m) => {
  if (!m || m <= 0) return "0 mo";
  if (m >= 600) return "50+ yrs";
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${rem} mo`;
  if (rem === 0) return `${yrs} yr`;
  return `${yrs} yr ${rem} mo`;
};

function closeAllDropdowns(except = null) {
  document.querySelectorAll(".custom-select").forEach((sel) => {
    if (sel !== except) {
      sel.classList.remove("is-open");
      sel.querySelector(".select-trigger")?.setAttribute("aria-expanded", "false");
    }
  });
}

function wireCustomSelect(selEl, onChange) {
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
  const options = container.querySelectorAll(".select-option");
  options.forEach((opt) => {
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
        Source / Person
        <input type="text" value="${inc.label}" data-idx="${idx}" data-field="label" />
      </label>
      <label>
        Net Paystub ($)
        <input type="number" value="${inc.paystub_net}" min="0" step="50" data-idx="${idx}" data-field="paystub_net" />
      </label>
      <div class="field-label">
        <span>Frequency</span>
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
      if (incomes.length > 1) {
        incomes.splice(idx, 1);
      } else {
        incomes[0].paystub_net = 0;
      }
      renderIncomes();
      scheduleUpdate();
    });
  });
}

function renderDebts() {
  const container = document.getElementById("debt-list");
  container.innerHTML = "";

  if (!debts.length) {
    container.innerHTML = `<div class="empty-state">No debts listed. Click <strong>+ Add Debt</strong> if you have credit cards, car loans, or student loans.</div>`;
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

function loadPreset(presetKey) {
  const p = PRESETS[presetKey];
  if (!p) return;

  incomes = JSON.parse(JSON.stringify(p.incomes));
  debts = JSON.parse(JSON.stringify(p.debts));

  document.getElementById("extra_income").value = p.extra_income;
  document.getElementById("exp_rent").value = p.expenses.rent;
  document.getElementById("exp_utilities").value = p.expenses.utilities;
  document.getElementById("exp_groceries").value = p.expenses.groceries;
  document.getElementById("exp_transport").value = p.expenses.transport;
  document.getElementById("exp_other").value = p.expenses.other;
  document.getElementById("extra_debt_pct").value = p.extra_debt_pct;
  document.getElementById("ef_current").value = p.ef_current;
  document.getElementById("ef_target").value = p.ef_target;

  setStaticDropdownValue("credit-tier-select", p.credit_tier);
  setStaticDropdownValue("strategy-select", p.strategy);

  document.getElementById("inv_initial").value = p.investing.initial;
  document.getElementById("inv_monthly").value = p.investing.monthly_invest;
  document.getElementById("inv_years").value = p.investing.years;
  document.getElementById("roll_freed_debt").checked = p.investing.roll_freed_debt;

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.preset === presetKey);
  });

  renderIncomes();
  renderDebts();
  runPlan();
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
      inflation: 0.025,
    },
  };
}

function renderChart(portfolios, totalYears) {
  const svg = document.getElementById("growth-chart");
  const W = 640;
  const H = 220;
  const padL = 58;
  const padR = 14;
  const padT = 14;
  const padB = 24;

  const maxVal = Math.max(
    10000,
    ...portfolios.flatMap((p) => p.curve.map((pt) => pt.value))
  );

  const xScale = (yr) => padL + (yr / totalYears) * (W - padL - padR);
  const yScale = (val) => H - padB - (val / maxVal) * (H - padT - padB);

  const colors = ["#10b981", "#60a5fa", "#f59e0b"];
  let html = `
    <defs>
      <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10b981" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#10b981" stop-opacity="0.0" />
      </linearGradient>
    </defs>
  `;

  for (let i = 0; i <= 4; i++) {
    const val = (maxVal * i) / 4;
    const y = yScale(val);
    html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#222731" stroke-width="1" />`;
    const label = val >= 1000000 ? `$${(val / 1000000).toFixed(1)}M` : `$${Math.round(val / 1000)}k`;
    html += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#6b7280">${label}</text>`;
  }

  [0, Math.round(totalYears / 4), Math.round(totalYears / 2), Math.round((3 * totalYears) / 4), totalYears].forEach((yr) => {
    const x = xScale(yr);
    html += `<text x="${x}" y="${H - 5}" text-anchor="middle" font-size="10.5" fill="#6b7280">Yr ${yr}</text>`;
  });

  if (portfolios[0]?.curve?.length) {
    const linePts = portfolios[0].curve.map((pt) => `${xScale(pt.year)},${yScale(pt.value)}`);
    html += `<polygon fill="url(#areaGrad)" points="${linePts.join(" ")} ${xScale(totalYears)},${yScale(0)} ${xScale(0)},${yScale(0)}" />`;
  }

  portfolios.forEach((p, idx) => {
    const points = p.curve.map((pt) => `${xScale(pt.year)},${yScale(pt.value)}`).join(" ");
    html += `<polyline fill="none" stroke="${colors[idx]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${points}" />`;
  });

  svg.innerHTML = html;
}

function renderAdviceCards(containerId, items, tagKey) {
  const el = document.getElementById(containerId);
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

function renderResults(data) {
  const cf = data.cashflow;
  const dp = data.debt_plan;
  const cr = data.credit;
  const g = data.guidance;
  const inv = data.investing;

  latestPostDebtCapacity = cf.post_debt_invest_capacity;

  // Top KPI Ticker
  document.getElementById("kpi-income").textContent = fmtUSD(cf.monthly_income);
  document.getElementById("kpi-outflow").textContent = fmtUSD(cf.monthly_expenses + cf.total_min_payments);

  const freeEl = document.getElementById("kpi-free");
  freeEl.textContent = fmtUSD(cf.free_cash_flow);
  freeEl.className = `ticker-val num ${cf.free_cash_flow > 0 ? "text-pos" : "text-neg"}`;

  const utilEl = document.getElementById("kpi-util");
  if (cr.utilization_pct === null) {
    utilEl.textContent = "N/A";
    utilEl.className = "ticker-val num";
  } else {
    utilEl.textContent = `${cr.utilization_pct}%`;
    utilEl.className = `ticker-val num ${
      cr.utilization_pct <= 10 ? "text-pos" : cr.utilization_pct <= 30 ? "text-warn" : "text-neg"
    }`;
  }

  document.getElementById("kpi-debt-months").textContent = dp.months > 0 ? fmtMonths(dp.months) : "Debt-Free";
  document.getElementById("kpi-interest-saved").textContent =
    dp.interest_saved > 0 ? `Saves ${fmtUSD(dp.interest_saved)}` : "";

  document.getElementById("needs-pct-tag").textContent = `${g.needs_pct}% of income`;

  // Phase Banner
  const phaseBanner = document.getElementById("phase-banner");
  if (inv.switch_month > 0 && inv.phase2_monthly > inv.phase1_monthly) {
    phaseBanner.textContent = `Phase 1 (Mos 1–${inv.switch_month}): ${fmtUSD(inv.phase1_monthly)}/mo → Phase 2 (After Debt): ${fmtUSD(inv.phase2_monthly)}/mo`;
  } else {
    phaseBanner.textContent = `Steady Monthly Investment: ${fmtUSD(inv.phase1_monthly)}/mo for ${inv.years} yrs`;
  }

  // Action Plan & Credit Playbook
  renderAdviceCards("action-steps-list", g.action_steps, "priority");
  renderAdviceCards("credit-tips-list", g.credit_tips, "tag");

  const utilBox = document.getElementById("util-meter-box");
  if (cr.utilization_pct === null) {
    utilBox.innerHTML = `<div class="util-header"><span>Credit Card Utilization</span><span class="muted">Add a Credit Card with a limit in Step 3 to measure utilization</span></div>`;
  } else {
    const pct = Math.min(100, Math.max(0, cr.utilization_pct));
    const fillColor = pct <= 10 ? "#10b981" : pct <= 30 ? "#f59e0b" : "#ef4444";
    utilBox.innerHTML = `
      <div class="util-header">
        <span>Credit Card Utilization (${fmtUSD(cr.total_card_balance)} / ${fmtUSD(cr.total_credit_limit)} limit)</span>
        <strong class="num" style="color:${fillColor}">${cr.utilization_pct}% (Target: &lt;10%)</strong>
      </div>
      <div class="util-track"><div class="util-fill" style="width:${pct}%; background:${fillColor}"></div></div>
    `;
  }

  // Debt Schedule Tab
  document.getElementById("fast-track-time").textContent = dp.months > 0 ? fmtMonths(dp.months) : "Debt-Free";
  document.getElementById("min-only-time").textContent = dp.min_only_months > 0 ? fmtMonths(dp.min_only_months) : "—";
  document.getElementById("interest-saved-box").textContent = fmtUSD(dp.interest_saved);

  const orderEl = document.getElementById("payoff-order");
  if (!dp.payoff_order.length) {
    orderEl.innerHTML = `<div class="empty-state">No active debts — your full free cash flow is available for cash reserves and long-term compounding.</div>`;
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
              <strong>Cleared in ${fmtMonths(item.payoff_month)}</strong>
              <span class="muted small">(${fmtUSD(item.interest_paid)} int)</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Portfolio Projection
  document.getElementById("total-contributed-tag").textContent = `Total Put In: ${fmtUSD(inv.total_contributed)}`;
  document.getElementById("projection-sub").textContent =
    `${inv.years}-year horizon • 800 Monte Carlo paths • Real purchasing power (2.5% inflation)`;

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

  renderChart(inv.portfolios, inv.years);
}

const LOCAL_STORAGE_KEY = "apexledger_guest_state_v1";
let authMode = "signin";
let pendingScanFile = null;
let pendingScanParsed = null;
let cloudSaveTimer = null;

function setSyncBadge(text, synced = false) {
  const badge = document.getElementById("sync-status-badge");
  if (!badge) return;
  badge.textContent = text;
  badge.classList.toggle("is-synced", synced);
}

function applyPlanState(state) {
  incomes = JSON.parse(JSON.stringify(state.incomes?.length ? state.incomes : [{ label: "Primary Job", paystub_net: 0, frequency: "biweekly" }]));
  debts = JSON.parse(JSON.stringify(state.debts || []));

  document.getElementById("extra_income").value = state.extra_income ?? 0;
  document.getElementById("exp_rent").value = state.expenses?.rent ?? 0;
  document.getElementById("exp_utilities").value = state.expenses?.utilities ?? 0;
  document.getElementById("exp_groceries").value = state.expenses?.groceries ?? 0;
  document.getElementById("exp_transport").value = state.expenses?.transport ?? 0;
  document.getElementById("exp_other").value = state.expenses?.other ?? 0;
  document.getElementById("extra_debt_pct").value = state.extra_debt_pct ?? 85;
  document.getElementById("ef_current").value = state.emergency_fund_current ?? state.ef_current ?? 0;
  document.getElementById("ef_target").value = state.emergency_fund_target ?? state.ef_target ?? 1500;

  setStaticDropdownValue("credit-tier-select", state.credit_tier || "fair");
  setStaticDropdownValue("strategy-select", state.strategy || "avalanche");

  document.getElementById("inv_initial").value = state.investing?.initial ?? 1000;
  document.getElementById("inv_monthly").value = state.investing?.monthly_invest ?? 150;
  document.getElementById("inv_years").value = state.investing?.years ?? 40;
  document.getElementById("roll_freed_debt").checked = state.investing?.roll_freed_debt ?? true;

  renderIncomes();
  renderDebts();
  runPlan(true);
}

function scheduleCloudOrLocalSave(payload) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  } catch (_err) {
    // Ignore storage quota errors
  }

  if (!window.ApexCloud?.getUser()) return;

  setSyncBadge("Saving...", false);
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(async () => {
    try {
      await window.ApexCloud.saveUserPlan(payload);
      setSyncBadge("Synced ✓", true);
    } catch (_err) {
      setSyncBadge("Sync retry", false);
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
  debounceTimer = setTimeout(runPlan, 160);
}

function setActiveStep(stepNum) {
  document.querySelectorAll(".step-tab").forEach((t) => {
    t.classList.toggle("is-active", t.dataset.step === String(stepNum));
  });
  document.querySelectorAll(".step-panel").forEach((p) => {
    p.classList.toggle("is-active", p.dataset.stepPanel === String(stepNum));
  });
}

// Navigation & Events
document.getElementById("step-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".step-tab");
  if (!btn) return;
  document.querySelector("aside.panel-col").classList.remove("show-all-steps");
  document.getElementById("toggle-all-steps").textContent = "Expand All";
  setActiveStep(btn.dataset.step);
});

document.querySelectorAll("[data-goto-step]").forEach((btn) => {
  btn.addEventListener("click", () => setActiveStep(btn.dataset.gotoStep));
});

document.getElementById("toggle-all-steps").addEventListener("click", (e) => {
  const rail = document.querySelector("aside.panel-col");
  const isAll = rail.classList.toggle("show-all-steps");
  e.target.textContent = isAll ? "Guided View" : "Expand All";
});

document.getElementById("advice-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".view-tab");
  if (!btn) return;
  const tab = btn.dataset.adviceTab;
  document.querySelectorAll(".view-tab").forEach((b) => b.classList.toggle("is-active", b === btn));
  document.querySelectorAll(".advice-pane").forEach((p) => p.classList.toggle("is-active", p.id === `pane-${tab}`));
});

document.getElementById("preset-pills").addEventListener("click", (e) => {
  const btn = e.target.closest(".preset-btn");
  if (!btn) return;
  loadPreset(btn.dataset.preset);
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
  document.getElementById("inv_monthly").value = Math.round(latestPostDebtCapacity * 0.5);
  runPlan();
});

document.querySelectorAll(".step-panel input").forEach((el) => {
  if (
    el.type === "file" ||
    el.type === "hidden" ||
    ["scan_employer", "scan_net_pay", "archive_paystub_vault"].includes(el.id)
  ) {
    return;
  }
  el.addEventListener("input", scheduleUpdate);
  el.addEventListener("change", scheduleUpdate);
});

wireCustomSelect(document.getElementById("credit-tier-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("strategy-select"), scheduleUpdate);
wireCustomSelect(document.getElementById("scan-freq-select"), () => {});

document.addEventListener("click", () => closeAllDropdowns());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAllDropdowns();
    document.getElementById("auth-modal-backdrop").hidden = true;
  }
});

let currentLearnView = "howto";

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
      <input type="text" id="glossary-filter-input" value="${filterText.replace(/"/g, "&quot;")}" placeholder="Search terms (e.g., APR, Roth IRA, ETF, Utilization, Real $)..." />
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
      if (tipEl.classList.contains("is-visible") && tipEl.textContent === btn.dataset.tip) {
        hideTip();
      } else {
        showTip(btn);
      }
    } else {
      hideTip();
    }
  });
}

document.getElementById("learn-filter-tabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".learn-pill");
  if (!btn) return;
  currentLearnView = btn.dataset.learnView;
  document.querySelectorAll(".learn-pill").forEach((b) => b.classList.toggle("is-active", b === btn));
  renderLearnContent();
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
        ? `Detected Paystub (${parsed.confidence || "medium"} confidence)`
        : "Could not detect Net Pay — enter manually below";
    document.getElementById("scan-engine-tag").textContent = parsed.engine || "";

    statusEl.hidden = true;
    previewEl.hidden = false;
  } catch (_err) {
    statusEl.textContent = "Unable to scan file. Please upload a clearer PDF/image or enter Net Pay manually.";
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
      // Non-blocking scan metadata log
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

// Supabase Auth Modal & Cloud Sync
function updateAuthUI(user) {
  const loggedOutView = document.getElementById("auth-logged-out-view");
  const loggedInView = document.getElementById("auth-logged-in-view");
  const openBtn = document.getElementById("open-auth-btn");
  const vaultRow = document.getElementById("vault-option-row");

  if (user) {
    loggedOutView.hidden = true;
    loggedInView.hidden = false;
    document.getElementById("auth-user-email").textContent = user.email || "Signed-in User";
    openBtn.textContent = "Account ✓";
    vaultRow.style.display = "flex";
    setSyncBadge("Synced ✓", true);
  } else {
    loggedOutView.hidden = false;
    loggedInView.hidden = true;
    openBtn.textContent = "Sign In / Save";
    vaultRow.style.display = "none";
    setSyncBadge("Local Mode", false);
  }
}

async function syncFromCloudOrSeed() {
  if (!window.ApexCloud?.getUser()) return;
  try {
    setSyncBadge("Loading...", false);
    const cloud = await window.ApexCloud.loadUserPlan();
    if (cloud) {
      applyPlanState({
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
      });
    } else {
      await window.ApexCloud.saveUserPlan(collectPayload());
    }
    setSyncBadge("Synced ✓", true);
  } catch (_err) {
    setSyncBadge("Sync error", false);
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
  if (e.target.id === "auth-modal-backdrop") {
    e.target.hidden = true;
  }
});

document.getElementById("auth-mode-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".view-tab");
  if (!btn) return;
  authMode = btn.dataset.authMode;
  document.querySelectorAll("#auth-mode-tabs .view-tab").forEach((b) => b.classList.toggle("is-active", b === btn));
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
  setSyncBadge("Saving...", false);
  try {
    await window.ApexCloud.saveUserPlan(collectPayload());
    setSyncBadge("Synced ✓", true);
  } catch (_err) {
    setSyncBadge("Sync error", false);
  }
});

document.getElementById("sign-out-btn").addEventListener("click", async () => {
  await window.ApexCloud.signOut();
  updateAuthUI(null);
  document.getElementById("auth-modal-backdrop").hidden = true;
});

// Boot: Restore local state if present, initialize Supabase Auth, register PWA service worker
(async function bootApp() {
  initTooltips();
  renderLearnContent();

  let restored = false;
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      applyPlanState(JSON.parse(saved));
      restored = true;
    }
  } catch (_err) {
    restored = false;
  }
  if (!restored) {
    loadPreset("cards_and_car");
  }

  if (window.ApexCloud) {
    const { user } = await window.ApexCloud.init(async (nextUser) => {
      updateAuthUI(nextUser);
      if (nextUser) {
        await syncFromCloudOrSeed();
      }
    });
    updateAuthUI(user);
    if (user) {
      await syncFromCloudOrSeed();
    }
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
})();
