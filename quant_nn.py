"""Pure-Python Multi-Layer Perceptron (MLP) for quantitative ETF factor scoring.

Trained strictly with walk-forward time-series validation and a 13-week purge gap
so zero future information leaks into validation metrics.
"""

from __future__ import annotations

import math
import random
from operator import mul
from typing import Any

from market_data import CORE_ETF_SYMBOLS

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
