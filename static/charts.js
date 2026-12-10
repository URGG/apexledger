/**
 * Interactive SVG Chart Engine for ApexLedger:
 * - Rocket Money cashflow donut
 * - Rocket Money dual-curve debt burn-down with hover crosshair
 * - Robinhood-style ETF price chart & sparklines with hover crosshair
 * - 40-year Monte Carlo fan chart (10th-90th band) with hover crosshair
 */
window.ApexCharts = (() => {
  const fmtUSD = (val) => "$" + Math.round(Number(val || 0)).toLocaleString("en-US");
  const fmtUSDExact = (val) => "$" + Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function renderCashflowDonut(breakdown, totalIncome) {
    const svg = document.getElementById("cashflow-donut");
    const legendEl = document.getElementById("cashflow-legend");
    const centerVal = document.getElementById("donut-center-val");
    if (!svg || !legendEl) return;

    centerVal.textContent = fmtUSD(totalIncome);

    const segments = [
      { key: "rent", label: "Housing / Rent", val: breakdown.rent || 0, color: "#60a5fa" },
      { key: "bills", label: "Bills, Food & Transit", val: breakdown.bills_and_living || 0, color: "#818cf8" },
      { key: "min", label: "Debt Minimums", val: breakdown.debt_minimums || 0, color: "#f59e0b" },
      { key: "accel", label: "Extra Debt Payoff", val: breakdown.debt_accelerated || 0, color: "#ef4444" },
      { key: "inv", label: "Investing", val: breakdown.investing_now || 0, color: "#10b981" },
      { key: "buf", label: "Cash Buffer", val: breakdown.remaining_buffer || 0, color: "#4b5563" },
    ].filter((s) => s.val > 0.5);

    const total = segments.reduce((acc, s) => acc + s.val, 0);
    const cx = 90;
    const cy = 90;
    const r = 68;
    const circ = 2 * Math.PI * r;

    if (total <= 0) {
      svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#222731" stroke-width="18" />`;
      legendEl.innerHTML = `<div class="muted small">Enter monthly income to see your cash-flow allocation donut.</div>`;
      return;
    }

    let offset = 0;
    const rings = segments
      .map((seg) => {
        const dash = (seg.val / total) * circ;
        const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="18" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
        offset += dash;
        return el;
      })
      .join("");

    svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1b2029" stroke-width="18" />${rings}`;

    legendEl.innerHTML = segments
      .map((seg) => {
        const pct = totalIncome > 0 ? Math.round((seg.val / totalIncome) * 100) : Math.round((seg.val / total) * 100);
        return `
          <div class="cf-legend-row">
            <span class="cf-legend-left"><i class="swatch-sq" style="background:${seg.color}"></i>${seg.label}</span>
            <span class="cf-legend-right num"><strong>${fmtUSD(seg.val)}</strong> <span class="muted">(${pct}%)</span></span>
          </div>
        `;
      })
      .join("");
  }

  function renderDebtBurndown(accelTimeline, minTimeline) {
    const svg = document.getElementById("debt-burndown-chart");
    const readout = document.getElementById("debt-hover-readout");
    if (!svg) return;

    if (!accelTimeline.length && !minTimeline.length) {
      svg.innerHTML = `<text x="320" y="95" text-anchor="middle" font-size="12" fill="#6b7280">Debt-free — no active debt balances to plot.</text>`;
      if (readout) readout.textContent = "No active debts";
      return;
    }

    const W = 640;
    const H = 190;
    const padL = 56;
    const padR = 14;
    const padT = 14;
    const padB = 24;

    const maxMonth = Math.max(
      1,
      accelTimeline[accelTimeline.length - 1]?.month || 0,
      minTimeline[minTimeline.length - 1]?.month || 0
    );
    const maxBal = Math.max(
      100,
      ...accelTimeline.map((p) => p.remaining_balance),
      ...minTimeline.map((p) => p.remaining_balance)
    );

    const xScale = (m) => padL + (m / maxMonth) * (W - padL - padR);
    const yScale = (b) => H - padB - (b / maxBal) * (H - padT - padB);

    let html = "";
    for (let i = 0; i <= 3; i++) {
      const val = (maxBal * i) / 3;
      const y = yScale(val);
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#222731" stroke-width="1" />`;
      html += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#6b7280">$${Math.round(val / 1000)}k</text>`;
    }

    [0, Math.round(maxMonth / 2), maxMonth].forEach((m) => {
      html += `<text x="${xScale(m)}" y="${H - 5}" text-anchor="middle" font-size="10.5" fill="#6b7280">Mo ${m}</text>`;
    });

    if (minTimeline.length) {
      const pts = minTimeline.map((p) => `${xScale(p.month)},${yScale(p.remaining_balance)}`).join(" ");
      html += `<polyline fill="none" stroke="#ef4444" stroke-width="1.75" stroke-dasharray="4 4" points="${pts}" />`;
    }

    if (accelTimeline.length) {
      const pts = accelTimeline.map((p) => `${xScale(p.month)},${yScale(p.remaining_balance)}`);
      const lastM = accelTimeline[accelTimeline.length - 1].month;
      html += `<polygon fill="rgba(16, 185, 129, 0.14)" points="${pts.join(" ")} ${xScale(lastM)},${yScale(0)} ${xScale(0)},${yScale(0)}" />`;
      html += `<polyline fill="none" stroke="#10b981" stroke-width="2.25" points="${pts.join(" ")}" />`;
    }

    html += `<line id="debt-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#9ca3af" stroke-width="1" stroke-dasharray="2 2" style="display:none" />`;
    svg.innerHTML = html;

    const lookupAt = (timeline, month) => {
      if (!timeline.length) return 0;
      let best = timeline[0];
      for (const pt of timeline) {
        if (pt.month <= month) best = pt;
        else break;
      }
      return month > timeline[timeline.length - 1].month ? 0 : best.remaining_balance;
    };

    svg.onmousemove = (e) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * W;
      const frac = Math.min(1, Math.max(0, (relX - padL) / (W - padL - padR)));
      const m = Math.round(frac * maxMonth);
      const line = svg.querySelector("#debt-crosshair");
      if (line) {
        line.setAttribute("x1", xScale(m));
        line.setAttribute("x2", xScale(m));
        line.style.display = "block";
      }
      if (readout) {
        readout.textContent = `Month ${m}  •  Accelerated: ${fmtUSD(lookupAt(accelTimeline, m))}  vs.  Minimums: ${fmtUSD(lookupAt(minTimeline, m))}`;
      }
    };
    svg.onmouseleave = () => {
      const line = svg.querySelector("#debt-crosshair");
      if (line) line.style.display = "none";
      if (readout) readout.textContent = "Hover curve to inspect monthly debt balance";
    };
  }

  function renderSparkline(points, isUp) {
    if (!points || points.length < 2) return "";
    const slice = points.slice(-52);
    const vals = slice.map((p) => p.adj);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1e-6, maxV - minV);
    const pts = vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * 68;
        const y = 22 - ((v - minV) / span) * 18;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const color = isUp ? "#10b981" : "#ef4444";
    return `<svg class="sparkline" viewBox="0 0 68 24" width="68" height="24"><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts}" /></svg>`;
  }

  function renderRobinhoodPriceChart(asset, timeframe) {
    const svg = document.getElementById("rh-price-chart");
    const symEl = document.getElementById("rh-symbol");
    const nameEl = document.getElementById("rh-name");
    const priceEl = document.getElementById("rh-price");
    const changeEl = document.getElementById("rh-change");
    const statsEl = document.getElementById("rh-stats-strip");
    if (!svg || !asset) return;

    const tfWeeks = { "1m": 5, "3m": 14, "6m": 27, "1y": 53, "5y": 261, "10y": 9999 };
    const count = tfWeeks[timeframe] || 53;
    const pts = (asset.points || []).slice(-count);

    symEl.textContent = asset.symbol;
    nameEl.textContent = asset.name;

    if (pts.length < 2) {
      priceEl.textContent = "$—";
      changeEl.textContent = "Market history unavailable";
      svg.innerHTML = "";
      return;
    }

    const startPx = pts[0].adj;
    const endPx = pts[pts.length - 1].adj;
    const diff = endPx - startPx;
    const diffPct = (diff / startPx) * 100.0;
    const isUp = diff >= 0;
    const color = isUp ? "#10b981" : "#ef4444";

    const updateHeader = (pt, label) => {
      priceEl.textContent = fmtUSDExact(pt.price);
      const d = pt.adj - startPx;
      const pct = (d / startPx) * 100.0;
      const sign = d >= 0 ? "+" : "";
      changeEl.textContent = `${sign}${fmtUSDExact(d)} (${sign}${pct.toFixed(2)}%) • ${label}`;
      changeEl.className = `rh-change num ${d >= 0 ? "text-pos" : "text-neg"}`;
    };

    updateHeader(
      { price: asset.latest_price, adj: endPx },
      `${timeframe.toUpperCase()} Total Return`
    );

    const W = 640;
    const H = 220;
    const padL = 10;
    const padR = 10;
    const padT = 14;
    const padB = 22;

    const vals = pts.map((p) => p.adj);
    const minV = Math.min(...vals) * 0.985;
    const maxV = Math.max(...vals) * 1.015;
    const span = Math.max(1e-6, maxV - minV);

    const xScale = (i) => padL + (i / (pts.length - 1)) * (W - padL - padR);
    const yScale = (v) => H - padB - ((v - minV) / span) * (H - padT - padB);

    const linePts = pts.map((p, i) => `${xScale(i).toFixed(1)},${yScale(p.adj).toFixed(1)}`);
    const baseY = H - padB;

    svg.innerHTML = `
      <defs>
        <linearGradient id="rhGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.24" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${yScale(startPx)}" x2="${W - padR}" y2="${yScale(startPx)}" stroke="#303744" stroke-width="1" stroke-dasharray="3 3" />
      <polygon fill="url(#rhGrad)" points="${linePts.join(" ")} ${xScale(pts.length - 1)},${baseY} ${xScale(0)},${baseY}" />
      <polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" points="${linePts.join(" ")}" />
      <line id="rh-crosshair" x1="0" y1="${padT}" x2="0" y2="${baseY}" stroke="#9ca3af" stroke-width="1" style="display:none" />
      <circle id="rh-dot" cx="0" cy="0" r="4" fill="${color}" stroke="#0b0d10" stroke-width="2" style="display:none" />
      <text x="${padL}" y="${H - 4}" font-size="10.5" fill="#6b7280">${pts[0].date}</text>
      <text x="${W - padR}" y="${H - 4}" text-anchor="end" font-size="10.5" fill="#6b7280">${pts[pts.length - 1].date}</text>
    `;

    const scrub = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const idx = Math.round(frac * (pts.length - 1));
      const pt = pts[idx];
      const cx = xScale(idx);
      const cy = yScale(pt.adj);
      const line = svg.querySelector("#rh-crosshair");
      const dot = svg.querySelector("#rh-dot");
      if (line) {
        line.setAttribute("x1", cx);
        line.setAttribute("x2", cx);
        line.style.display = "block";
      }
      if (dot) {
        dot.setAttribute("cx", cx);
        dot.setAttribute("cy", cy);
        dot.style.display = "block";
      }
      updateHeader(pt, pt.date);
    };

    svg.onmousemove = (e) => scrub(e.clientX);
    svg.ontouchmove = (e) => {
      if (e.touches?.[0]) scrub(e.touches[0].clientX);
    };
    svg.onmouseleave = () => {
      svg.querySelector("#rh-crosshair")?.style.setProperty("display", "none");
      svg.querySelector("#rh-dot")?.style.setProperty("display", "none");
      updateHeader({ price: asset.latest_price, adj: endPx }, `${timeframe.toUpperCase()} Total Return`);
    };

    const m = asset.metrics || {};
    statsEl.innerHTML = `
      <div><span class="muted small">10Y CAGR</span><strong>${m.cagr ?? "—"}%</strong></div>
      <div><span class="muted small">Annual Vol</span><strong>${m.ann_vol ?? "—"}%</strong></div>
      <div><span class="muted small">Sharpe (4% rf)</span><strong>${m.sharpe ?? "—"}</strong></div>
      <div><span class="muted small">Max Drawdown</span><strong class="text-neg">${m.max_drawdown ?? "—"}%</strong></div>
      <div><span class="muted small">Expense Ratio</span><strong>${asset.expense || "—"}</strong></div>
    `;
  }

  function renderWealthFanChart(portfolios, totalYears) {
    const svg = document.getElementById("growth-chart");
    const readout = document.getElementById("wealth-hover-readout");
    if (!svg || !portfolios.length) return;

    const W = 820;
    const H = 250;
    const padL = 64;
    const padR = 16;
    const padT = 16;
    const padB = 26;

    const bandPortfolio = portfolios[1] || portfolios[0];
    const maxVal = Math.max(
      10000,
      ...portfolios.flatMap((p) => p.curve.map((pt) => pt.value)),
      ...(bandPortfolio?.curve.map((pt) => pt.p90 || pt.value) || [])
    );

    const xScale = (yr) => padL + (yr / totalYears) * (W - padL - padR);
    const yScale = (val) => H - padB - (val / maxVal) * (H - padT - padB);
    const colors = ["#10b981", "#60a5fa", "#f59e0b"];

    let html = "";
    for (let i = 0; i <= 4; i++) {
      const val = (maxVal * i) / 4;
      const y = yScale(val);
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#222731" stroke-width="1" />`;
      const label = val >= 1000000 ? `$${(val / 1000000).toFixed(1)}M` : `$${Math.round(val / 1000)}k`;
      html += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#6b7280">${label}</text>`;
    }

    [0, Math.round(totalYears / 4), Math.round(totalYears / 2), Math.round((3 * totalYears) / 4), totalYears].forEach((yr) => {
      html += `<text x="${xScale(yr)}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#6b7280">Yr ${yr}</text>`;
    });

    // Shaded 10th-90th percentile confidence band for Classic 90/10
    if (bandPortfolio?.curve?.length) {
      const upper = bandPortfolio.curve.map((pt) => `${xScale(pt.year)},${yScale(pt.p90)}`);
      const lower = [...bandPortfolio.curve].reverse().map((pt) => `${xScale(pt.year)},${yScale(pt.p10)}`);
      html += `<polygon fill="rgba(96, 165, 250, 0.14)" points="${upper.join(" ")} ${lower.join(" ")}" />`;
    }

    portfolios.forEach((p, idx) => {
      const points = p.curve.map((pt) => `${xScale(pt.year)},${yScale(pt.value)}`).join(" ");
      html += `<polyline fill="none" stroke="${colors[idx]}" stroke-width="2.2" stroke-linejoin="round" points="${points}" />`;
    });

    html += `<line id="wealth-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#9ca3af" stroke-width="1" stroke-dasharray="2 2" style="display:none" />`;
    svg.innerHTML = html;

    const checkpoints = portfolios[0].curve;
    svg.onmousemove = (e) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * W;
      const frac = Math.min(1, Math.max(0, (relX - padL) / (W - padL - padR)));
      const idx = Math.round(frac * (checkpoints.length - 1));
      const yr = checkpoints[idx].year;
      const line = svg.querySelector("#wealth-crosshair");
      if (line) {
        line.setAttribute("x1", xScale(yr));
        line.setAttribute("x2", xScale(yr));
        line.style.display = "block";
      }
      if (readout) {
        const p90_10 = bandPortfolio.curve[idx];
        readout.textContent = `Year ${yr} (Today's $)  •  All-Stock Med: ${fmtUSD(portfolios[0].curve[idx].value)}  |  90/10 Range: ${fmtUSD(p90_10.p10)} – ${fmtUSD(p90_10.value)} – ${fmtUSD(p90_10.p90)}`;
      }
    };
    svg.onmouseleave = () => {
      const line = svg.querySelector("#wealth-crosshair");
      if (line) line.style.display = "none";
      if (readout) readout.textContent = "Hover chart to inspect median & 10th–90th range by year";
    };
  }

  return {
    renderCashflowDonut,
    renderDebtBurndown,
    renderSparkline,
    renderRobinhoodPriceChart,
    renderWealthFanChart,
  };
})();
