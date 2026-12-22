"""Pure-Python Multi-Layer Perceptron (MLP) for quantitative ETF factor scoring.

Trained strictly with walk-forward time-series validation and a 13-week purge gap
so zero future information leaks into validation metrics.
"""

from __future__ import annotations

import math
import random
import threading
from operator import mul
from typing import Any

from market_data import CORE_ETF_SYMBOLS, fetch_symbol_history, get_market_data, sanitize_symbol

_PREDICT_LOCK = threading.Lock()
_PREDICT_BASE_CACHE: dict[tuple[str, int, str], dict[str, Any]] = {}

FEATURE_NAMES = [
    "4W Momentum",
    "13W Momentum",
    "26W Momentum",
    "52W Momentum",
    "13W Volatility",
    "52W Volatility",
    "52W Drawdown",
    "14W RSI (Norm)",
]
FORWARD_WEEKS = 13
SUPPORTED_HORIZONS = {4: "1 Month", 13: "3 Months", 26: "6 Months", 52: "1 Year"}


def _sample_std(vals: list[float]) -> float:
    n = len(vals)
    if n < 2:
        return 0.0
    mean = sum(vals) / n
    return math.sqrt(sum((v - mean) ** 2 for v in vals) / (n - 1))


def _compute_rsi_norm(prices: list[float], end_idx: int, period: int = 14) -> float:
    """Compute RSI over [end_idx - period, end_idx] and scale from [0, 100] to [-1, 1]."""
    gains = 0.0
    losses = 0.0
    for j in range(end_idx - period + 1, end_idx + 1):
        diff = prices[j] - prices[j - 1]
        if diff >= 0:
            gains += diff
        else:
            losses -= diff
    avg_gain = gains / period
    avg_loss = losses / period
    if avg_loss < 1e-12:
        rsi = 100.0 if avg_gain > 0 else 50.0
    else:
        rs = avg_gain / avg_loss
        rsi = 100.0 - (100.0 / (1.0 + rs))
    return (rsi - 50.0) / 50.0


def extract_feature_vector(prices: list[float], idx: int) -> list[float] | None:
    """Compute 8 causal quantitative features using only prices up to index idx."""
    if idx < 52 or idx >= len(prices):
        return None

    window = prices[idx - 52 : idx + 1]
    if any(px is None or not math.isfinite(px) or px <= 0 for px in window):
        return None

    p_now = prices[idx]
    mom_4 = (p_now / prices[idx - 4]) - 1.0
    mom_13 = (p_now / prices[idx - 13]) - 1.0
    mom_26 = (p_now / prices[idx - 26]) - 1.0
    mom_52 = (p_now / prices[idx - 52]) - 1.0

    rets_13 = [(prices[j] / prices[j - 1]) - 1.0 for j in range(idx - 12, idx + 1)]
    rets_52 = [(prices[j] / prices[j - 1]) - 1.0 for j in range(idx - 51, idx + 1)]
    vol_13 = _sample_std(rets_13) * math.sqrt(52.0)
    vol_52 = _sample_std(rets_52) * math.sqrt(52.0)

    peak_52 = max(prices[idx - 52 : idx + 1])
    drawdown_52 = (p_now / peak_52) - 1.0 if peak_52 > 0 else 0.0
    rsi_norm = _compute_rsi_norm(prices, idx, period=14)

    return [mom_4, mom_13, mom_26, mom_52, vol_13, vol_52, drawdown_52, rsi_norm]


class PurePythonMLP:
    """Deterministic 2-hidden-layer MLP (in_dim -> h1 -> h2 -> 1) with tanh + Adam + L2."""

    def __init__(self, in_dim: int = 8, h1: int = 12, h2: int = 6, seed: int = 42) -> None:
        rng = random.Random(seed)
        self.dims = [in_dim, h1, h2, 1]
        self.weights: list[list[list[float]]] = []
        self.biases: list[list[float]] = []

        for d_in, d_out in zip(self.dims[:-1], self.dims[1:]):
            # Xavier/Glorot uniform initialization for tanh / linear layers
            limit = math.sqrt(6.0 / (d_in + d_out))
            w = [[rng.uniform(-limit, limit) for _ in range(d_in)] for _ in range(d_out)]
            b = [0.0 for _ in range(d_out)]
            self.weights.append(w)
            self.biases.append(b)

    def forward_with_cache(self, x: list[float]) -> tuple[float, list[list[float]], list[list[float]]]:
        """Forward pass returning scalar output, layer activations, and pre-activations."""
        acts = [list(x)]
        zs: list[list[float]] = []
        last_idx = len(self.weights) - 1

        for l_idx, (w, b) in enumerate(zip(self.weights, self.biases)):
            prev_a = acts[-1]
            z = [sum(w[o][i] * prev_a[i] for i in range(len(prev_a))) + b[o] for o in range(len(w))]
            zs.append(z)
            if l_idx < last_idx:
                a = [math.tanh(val) for val in z]
            else:
                a = list(z)  # linear output
            acts.append(a)

        return acts[-1][0], acts, zs

    def predict(self, x: list[float]) -> float:
        out, _, _ = self.forward_with_cache(x)
        return out

    def input_gradients(self, x: list[float]) -> list[float]:
        """Compute exact analytical gradient d(output)/d(x_i) via backward pass."""
        _, acts, _ = self.forward_with_cache(x)
        delta = [1.0]
        for l_idx in range(len(self.weights) - 1, -1, -1):
            w_l = self.weights[l_idx]
            prev_a = acts[l_idx]
            in_dim = len(prev_a)
            next_delta = [0.0] * in_dim
            for o, d_o in enumerate(delta):
                row = w_l[o]
                for i in range(in_dim):
                    next_delta[i] += d_o * row[i]
            if l_idx > 0:
                delta = [next_delta[i] * (1.0 - prev_a[i] * prev_a[i]) for i in range(in_dim)]
            else:
                delta = next_delta
        return delta

    def compute_loss_and_grads(
        self,
        xs: list[list[float]],
        ys: list[float],
        l2_reg: float = 1e-3,
    ) -> tuple[float, list[list[list[float]]], list[list[float]]]:
        """Compute exact MSE + 0.5*l2*||W||^2 loss and parameter gradients over batch."""
        n = len(xs)
        weights, biases = self.weights, self.biases
        num_l = len(weights)
        grad_w = [[[0.0] * len(row) for row in w] for w in weights]
        grad_b = [[0.0] * len(b) for b in biases]
        mse_sum = 0.0
        two_over_n = 2.0 / n
        out_dims = [len(w) for w in weights]
        cols_T = [list(zip(*w_l)) for w_l in weights]
        tanh = math.tanh

        for x, y in zip(xs, ys):
            acts = [x]
            prev_a = x
            for l_idx in range(num_l):
                w_l, b_l = weights[l_idx], biases[l_idx]
                if l_idx < num_l - 1:
                    next_a = [tanh(sum(map(mul, w_l[o], prev_a)) + b_l[o]) for o in range(out_dims[l_idx])]
                else:
                    next_a = [sum(map(mul, w_l[o], prev_a)) + b_l[o] for o in range(out_dims[l_idx])]
                acts.append(next_a)
                prev_a = next_a

            err = prev_a[0] - y
            mse_sum += err * err
            delta = [two_over_n * err]

            for l_idx in range(num_l - 1, -1, -1):
                prev_a = acts[l_idx]
                gw_l, gb_l = grad_w[l_idx], grad_b[l_idx]
                for o, d_o in enumerate(delta):
                    gb_l[o] += d_o
                    gw_row = gw_l[o]
                    for i, ai in enumerate(prev_a):
                        gw_row[i] += d_o * ai
                if l_idx > 0:
                    c_l = cols_T[l_idx]
                    delta = [sum(map(mul, c_l[i], delta)) * (1.0 - ai * ai) for i, ai in enumerate(prev_a)]

        reg_loss = 0.0
        for l_idx, w_l in enumerate(weights):
            gw_l = grad_w[l_idx]
            for o, row in enumerate(w_l):
                gw_row = gw_l[o]
                for i, w_val in enumerate(row):
                    reg_loss += 0.5 * l2_reg * (w_val * w_val)
                    gw_row[i] += l2_reg * w_val

        return (mse_sum / n) + reg_loss, grad_w, grad_b

    def fit(
        self,
        xs: list[list[float]],
        ys: list[float],
        epochs: int = 80,
        lr: float = 0.02,
        l2_reg: float = 2e-3,
    ) -> list[float]:
        """Train network using full-batch Adam optimizer."""
        if not xs:
            return []

        m_w = [[[0.0 for _ in row] for row in w] for w in self.weights]
        v_w = [[[0.0 for _ in row] for row in w] for w in self.weights]
        m_b = [[0.0 for _ in b] for b in self.biases]
        v_b = [[0.0 for _ in b] for b in self.biases]

        beta1, beta2, eps = 0.9, 0.999, 1e-8
        losses: list[float] = []

        for step in range(1, epochs + 1):
            loss, gw, gb = self.compute_loss_and_grads(xs, ys, l2_reg=l2_reg)
            losses.append(loss)

            b1_corr = 1.0 - beta1**step
            b2_corr = 1.0 - beta2**step

            for l_idx in range(len(self.weights)):
                for o in range(len(self.weights[l_idx])):
                    gb_val = gb[l_idx][o]
                    m_b[l_idx][o] = beta1 * m_b[l_idx][o] + (1.0 - beta1) * gb_val
                    v_b[l_idx][o] = beta2 * v_b[l_idx][o] + (1.0 - beta2) * (gb_val * gb_val)
                    m_hat_b = m_b[l_idx][o] / b1_corr
                    v_hat_b = v_b[l_idx][o] / b2_corr
                    self.biases[l_idx][o] -= lr * m_hat_b / (math.sqrt(v_hat_b) + eps)

                    for i in range(len(self.weights[l_idx][o])):
                        gw_val = gw[l_idx][o][i]
                        m_w[l_idx][o][i] = beta1 * m_w[l_idx][o][i] + (1.0 - beta1) * gw_val
                        v_w[l_idx][o][i] = beta2 * v_w[l_idx][o][i] + (1.0 - beta2) * (gw_val * gw_val)
                        m_hat_w = m_w[l_idx][o][i] / b1_corr
                        v_hat_w = v_w[l_idx][o][i] / b2_corr
                        self.weights[l_idx][o][i] -= lr * m_hat_w / (math.sqrt(v_hat_w) + eps)

        return losses


def _fit_scaler(xs: list[list[float]]) -> tuple[list[float], list[float]]:
    dim = len(xs[0])
    means = [sum(row[j] for row in xs) / len(xs) for j in range(dim)]
    stds = []
    for j in range(dim):
        s = _sample_std([row[j] for row in xs])
        stds.append(s if s > 1e-8 else 1.0)
    return means, stds


def _apply_scaler(xs: list[list[float]], means: list[float], stds: list[float]) -> list[list[float]]:
    return [[(row[j] - means[j]) / stds[j] for j in range(len(means))] for row in xs]


def _classify_regime(raw_feat: list[float]) -> dict[str, str]:
    """Classify asset regime from 8 trailing price/vol/RSI features."""
    mom_4, _, _, mom_52, vol_13, _, dd_52, rsi_norm = raw_feat
    rsi = 50.0 + 50.0 * rsi_norm
    if dd_52 <= -0.15 and mom_4 > 0.0:
        return {"label": "Drawdown Recovery", "tone": "info"}
    if dd_52 <= -0.15:
        return {"label": "Bear Drawdown", "tone": "warn"}
    if vol_13 > 0.28:
        return {"label": "High-Vol Consolidation", "tone": "warn"}
    if mom_52 > 0.12 and rsi > 68.0:
        return {"label": "Strong Rally (Extended)", "tone": "info"}
    if mom_52 > 0.0 and vol_13 <= 0.22:
        return {"label": "Low-Vol Uptrend", "tone": "good"}
    return {"label": "Mixed / Neutral", "tone": "info"}


def _format_feature_reading(idx: int, val: float) -> str:
    if idx == 7:
        return f"RSI {round(50.0 + 50.0 * val, 1)}"
    return f"{'+' if val >= 0 else ''}{round(val * 100.0, 1)}%"


def _explain_prediction(
    model: PurePythonMLP,
    raw_feat: list[float],
    scaled_feat: list[float],
    limit: int = 4,
) -> list[dict[str, Any]]:
    """Compute top input feature attributions pushing the model prediction."""
    grads = model.input_gradients(scaled_feat)
    drivers: list[dict[str, Any]] = []
    for j, (name, g, sx, rx) in enumerate(zip(FEATURE_NAMES, grads, scaled_feat, raw_feat)):
        contrib = g * sx
        drivers.append(
            {
                "feature": name.replace(" (Norm)", ""),
                "raw_display": _format_feature_reading(j, rx),
                "impact": round(contrib, 3),
                "effect": "bullish" if contrib >= 0 else "caution",
            }
        )
    drivers.sort(key=lambda d: -abs(d["impact"]))
    return drivers[:limit]


def _quantile(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = max(0.0, min(1.0, q)) * (len(sorted_vals) - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return sorted_vals[lo]
    w = pos - lo
    return sorted_vals[lo] * (1.0 - w) + sorted_vals[hi] * w


def run_nn_etf_analysis(assets: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Train & walk-forward-validate MLP on real ETF histories, then rank current opportunities."""
    available = [s for s in CORE_ETF_SYMBOLS if s in assets and len(assets[s].get("points", [])) >= 120]
    if len(available) < 3:
        return {
            "available": False,
            "reason": "Requires live or cached 10-year ETF price history (at least 120 weeks).",
            "rankings": [],
        }

    # Build causal samples indexed by date for strict chronological splitting
    samples: list[dict[str, Any]] = []
    latest_features: dict[str, dict[str, Any]] = {}

    for sym in available:
        pts = assets[sym]["points"]
        prices = [p["adj"] for p in pts]
        dates = [p["date"] for p in pts]

        # Current live feature row (at final observation)
        cur_feat = extract_feature_vector(prices, len(prices) - 1)
        if cur_feat is not None:
            latest_features[sym] = {"date": dates[-1], "features": cur_feat}

        for idx in range(52, len(prices) - FORWARD_WEEKS):
            feat = extract_feature_vector(prices, idx)
            if feat is None:
                continue
            if prices[idx + FORWARD_WEEKS] <= 0 or not math.isfinite(prices[idx + FORWARD_WEEKS]):
                continue
            fwd_ret = (prices[idx + FORWARD_WEEKS] / prices[idx]) - 1.0
            vol_13 = max(feat[4], 0.08)
            # Forward quarterly Sharpe-like target: return per unit volatility
            target_risk_adj = fwd_ret / vol_13
            samples.append(
                {
                    "date": dates[idx],
                    "target_date": dates[idx + FORWARD_WEEKS],
                    "symbol": sym,
                    "x": feat,
                    "y": target_risk_adj,
                    "fwd_ret": fwd_ret,
                }
            )

    samples.sort(key=lambda r: r["date"])
    unique_dates = sorted({r["date"] for r in samples})
    if len(unique_dates) < 60:
        return {"available": False, "reason": "Insufficient historical dates.", "rankings": []}

    split_idx = int(len(unique_dates) * 0.70)
    test_start_date = unique_dates[split_idx]

    # Strict purge: every training sample's forward target window must end BEFORE test_start_date
    train_rows = [r for r in samples if r["target_date"] < test_start_date]
    test_rows = [r for r in samples if r["date"] >= test_start_date]
    train_cutoff_date = train_rows[-1]["date"] if train_rows else ""
    if len(train_rows) < 30 or len(test_rows) < 10:
        return {"available": False, "reason": "Insufficient purged split samples.", "rankings": []}

    train_x_raw = [r["x"] for r in train_rows]
    train_y = [r["y"] for r in train_rows]
    means, stds = _fit_scaler(train_x_raw)
    train_x = _apply_scaler(train_x_raw, means, stds)

    val_model = PurePythonMLP(in_dim=8, h1=12, h2=6, seed=42)
    val_model.fit(train_x, train_y, epochs=50, lr=0.025, l2_reg=3e-3)

    # Evaluate strictly out-of-sample on unseen final 30% of dates
    test_x = _apply_scaler([r["x"] for r in test_rows], means, stds)
    preds_test = [val_model.predict(x) for x in test_x]

    dir_hits = 0
    abs_err_sum = 0.0
    by_date: dict[str, list[tuple[str, float, float]]] = {}
    for row, pred in zip(test_rows, preds_test):
        actual_y = row["y"]
        if (pred >= 0 and actual_y >= 0) or (pred < 0 and actual_y < 0):
            dir_hits += 1
        abs_err_sum += abs(pred - actual_y)
        by_date.setdefault(row["date"], []).append((row["symbol"], pred, row["fwd_ret"]))

    # Out-of-sample cross-sectional top-pick vs equal-weight average 13W return
    top_pick_rets: list[float] = []
    eq_weight_rets: list[float] = []
    for dt_rows in by_date.values():
        if len(dt_rows) < 3:
            continue
        best_sym_row = max(dt_rows, key=lambda x: x[1])
        top_pick_rets.append(best_sym_row[2])
        eq_weight_rets.append(sum(x[2] for x in dt_rows) / len(dt_rows))

    oos_dir_acc = round((dir_hits / max(1, len(test_rows))) * 100.0, 1)
    oos_mae = round(abs_err_sum / max(1, len(test_rows)), 3)
    top_avg_13w = round((sum(top_pick_rets) / max(1, len(top_pick_rets))) * 100.0, 2)
    eq_avg_13w = round((sum(eq_weight_rets) / max(1, len(eq_weight_rets))) * 100.0, 2)

    # Refit final model on all available samples up to today (with scaler fit on all samples)
    all_x_raw = [r["x"] for r in samples]
    all_y = [r["y"] for r in samples]
    full_means, full_stds = _fit_scaler(all_x_raw)
    all_x = _apply_scaler(all_x_raw, full_means, full_stds)

    final_model = PurePythonMLP(in_dim=8, h1=12, h2=6, seed=42)
    final_model.fit(all_x, all_y, epochs=55, lr=0.025, l2_reg=3e-3)

    rankings: list[dict[str, Any]] = []
    for sym in available:
        info = latest_features.get(sym)
        if not info:
            continue
        raw_f = info["features"]
        scaled_f = _apply_scaler([raw_f], full_means, full_stds)[0]
        raw_pred = final_model.predict(scaled_f)
        # Map risk-adjusted signal smoothly to a 0-100 quantitative score via overflow-safe sigmoid
        exponent = max(-50.0, min(50.0, -2.2 * raw_pred))
        score = round(100.0 / (1.0 + math.exp(exponent)), 1)
        metrics = assets[sym].get("metrics", {})
        rankings.append(
            {
                "symbol": sym,
                "name": assets[sym]["name"],
                "role": assets[sym]["role"],
                "price": assets[sym]["latest_price"],
                "expense": assets[sym]["expense"],
                "nn_score": score,
                "pred_risk_adj_13w": round(raw_pred, 3),
                "mom_13w_pct": round(raw_f[1] * 100.0, 2),
                "mom_52w_pct": round(raw_f[3] * 100.0, 2),
                "vol_52w_pct": round(raw_f[5] * 100.0, 2),
                "drawdown_52w_pct": round(raw_f[6] * 100.0, 2),
                "cagr_pct": metrics.get("cagr", 0.0),
                "sharpe": metrics.get("sharpe", 0.0),
                "regime": _classify_regime(raw_f),
                "top_drivers": _explain_prediction(final_model, raw_f, scaled_f, limit=3),
            }
        )

    rankings.sort(key=lambda r: -r["nn_score"])
    for idx, item in enumerate(rankings, start=1):
        item["rank"] = idx

    return {
        "available": True,
        "architecture": "8 → 12 (tanh) → 6 (tanh) → 1 (Adam, L2=3e-3)",
        "features": FEATURE_NAMES,
        "target": "Forward 13-week risk-adjusted return (Return / Volatility)",
        "validation": {
            "train_samples": len(train_rows),
            "test_samples": len(test_rows),
            "train_end_date": train_cutoff_date,
            "test_start_date": test_start_date,
            "test_end_date": test_rows[-1]["date"] if test_rows else "",
            "purge_gap_weeks": FORWARD_WEEKS,
            "oos_directional_accuracy_pct": oos_dir_acc,
            "oos_mae_sharpe_units": oos_mae,
            "oos_top_pick_avg_13w_pct": top_avg_13w,
            "oos_equal_weight_avg_13w_pct": eq_avg_13w,
        },
        "rankings": rankings,
        "methodology_note": (
            "Trained purely on causal momentum, volatility, drawdown, and RSI features using a chronological 70/30 walk-forward split "
            "with a 13-week purge gap. Quantitative factor scores are educational research signals—diversified index allocations (e.g., VTI/VXUS/BND) "
            "remain the reliable core for 20–40 year retirement wealth."
        ),
    }


def predict_asset_outlook(
    symbol: str,
    horizon_weeks: int = 13,
    amount: float = 10000.0,
) -> dict[str, Any]:
    """Run custom-horizon walk-forward MLP forecast, conformal bands, and analog history."""
    safe_sym = sanitize_symbol(symbol)
    h_weeks = int(horizon_weeks) if int(horizon_weeks) in SUPPORTED_HORIZONS else 13
    amt = max(100.0, min(10_000_000.0, float(amount or 10000.0)))

    target_asset = fetch_symbol_history(safe_sym)
    target_pts = target_asset.get("points", [])
    if len(target_pts) < max(90, 52 + h_weeks + 20):
        raise ValueError(f"Insufficient 10-year trading history for {safe_sym} to train a predictive model.")

    last_date = str(target_pts[-1].get("date", ""))
    cache_key = (safe_sym, h_weeks, last_date)
    base: dict[str, Any] | None = None
    with _PREDICT_LOCK:
        base = _PREDICT_BASE_CACHE.get(cache_key)

    if base is None:
        # Combine target asset with tracked core ETFs so the MLP learns broad market factor structure
        market = get_market_data(force_refresh=False)
        panel_assets: dict[str, dict[str, Any]] = {safe_sym: target_asset}
        for s in CORE_ETF_SYMBOLS:
            if s in market.get("assets", {}) and len(market["assets"][s].get("points", [])) >= 120:
                panel_assets[s] = market["assets"][s]

        samples: list[dict[str, Any]] = []
        target_history_rows: list[dict[str, Any]] = []

        for sym, asset_obj in panel_assets.items():
            pts = asset_obj.get("points", [])
            prices = [p["adj"] for p in pts]
            dates = [p["date"] for p in pts]
            for idx in range(52, len(prices) - h_weeks):
                feat = extract_feature_vector(prices, idx)
                if feat is None or prices[idx + h_weeks] <= 0 or not math.isfinite(prices[idx + h_weeks]):
                    continue
                fwd_ret = (prices[idx + h_weeks] / prices[idx]) - 1.0
                vol_anchor = max(feat[4], 0.08)
                row = {
                    "date": dates[idx],
                    "target_date": dates[idx + h_weeks],
                    "symbol": sym,
                    "x": feat,
                    "y": fwd_ret / vol_anchor,
                    "fwd_ret": fwd_ret,
                    "vol_anchor": vol_anchor,
                }
                samples.append(row)
                if sym == safe_sym:
                    target_history_rows.append(row)

        target_prices = [p["adj"] for p in target_pts]
        target_dates = [p["date"] for p in target_pts]
        cur_feat = extract_feature_vector(target_prices, len(target_prices) - 1)
        if cur_feat is None:
            raise ValueError(f"Unable to compute current technical features for {safe_sym}.")

        samples.sort(key=lambda r: r["date"])
        unique_dates = sorted({r["date"] for r in samples})
        split_idx = int(len(unique_dates) * 0.70)
        test_start_date = unique_dates[split_idx]
        train_rows = [r for r in samples if r["target_date"] < test_start_date]
        test_rows = [r for r in samples if r["date"] >= test_start_date]
        if len(train_rows) < 40 or len(test_rows) < 12:
            raise ValueError("Not enough purged walk-forward samples for calibration.")

        tr_means, tr_stds = _fit_scaler([r["x"] for r in train_rows])
        val_model = PurePythonMLP(in_dim=8, h1=12, h2=6, seed=42)
        val_model.fit(
            _apply_scaler([r["x"] for r in train_rows], tr_means, tr_stds),
            [r["y"] for r in train_rows],
            epochs=50,
            lr=0.025,
            l2_reg=3e-3,
        )

        # Calibrate out-of-sample residual distribution specifically for the requested symbol when enough rows exist
        sym_test_rows = [r for r in test_rows if r["symbol"] == safe_sym]
        cal_rows = sym_test_rows if len(sym_test_rows) >= 12 else test_rows
        cal_scaled = _apply_scaler([r["x"] for r in cal_rows], tr_means, tr_stds)
        residuals: list[float] = []
        dir_hits = 0
        for r, sx in zip(cal_rows, cal_scaled):
            pred_ret = val_model.predict(sx) * r["vol_anchor"]
            act_ret = r["fwd_ret"]
            residuals.append(act_ret - pred_ret)
            if (pred_ret >= 0 and act_ret >= 0) or (pred_ret < 0 and act_ret < 0):
                dir_hits += 1

        residuals.sort()
        q10_err = _quantile(residuals, 0.10)
        q90_err = _quantile(residuals, 0.90)
        oos_hit_pct = round((dir_hits / max(1, len(cal_rows))) * 100.0, 1)

        # Refit final model on all available samples up to today
        all_means, all_stds = _fit_scaler([r["x"] for r in samples])
        final_model = PurePythonMLP(in_dim=8, h1=12, h2=6, seed=42)
        final_model.fit(
            _apply_scaler([r["x"] for r in samples], all_means, all_stds),
            [r["y"] for r in samples],
            epochs=55,
            lr=0.025,
            l2_reg=3e-3,
        )

        scaled_cur = _apply_scaler([cur_feat], all_means, all_stds)[0]
        raw_pred = final_model.predict(scaled_cur)
        cur_vol_anchor = max(cur_feat[4], 0.08)
        base_ret = raw_pred * cur_vol_anchor
        p10_ret = max(-0.85, base_ret + q10_err)
        p50_ret = base_ret
        p90_ret = max(p50_ret + 0.01, base_ret + q90_err)

        exponent = max(-50.0, min(50.0, -2.2 * raw_pred))
        nn_score = round(100.0 / (1.0 + math.exp(exponent)), 1)

        # Nearest-neighbor historical feature analogs (spaced >= 6 months apart)
        cur_norm = math.sqrt(sum(v * v for v in scaled_cur)) or 1.0
        scored_analogs: list[tuple[float, dict[str, Any]]] = []
        if target_history_rows:
            hist_scaled = _apply_scaler([r["x"] for r in target_history_rows], all_means, all_stds)
            for row, hx in zip(target_history_rows, hist_scaled):
                if row["target_date"] > target_dates[-1]:
                    continue
                h_norm = math.sqrt(sum(v * v for v in hx)) or 1.0
                cos_sim = sum(a * b for a, b in zip(scaled_cur, hx)) / (cur_norm * h_norm)
                scored_analogs.append((cos_sim, row))

        scored_analogs.sort(key=lambda pair: -pair[0])
        chosen_analogs_base: list[dict[str, Any]] = []
        chosen_months: list[int] = []
        for sim, row in scored_analogs:
            yr, mo, _ = map(int, row["date"].split("-"))
            ym = yr * 12 + mo
            if any(abs(ym - prev_ym) < 6 for prev_ym in chosen_months):
                continue
            chosen_months.append(ym)
            chosen_analogs_base.append(
                {
                    "date": row["date"],
                    "similarity_pct": round(max(0.0, min(99.9, (sim + 1.0) * 50.0)), 1),
                    "fwd_ret": row["fwd_ret"],
                }
            )
            if len(chosen_analogs_base) >= 3:
                break

        horizon_rets = sorted(r["fwd_ret"] for r in target_history_rows) if target_history_rows else [p50_ret]
        base = {
            "p10_ret": p10_ret,
            "p50_ret": p50_ret,
            "p90_ret": p90_ret,
            "nn_score": nn_score,
            "regime": _classify_regime(cur_feat),
            "validation": {
                "oos_directional_accuracy_pct": oos_hit_pct,
                "train_samples": len(train_rows),
                "test_samples": len(cal_rows),
                "purge_gap_weeks": h_weeks,
            },
            "top_drivers": _explain_prediction(final_model, cur_feat, scaled_cur, limit=4),
            "analogs_base": chosen_analogs_base,
            "stress_rets": (horizon_rets[0], _quantile(horizon_rets, 0.50), _quantile(horizon_rets, 0.90)),
        }
        with _PREDICT_LOCK:
            if len(_PREDICT_BASE_CACHE) > 64:
                _PREDICT_BASE_CACHE.clear()
            _PREDICT_BASE_CACHE[cache_key] = base

    p10_ret = base["p10_ret"]
    p50_ret = base["p50_ret"]
    p90_ret = base["p90_ret"]
    steps = [0, max(1, h_weeks // 4), max(2, h_weeks // 2), max(3, (3 * h_weeks) // 4), h_weeks]
    fan = []
    for wk in sorted(set(steps)):
        frac = wk / h_weeks
        sqrt_frac = math.sqrt(frac)
        v50 = amt * (1.0 + p50_ret * frac)
        spread_lo = (p50_ret - p10_ret) * sqrt_frac
        spread_hi = (p90_ret - p50_ret) * sqrt_frac
        fan.append(
            {
                "week": wk,
                "label": "Now" if wk == 0 else f"Wk {wk}",
                "p10_val": round(amt * (1.0 + p50_ret * frac - spread_lo), 0),
                "p50_val": round(v50, 0),
                "p90_val": round(amt * (1.0 + p50_ret * frac + spread_hi), 0),
            }
        )

    chosen_analogs = [
        {
            "date": a["date"],
            "similarity_pct": a["similarity_pct"],
            "subsequent_ret_pct": round(a["fwd_ret"] * 100.0, 2),
            "projected_val": round(amt * (1.0 + a["fwd_ret"]), 0),
        }
        for a in base["analogs_base"]
    ]
    worst_ret, med_ret, bull_ret = base["stress_rets"]
    stress_scenarios = [
        {
            "label": "Worst Historical Crash",
            "ret_pct": round(worst_ret * 100.0, 1),
            "value": round(amt * (1.0 + worst_ret), 0),
            "tone": "danger",
        },
        {
            "label": "Historical Median",
            "ret_pct": round(med_ret * 100.0, 1),
            "value": round(amt * (1.0 + med_ret), 0),
            "tone": "info",
        },
        {
            "label": "Strong Bull Window",
            "ret_pct": round(bull_ret * 100.0, 1),
            "value": round(amt * (1.0 + bull_ret), 0),
            "tone": "good",
        },
    ]

    return {
        "symbol": safe_sym,
        "name": target_asset.get("name", safe_sym),
        "role": target_asset.get("role", "Market Asset"),
        "latest_price": target_asset.get("latest_price", 0.0),
        "horizon_weeks": h_weeks,
        "horizon_label": SUPPORTED_HORIZONS[h_weeks],
        "amount": round(amt, 2),
        "nn_score": base["nn_score"],
        "regime": base["regime"],
        "prediction": {
            "bear_ret_pct": round(p10_ret * 100.0, 2),
            "base_ret_pct": round(p50_ret * 100.0, 2),
            "bull_ret_pct": round(p90_ret * 100.0, 2),
            "bear_val": round(amt * (1.0 + p10_ret), 0),
            "base_val": round(amt * (1.0 + p50_ret), 0),
            "bull_val": round(amt * (1.0 + p90_ret), 0),
        },
        "validation": base["validation"],
        "top_drivers": base["top_drivers"],
        "analogs": chosen_analogs,
        "stress_scenarios": stress_scenarios,
        "fan": fan,
    }
