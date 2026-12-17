/**
 * Theme-aware Interactive SVG Chart Engine for ApexLedger
 * Automatically adapts dimensions and colors to Light / Dark themes without text/dot distortion.
 */
window.ApexCharts = (() => {
  const fmtUSD = (val) => "$" + Math.round(Number(val || 0)).toLocaleString("en-US");
  const fmtUSDExact = (val) =>
    "$" + Number(val || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const esc = (val) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    return {
      grid: v("--grid-line", "rgba(15,23,42,0.08)"),
      muted: v("--muted", "#526074"),
      pos: v("--pos", "#008a44"),
      brand: v("--brand", "#4f46e5"),
      warn: v("--warn", "#b45309"),
      neg: v("--neg", "#dc2626"),
      band: v("--chart-band", "rgba(79,70,229,0.14)"),
      surface: v("--surface", "#ffffff"),
      track: v("--hairline", "rgba(15,23,42,0.08)"),
    };
  }

  function syncSvgDimensions(svg, defaultW, defaultH) {
    const w = svg.clientWidth >= 140 ? Math.round(svg.clientWidth) : defaultW;
    const h = svg.clientHeight >= 100 ? Math.round(svg.clientHeight) : defaultH;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    return { W: w, H: h };
  }

  function bindPointerScrub(svg, onScrub, onReset) {
    let dragging = false;
    svg.onpointerdown = (e) => {
      if (e.pointerType !== "mouse") dragging = true;
      onScrub(e.clientX);
    };
    svg.onpointermove = (e) => {
      if (e.pointerType === "mouse" || dragging) {
        onScrub(e.clientX);
      }
    };
    svg.onpointerup = () => {
      dragging = false;
      onReset();
    };
    svg.onpointercancel = () => {
      dragging = false;
      onReset();
    };
    svg.onpointerleave = (e) => {
      if (e.pointerType === "mouse") {
        dragging = false;
        onReset();
      }
    };
  }

  function renderCashflowDonut(breakdown, totalIncome, freeCashFlow = 0) {
    const svg = document.getElementById("cashflow-donut");
    const legendEl = document.getElementById("cashflow-legend");
    const centerVal = document.getElementById("donut-center-val");
    if (!svg || !legendEl) return;

    const c = getThemeColors();
    centerVal.textContent = fmtUSD(totalIncome);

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

    if (total <= 0) {
      svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c.track}" stroke-width="18" />`;
      legendEl.innerHTML = `<div class="muted small">Enter monthly income to see your cash-flow allocation.</div>`;
      return;
    }

    let offset = 0;
    const rings = segments
      .map((seg) => {
        const dash = (seg.val / total) * circ;
        const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="18" stroke-dasharray="${Math.max(0, dash - 2)} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
        offset += dash;
        return el;
      })
      .join("");

    svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c.track}" stroke-width="18" />${rings}`;

    const deficitHtml =
      freeCashFlow < -0.5
        ? `<div class="debt-inline-flag is-danger">Monthly deficit of ${esc(fmtUSD(Math.abs(freeCashFlow)))} — bills &amp; minimums exceed income</div>`
        : "";

    legendEl.innerHTML =
      deficitHtml +
      segments
        .map((seg) => {
          const pctBase = totalIncome > 0 ? totalIncome : total;
          const pct = Math.round((seg.val / pctBase) * 100);
          return `
            <div class="cf-legend-row">
              <span class="cf-legend-left"><i class="swatch-sq" style="background:${seg.color}"></i>${esc(seg.label)}</span>
              <span class="cf-legend-right num"><strong>${esc(fmtUSD(seg.val))}</strong> <span class="muted">(${pct}%)</span></span>
            </div>
          `;
        })
        .join("");
  }

  function renderDebtBurndown(accelTimeline, minTimeline) {
    const svg = document.getElementById("debt-burndown-chart");
    const readout = document.getElementById("debt-hover-readout");
    if (!svg) return;
    const c = getThemeColors();
    const { W, H } = syncSvgDimensions(svg, 640, 190);

    if (!accelTimeline.length && !minTimeline.length) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" fill="${c.muted}">Debt-free — no active debt balances to plot.</text>`;
      if (readout) readout.textContent = "Zero debt — 100% of leftover cash is ready to save or invest";
      return;
    }

    const padL = 52;
    const padR = 14;
    const padT = 14;
    const padB = 24;

    const maxMonth = Math.max(
      1,
      accelTimeline[accelTimeline.length - 1]?.month || 0,
      minTimeline[minTimeline.length - 1]?.month || 0
    );
    const startBal = accelTimeline[0]?.remaining_balance || minTimeline[0]?.remaining_balance || 100;
    const rawMaxBal = Math.max(
      100,
      ...accelTimeline.map((p) => p.remaining_balance),
      ...minTimeline.map((p) => p.remaining_balance)
    );
    const capLimit = Math.max(startBal * 2.5, ...accelTimeline.map((p) => p.remaining_balance * 1.15), 500);
    const maxBal = Math.min(rawMaxBal, capLimit);

    const xScale = (m) => padL + (m / maxMonth) * (W - padL - padR);
    const yScale = (b) => H - padB - (Math.min(b, maxBal) / maxBal) * (H - padT - padB);

    let html = "";
    for (let i = 0; i <= 3; i++) {
      const val = (maxBal * i) / 3;
      const y = yScale(val);
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${c.grid}" stroke-width="1" />`;
      const lbl = val >= 1000 ? `$${Math.round(val / 1000)}k` : `$${Math.round(val)}`;
      html += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${c.muted}">${lbl}</text>`;
    }

    [0, Math.round(maxMonth / 2), maxMonth].forEach((m) => {
      html += `<text x="${xScale(m)}" y="${H - 5}" text-anchor="middle" font-size="11" fill="${c.muted}">Mo ${m}</text>`;
    });

    if (minTimeline.length) {
      const pts = minTimeline.map((p) => `${xScale(p.month).toFixed(1)},${yScale(p.remaining_balance).toFixed(1)}`).join(" ");
      html += `<polyline fill="none" stroke="${c.neg}" stroke-width="1.8" stroke-dasharray="5 4" points="${pts}" />`;
    }

    if (accelTimeline.length) {
      const pts = accelTimeline.map((p) => `${xScale(p.month).toFixed(1)},${yScale(p.remaining_balance).toFixed(1)}`);
      const lastM = accelTimeline[accelTimeline.length - 1].month;
      html += `<polygon fill="${c.pos}" fill-opacity="0.12" points="${pts.join(" ")} ${xScale(lastM).toFixed(1)},${yScale(0).toFixed(1)} ${xScale(0).toFixed(1)},${yScale(0).toFixed(1)}" />`;
      html += `<polyline fill="none" stroke="${c.pos}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}" />`;
    }

    html += `<line id="debt-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="${c.muted}" stroke-width="1" stroke-dasharray="3 3" style="display:none" />`;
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

    const scrub = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || W <= padL + padR) return;
      const relX = ((clientX - rect.left) / rect.width) * W;
      const frac = Math.min(1, Math.max(0, (relX - padL) / (W - padL - padR)));
      const m = Math.round(frac * maxMonth);
      const line = svg.querySelector("#debt-crosshair");
      if (line) {
        line.setAttribute("x1", xScale(m));
        line.setAttribute("x2", xScale(m));
        line.style.display = "block";
      }
      if (readout) {
        readout.textContent = `Month ${m}  •  Fast-Track: ${fmtUSD(lookupAt(accelTimeline, m))}  vs.  Minimums: ${fmtUSD(lookupAt(minTimeline, m))}`;
      }
    };

    const reset = () => {
      svg.querySelector("#debt-crosshair")?.style.setProperty("display", "none");
      if (readout) readout.textContent = "Hover or drag across the chart to compare payoff dates";
    };

    bindPointerScrub(svg, scrub, reset);
  }

  function renderSparkline(points, isUp) {
    if (!points || points.length < 2) return "";
    const c = getThemeColors();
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
    const color = isUp ? c.pos : c.neg;
    return `<svg class="sparkline" viewBox="0 0 68 24" width="68" height="24" aria-hidden="true"><polyline fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" points="${pts}" /></svg>`;
  }

  function renderRobinhoodPriceChart(asset, timeframe) {
    const svg = document.getElementById("rh-price-chart");
    const symEl = document.getElementById("rh-symbol");
    const nameEl = document.getElementById("rh-name");
    const priceEl = document.getElementById("rh-price");
    const changeEl = document.getElementById("rh-change");
    const statsEl = document.getElementById("rh-stats-strip");
    if (!svg || !asset) return;

    const c = getThemeColors();
    const { W, H } = syncSvgDimensions(svg, 640, 220);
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
    const isUp = endPx >= startPx;
    const color = isUp ? c.pos : c.neg;

    const updateHeader = (pt, label) => {
      priceEl.textContent = fmtUSDExact(pt.price);
      const d = pt.adj - startPx;
      const pct = (d / startPx) * 100.0;
      const sign = d >= 0 ? "+" : "";
      changeEl.textContent = `${sign}${fmtUSDExact(d)} (${sign}${pct.toFixed(2)}% adj.) • ${label}`;
      changeEl.className = `rh-change num ${d >= 0 ? "text-pos" : "text-neg"}`;
    };

    updateHeader({ price: asset.latest_price, adj: endPx }, `${timeframe.toUpperCase()} Total Return`);

    const padL = 10;
    const padR = 10;
    const padT = 14;
    const padB = 24;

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
          <stop offset="0%" stop-color="${color}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${yScale(startPx)}" x2="${W - padR}" y2="${yScale(startPx)}" stroke="${c.grid}" stroke-width="1.2" stroke-dasharray="4 4" />
      <polygon fill="url(#rhGrad)" points="${linePts.join(" ")} ${xScale(pts.length - 1)},${baseY} ${xScale(0)},${baseY}" />
      <polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${linePts.join(" ")}" />
      <line id="rh-crosshair" x1="0" y1="${padT}" x2="0" y2="${baseY}" stroke="${c.muted}" stroke-width="1" style="display:none" />
      <circle id="rh-dot" cx="0" cy="0" r="4.5" fill="${color}" stroke="${c.surface}" stroke-width="2" style="display:none" />
      <text x="${padL}" y="${H - 5}" font-size="11" fill="${c.muted}">${esc(pts[0].date)}</text>
      <text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="11" fill="${c.muted}">${esc(pts[pts.length - 1].date)}</text>
    `;

    const scrub = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || W <= padL + padR) return;
      const relX = ((clientX - rect.left) / rect.width) * W;
      const frac = Math.min(1, Math.max(0, (relX - padL) / (W - padL - padR)));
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

    const reset = () => {
      svg.querySelector("#rh-crosshair")?.style.setProperty("display", "none");
      svg.querySelector("#rh-dot")?.style.setProperty("display", "none");
      updateHeader({ price: asset.latest_price, adj: endPx }, `${timeframe.toUpperCase()} Total Return`);
    };

    bindPointerScrub(svg, scrub, reset);

    const m = asset.metrics || {};
    statsEl.innerHTML = `
      <div><span class="muted small">10Y Annual Avg</span><strong>${esc(m.cagr ?? "—")}%</strong></div>
      <div><span class="muted small">Swing Risk (Vol)</span><strong>${esc(m.ann_vol ?? "—")}%</strong></div>
      <div><span class="muted small">Sharpe (4% rf)</span><strong>${esc(m.sharpe ?? "—")}</strong></div>
      <div><span class="muted small">Worst Drop</span><strong class="text-neg">${esc(m.max_drawdown ?? "—")}%</strong></div>
      <div><span class="muted small">Annual Fee</span><strong>${esc(asset.expense || "—")}</strong></div>
    `;
  }

  function renderWealthFanChart(portfolios, totalYears, selectedMixName = "Classic 20s (90/10)", dollarsMode = "real") {
    const svg = document.getElementById("growth-chart");
    const readout = document.getElementById("wealth-hover-readout");
    if (!svg || !portfolios.length) return;
    const isNominal = dollarsMode === "nominal";
    const pick = (pt, key) => (isNominal && pt[`${key}_nominal`] != null ? pt[`${key}_nominal`] : pt[key]);
    const c = getThemeColors();
    const { W, H } = syncSvgDimensions(svg, 820, 250);

    const padL = 62;
    const padR = 16;
    const padT = 16;
    const padB = 26;

    const bandPortfolio =
      portfolios.find((p) => p.name === selectedMixName) || portfolios[1] || portfolios[0];
    const maxVal = Math.max(
      10000,
      ...portfolios.flatMap((p) => p.curve.map((pt) => pick(pt, "value"))),
      ...(bandPortfolio?.curve.map((pt) => pick(pt, "p90") || pick(pt, "value")) || [])
    );

    const xScale = (yr) => padL + (yr / totalYears) * (W - padL - padR);
    const yScale = (val) => H - padB - (val / maxVal) * (H - padT - padB);
    const colors = [c.pos, c.brand, c.warn];

    let html = "";
    for (let i = 0; i <= 4; i++) {
      const val = (maxVal * i) / 4;
      const y = yScale(val);
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${c.grid}" stroke-width="1" />`;
      const label = val >= 1000000 ? `$${(val / 1000000).toFixed(1)}M` : `$${Math.round(val / 1000)}k`;
      html += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${c.muted}">${label}</text>`;
    }

    const xTicks = Array.from(
      new Set([0, Math.round(totalYears / 4), Math.round(totalYears / 2), Math.round((3 * totalYears) / 4), totalYears])
    );
    xTicks.forEach((yr) => {
      html += `<text x="${xScale(yr)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${c.muted}">Yr ${yr}</text>`;
    });

    if (bandPortfolio?.curve?.length) {
      const upper = bandPortfolio.curve.map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "p90")).toFixed(1)}`);
      const lower = [...bandPortfolio.curve].reverse().map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "p10")).toFixed(1)}`);
      html += `<polygon fill="${c.band}" points="${upper.join(" ")} ${lower.join(" ")}" />`;
    }

    portfolios.forEach((p, idx) => {
      const isFocus = p.name === bandPortfolio.name;
      const points = p.curve.map((pt) => `${xScale(pt.year).toFixed(1)},${yScale(pick(pt, "value")).toFixed(1)}`).join(" ");
      html += `<polyline fill="none" stroke="${colors[idx]}" stroke-width="${isFocus ? 3 : 2}" stroke-opacity="${isFocus ? 1 : 0.8}" stroke-linejoin="round" stroke-linecap="round" points="${points}" />`;
    });

    html += `<line id="wealth-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="${c.muted}" stroke-width="1" stroke-dasharray="3 3" style="display:none" />`;
    svg.innerHTML = html;

    const checkpoints = bandPortfolio.curve;
    const modeTag = isNominal ? "Future $" : "Today's $";
    const scrub = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || W <= padL + padR) return;
      const relX = ((clientX - rect.left) / rect.width) * W;
      const frac = Math.min(1, Math.max(0, (relX - padL) / (W - padL - padR)));
      const targetYr = frac * totalYears;
      let idx = 0;
      let bestDist = Infinity;
      checkpoints.forEach((pt, i) => {
        const d = Math.abs(pt.year - targetYr);
        if (d < bestDist) {
          bestDist = d;
          idx = i;
        }
      });
      const yr = checkpoints[idx].year;
      const line = svg.querySelector("#wealth-crosshair");
      if (line) {
        line.setAttribute("x1", xScale(yr));
        line.setAttribute("x2", xScale(yr));
        line.style.display = "block";
      }
      if (readout) {
        const bandPt = bandPortfolio.curve[idx];
        readout.textContent = `Year ${yr} (${modeTag})  •  ${bandPortfolio.name}: ${fmtUSD(pick(bandPt, "value"))} (10th–90th: ${fmtUSD(pick(bandPt, "p10"))} – ${fmtUSD(pick(bandPt, "p90"))})`;
      }
    };

    const reset = () => {
      svg.querySelector("#wealth-crosshair")?.style.setProperty("display", "none");
      if (readout) readout.textContent = `Hover or drag across the chart to inspect wealth (${modeTag})`;
    };

    bindPointerScrub(svg, scrub, reset);
  }

  return {
    renderCashflowDonut,
    renderDebtBurndown,
    renderSparkline,
    renderRobinhoodPriceChart,
    renderWealthFanChart,
  };
})();
