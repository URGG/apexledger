"""Live & cached historical market data service using Yahoo Finance chart API."""

from __future__ import annotations

import concurrent.futures
import json
import math
import os
import re
import tempfile
import threading
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote as url_quote
from zoneinfo import ZoneInfo

PROJECT_ROOT = Path(__file__).resolve().parent
CACHE_DIR = PROJECT_ROOT / "cache"
CACHE_FILE = CACHE_DIR / "market_cache.json"
TMP_CACHE_FILE = Path("/tmp/apexledger_market_cache.json")
CACHE_TTL_SECONDS = 900  # 15 minutes
QUOTES_CACHE_TTL_SECONDS = 20  # 20 seconds for live intraday polling
FAIL_COOLDOWN_SECONDS = 90  # avoid hammering Yahoo Finance when offline or rate-limited
ET_ZONE = ZoneInfo("America/New_York")
_SYMBOL_RE = re.compile(r"^[A-Z0-9.-]{1,10}$")

_CACHE_LOCK = threading.Lock()
_MEM_CACHE: dict[str, Any] | None = None
_LAST_FAIL_EPOCH = 0.0
_QUOTES_LOCK = threading.Lock()
_QUOTES_CACHE: dict[str, Any] | None = None
_CUSTOM_HISTORY_LOCK = threading.Lock()
_CUSTOM_HISTORY_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}

TRACKED_ASSETS: dict[str, dict[str, str]] = {
    "VTI": {"name": "Vanguard Total Stock Market ETF", "role": "US Stocks", "expense": "0.03%"},
    "VXUS": {"name": "Vanguard Total Intl Stock ETF", "role": "Intl Stocks", "expense": "0.07%"},
    "BND": {"name": "Vanguard Total Bond Market ETF", "role": "US Bonds", "expense": "0.03%"},
    "SPY": {"name": "SPDR S&P 500 ETF Trust", "role": "US Large Cap", "expense": "0.09%"},
    "QQQ": {"name": "Invesco QQQ Trust (Nasdaq-100)", "role": "US Growth/Tech", "expense": "0.20%"},
    "VLXVX": {"name": "Vanguard Target Retirement 2065", "role": "Target Date (Vanguard)", "expense": "0.08%"},
    "FFIJX": {"name": "Fidelity Freedom Index 2065", "role": "Target Date (Fidelity)", "expense": "0.12%"},
    "SWYOX": {"name": "Schwab Target 2065 Index", "role": "Target Date (Schwab)", "expense": "0.08%"},
}

CORE_ETF_SYMBOLS = ["VTI", "VXUS", "BND", "SPY", "QQQ"]


def sanitize_symbol(raw: str | None) -> str:
    """Validate ticker symbols strictly to safe Yahoo Finance identifiers."""
    cleaned = (raw or "").strip().upper()
    if not cleaned or not _SYMBOL_RE.fullmatch(cleaned):
        raise ValueError("Invalid ticker symbol. Use 1–10 characters like VTI, QQQ, or AAPL.")
    return cleaned


def _fetch_yahoo_chart(symbol: str, range_str: str = "10y", interval: str = "1wk") -> dict[str, Any]:
    """Fetch adjusted-close historical time series from Yahoo Finance."""
    safe_sym = sanitize_symbol(symbol)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{url_quote(safe_sym, safe='.-')}?range={range_str}&interval={interval}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ApexLedger)"})
    with urllib.request.urlopen(req, timeout=7) as resp:
        raw = json.loads(resp.read().decode("utf-8"))

    result = raw["chart"]["result"][0]
    meta = result["meta"]
    timestamps = result.get("timestamp") or []
    indicators = result.get("indicators") or {}
    quote_list = indicators.get("quote") or [{}]
    quote = quote_list[0] if isinstance(quote_list[0], dict) else {}
    raw_closes = quote.get("close") or []
    adj_containers = indicators.get("adjclose") or []
    adj_list = (
        adj_containers[0].get("adjclose", raw_closes)
        if adj_containers and isinstance(adj_containers[0], dict)
        else raw_closes
    )

    # Deduplicate intra-week duplicate bars (Yahoo appends live Friday bars alongside Monday bars)
    weekly_by_iso: dict[tuple[int, int], dict[str, Any]] = {}
    for ts, close_v, adj_v in zip(timestamps, raw_closes, adj_list):
        val = adj_v if adj_v is not None else close_v
        if val is None or not math.isfinite(float(val)) or float(val) <= 0:
            continue
        close_num = float(close_v) if (close_v is not None and math.isfinite(float(close_v))) else float(val)
        dt = datetime.fromtimestamp(ts, tz=timezone.utc)
        iso = dt.isocalendar()
        week_key = (iso.year, iso.week)
        weekly_by_iso[week_key] = {
            "t": int(ts),
            "date": dt.strftime("%Y-%m-%d"),
            "price": round(close_num, 4),
            "adj": round(float(val), 4),
        }

    points = sorted(weekly_by_iso.values(), key=lambda p: p["t"])

    latest_price = float(meta.get("regularMarketPrice") or (points[-1]["price"] if points else 0.0))
    raw_prev = meta.get("chartPreviousClose") if meta.get("chartPreviousClose") is not None else meta.get("previousClose")
    prev_close = float(raw_prev) if raw_prev is not None and float(raw_prev) > 0 else latest_price
    day_change = round(latest_price - prev_close, 2)
    day_change_pct = round(((latest_price - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0
    market_state = str(meta.get("marketState") or "CLOSED").upper()
    display_name = TRACKED_ASSETS.get(safe_sym, {}).get("name") or str(meta.get("shortName") or meta.get("longName") or safe_sym)

    return {
        "symbol": safe_sym,
        "name": display_name,
        "role": TRACKED_ASSETS.get(safe_sym, {}).get("role", str(meta.get("instrumentType") or "Market Asset")),
        "expense": TRACKED_ASSETS.get(safe_sym, {}).get("expense", "—"),
        "latest_price": round(latest_price, 2),
        "prev_close": round(prev_close, 2),
        "day_change": day_change,
        "day_change_pct": day_change_pct,
        "market_state": market_state,
        "points": points,
    }


def compute_series_metrics(points: list[dict[str, Any]], risk_free_rate: float = 0.04) -> dict[str, Any]:
    """Compute exact CAGR, annualized volatility, Sharpe ratio, max drawdown, and period returns."""
    if len(points) < 4:
        return {
            "cagr": 0.0,
            "ann_vol": 0.0,
            "sharpe": 0.0,
            "max_drawdown": 0.0,
            "ret_1m": None,
            "ret_3m": None,
            "ret_6m": None,
            "ret_1y": None,
            "ret_5y": None,
            "ret_all": 0.0,
        }

    prices = [p["adj"] for p in points]
    n = len(prices)
    years = max((points[-1]["t"] - points[0]["t"]) / (365.25 * 86400.0), (n - 1) / 52.0)

    cagr = (prices[-1] / prices[0]) ** (1.0 / years) - 1.0 if years > 0 else 0.0

    # Weekly simple returns
    weekly_rets = [(prices[i] / prices[i - 1]) - 1.0 for i in range(1, n)]
    mean_w = sum(weekly_rets) / len(weekly_rets)
    var_w = sum((r - mean_w) ** 2 for r in weekly_rets) / max(1, len(weekly_rets) - 1)
    ann_vol = math.sqrt(var_w) * math.sqrt(52.0)

    sharpe = (cagr - risk_free_rate) / ann_vol if ann_vol > 1e-8 else 0.0

    peak = prices[0]
    max_dd = 0.0
    for px in prices:
        if px > peak:
            peak = px
        dd = (px - peak) / peak
        if dd < max_dd:
            max_dd = dd

    def lookback_ret(weeks_back: int) -> float | None:
        if n <= weeks_back:
            return None
        base = prices[-1 - weeks_back]
        return round(((prices[-1] / base) - 1.0) * 100.0, 2) if base > 0 else None

    return {
        "cagr": round(cagr * 100.0, 2),
        "ann_vol": round(ann_vol * 100.0, 2),
        "sharpe": round(sharpe, 2),
        "max_drawdown": round(max_dd * 100.0, 2),
        "ret_1m": lookback_ret(4),
        "ret_3m": lookback_ret(13),
        "ret_6m": lookback_ret(26),
        "ret_1y": lookback_ret(52),
        "ret_5y": lookback_ret(260),
        "ret_all": round(((prices[-1] / prices[0]) - 1.0) * 100.0, 2),
    }


def compute_portfolio_backtests(assets: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    """Backtest All-Stock (70/30), Classic 90/10, and Balanced 80/20 on aligned real ETF history."""
    required = ["VTI", "VXUS", "BND"]
    if not all(sym in assets and len(assets[sym].get("points", [])) >= 52 for sym in required):
        return []

    date_maps = {
        sym: {pt["date"]: pt["adj"] for pt in assets[sym]["points"]}
        for sym in required
    }
    common_dates = sorted(set(date_maps["VTI"]) & set(date_maps["VXUS"]) & set(date_maps["BND"]))
    if len(common_dates) < 52:
        return []

    mixes = [
        ("All-Stock Growth", {"VTI": 0.70, "VXUS": 0.30, "BND": 0.00}),
        ("Classic 20s (90/10)", {"VTI": 0.63, "VXUS": 0.27, "BND": 0.10}),
        ("Balanced Growth (80/20)", {"VTI": 0.56, "VXUS": 0.24, "BND": 0.20}),
    ]

    out: list[dict[str, Any]] = []
    for name, weights in mixes:
        # Monthly/weekly rebalanced portfolio index starting at $10,000
        value = 10000.0
        sim_points: list[dict[str, Any]] = [{"t": 0, "date": common_dates[0], "adj": value}]
        for i in range(1, len(common_dates)):
            d_prev = common_dates[i - 1]
            d_curr = common_dates[i]
            port_ret = sum(
                weights[s] * ((date_maps[s][d_curr] / date_maps[s][d_prev]) - 1.0)
                for s in required
            )
            value *= 1.0 + port_ret
            ts = int(datetime.strptime(d_curr, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp())
            sim_points.append({"t": ts, "date": d_curr, "adj": round(value, 2)})

        # Match real start timestamp
        sim_points[0]["t"] = int(
            datetime.strptime(common_dates[0], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp()
        )
        metrics = compute_series_metrics(sim_points)
        step = max(1, len(sim_points) // 60)
        sampled = sim_points[::step]
        if sampled[-1]["date"] != sim_points[-1]["date"]:
            sampled.append(sim_points[-1])
        out.append(
            {
                "name": name,
                "weights": weights,
                "years_tested": round((sim_points[-1]["t"] - sim_points[0]["t"]) / (365.25 * 86400.0), 1),
                "growth_of_10k": round(value, 0),
                "curve": [{"date": p["date"], "value": round(p["adj"], 0)} for p in sampled],
                **metrics,
            }
        )
    return out


def _read_cache() -> dict[str, Any] | None:
    best: dict[str, Any] | None = _MEM_CACHE
    best_epoch = float(best.get("fetched_epoch", 0)) if best else -1.0
    for candidate in (TMP_CACHE_FILE, CACHE_FILE):
        if not candidate.exists():
            continue
        try:
            data = json.loads(candidate.read_text(encoding="utf-8"))
            epoch = float(data.get("fetched_epoch", 0))
            if best is None or epoch > best_epoch:
                best = data
                best_epoch = epoch
        except Exception:
            continue
    return best


def _atomic_write_text(target: Path, text: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(target.parent), prefix=f".{target.name}.", suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp_path, target)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def _write_cache(payload: dict[str, Any]) -> None:
    global _MEM_CACHE
    _MEM_CACHE = payload
    serialized = json.dumps(payload, allow_nan=False)
    for dest in (CACHE_FILE, TMP_CACHE_FILE):
        try:
            _atomic_write_text(dest, serialized)
            return
        except OSError:
            continue


def get_cached_market_data() -> dict[str, Any]:
    """Return memory/disk market cache immediately without performing outbound network I/O."""
    with _CACHE_LOCK:
        cached = _read_cache()
        if cached and cached.get("assets"):
            return cached
    return {"status": "cold", "assets": {}, "fetched_epoch": 0}


def get_market_data(force_refresh: bool = False) -> dict[str, Any]:
    """Return live Yahoo Finance data (cached up to 15 min), falling back cleanly to last snapshot."""
    global _LAST_FAIL_EPOCH
    now_ts = datetime.now(timezone.utc).timestamp()

    with _CACHE_LOCK:
        cached = _read_cache()
        if not force_refresh and cached:
            age = now_ts - float(cached.get("fetched_epoch", 0))
            if age <= CACHE_TTL_SECONDS and cached.get("assets"):
                return {**cached, "status": "cached_fresh"}

        if not force_refresh and (now_ts - _LAST_FAIL_EPOCH) < FAIL_COOLDOWN_SECONDS:
            if cached and cached.get("assets"):
                return {**cached, "status": "offline_snapshot", "errors": ["Cooling down after upstream error"]}
            return {
                "source": "Unavailable (Cooling Down)",
                "fetched_at": None,
                "fetched_epoch": 0,
                "status": "offline_unavailable",
                "assets": {},
                "portfolio_backtests": [],
                "errors": ["Upstream market fetch temporarily cooling down."],
            }

    def _fetch_one(sym: str) -> tuple[str, dict[str, Any] | None, str | None]:
        try:
            item = _fetch_yahoo_chart(sym, range_str="10y", interval="1wk")
            item["metrics"] = compute_series_metrics(item["points"])
            return sym, item, None
        except Exception as exc:
            return sym, None, f"{sym}: {exc}"

    fetched: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for sym, item, err in pool.map(_fetch_one, TRACKED_ASSETS):
            if item is not None:
                fetched[sym] = item
            elif err:
                errors.append(err)
    assets: dict[str, Any] = {sym: fetched[sym] for sym in TRACKED_ASSETS if sym in fetched}

    with _CACHE_LOCK:
        if len(assets) >= 3:
            _LAST_FAIL_EPOCH = 0.0
            payload = {
                "source": "Yahoo Finance (Adjusted Close Weekly)",
                "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                "fetched_epoch": now_ts,
                "status": "live" if not errors else "partial_live",
                "assets": assets,
                "portfolio_backtests": compute_portfolio_backtests(assets),
                "errors": errors,
            }
            _write_cache(payload)
            return payload

        _LAST_FAIL_EPOCH = now_ts
        if cached and cached.get("assets"):
            return {
                **cached,
                "status": "offline_snapshot",
                "errors": errors,
            }

    return {
        "source": "Unavailable (Offline)",
        "fetched_at": None,
        "fetched_epoch": 0,
        "status": "offline_unavailable",
        "assets": {},
        "portfolio_backtests": [],
        "errors": errors,
    }


def fetch_symbol_history(symbol: str, force_refresh: bool = False) -> dict[str, Any]:
    """Return 10Y weekly history + computed metrics for any valid stock/ETF ticker."""
    safe_sym = sanitize_symbol(symbol)
    if not force_refresh and safe_sym in TRACKED_ASSETS:
        cached = get_cached_market_data()
        existing = cached.get("assets", {}).get(safe_sym)
        if existing and len(existing.get("points", [])) >= 120:
            return existing

    now_ts = datetime.now(timezone.utc).timestamp()
    if not force_refresh:
        with _CUSTOM_HISTORY_LOCK:
            hit = _CUSTOM_HISTORY_CACHE.get(safe_sym)
            if hit and (now_ts - hit[0]) <= CACHE_TTL_SECONDS:
                return hit[1]

    item = _fetch_yahoo_chart(safe_sym, range_str="10y", interval="1wk")
    item["metrics"] = compute_series_metrics(item["points"])
    with _CUSTOM_HISTORY_LOCK:
        _CUSTOM_HISTORY_CACHE[safe_sym] = (now_ts, item)
    return item


def _fetch_intraday_quote(symbol: str) -> dict[str, Any]:
    """Fetch 5-minute intraday quote series & day change for one symbol."""
    safe_sym = sanitize_symbol(symbol)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{url_quote(safe_sym, safe='.-')}?range=1d&interval=5m"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ApexLedger)"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        raw = json.loads(resp.read().decode("utf-8"))

    result = raw["chart"]["result"][0]
    meta = result["meta"]
    timestamps = result.get("timestamp") or []
    quote_list = (result.get("indicators") or {}).get("quote") or [{}]
    closes = quote_list[0].get("close") or [] if isinstance(quote_list[0], dict) else []

    intraday_points: list[dict[str, Any]] = []
    for ts, close_v in zip(timestamps, closes):
        if close_v is None or not math.isfinite(float(close_v)) or float(close_v) <= 0:
            continue
        dt_et = datetime.fromtimestamp(ts, tz=ET_ZONE)
        px = round(float(close_v), 4)
        intraday_points.append(
            {
                "t": int(ts),
                "date": dt_et.strftime("%I:%M %p ET").lstrip("0"),
                "price": px,
                "adj": px,
            }
        )

    latest_price = float(
        meta.get("regularMarketPrice") or (intraday_points[-1]["price"] if intraday_points else 0.0)
    )
    raw_prev = (
        meta.get("chartPreviousClose")
        if meta.get("chartPreviousClose") is not None
        else meta.get("previousClose")
    )
    prev_close = float(raw_prev) if raw_prev is not None and float(raw_prev) > 0 else latest_price
    day_change = round(latest_price - prev_close, 2)
    day_change_pct = (
        round(((latest_price - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0
    )

    return {
        "symbol": safe_sym,
        "latest_price": round(latest_price, 2),
        "prev_close": round(prev_close, 2),
        "day_change": day_change,
        "day_change_pct": day_change_pct,
        "market_state": str(meta.get("marketState") or "CLOSED").upper(),
        "intraday_points": intraday_points,
    }


def get_live_quotes(symbols: list[str] | None = None, force_refresh: bool = False) -> dict[str, Any]:
    """Return fast intraday quotes (cached up to 20s) for live UI auto-polling."""
    global _QUOTES_CACHE
    requested = [sanitize_symbol(s) for s in (symbols or list(TRACKED_ASSETS.keys()))]
    now_ts = datetime.now(timezone.utc).timestamp()
    default_set = symbols is None

    if default_set and not force_refresh:
        with _QUOTES_LOCK:
            if _QUOTES_CACHE and (now_ts - float(_QUOTES_CACHE.get("fetched_epoch", 0))) <= QUOTES_CACHE_TTL_SECONDS:
                return {**_QUOTES_CACHE, "status": "cached_fresh"}

    def _job(sym: str) -> tuple[str, dict[str, Any] | None, str | None]:
        try:
            return sym, _fetch_intraday_quote(sym), None
        except Exception as exc:
            return sym, None, f"{sym}: {exc}"

    quotes: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for sym, q, err in pool.map(_job, requested):
            if q is not None:
                quotes[sym] = q
            elif err:
                errors.append(err)

    states = {q.get("market_state", "CLOSED") for sym, q in quotes.items() if sym in CORE_ETF_SYMBOLS or sym not in TRACKED_ASSETS}
    if "REGULAR" in states:
        overall_state = "REGULAR"
    elif "PRE" in states:
        overall_state = "PRE"
    elif "POST" in states:
        overall_state = "POST"
    else:
        overall_state = "CLOSED"

    payload = {
        "source": "Yahoo Finance Intraday (5m)",
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "fetched_epoch": now_ts,
        "market_state": overall_state,
        "status": "live" if quotes and not errors else ("partial_live" if quotes else "offline_unavailable"),
        "quotes": quotes,
        "errors": errors,
    }
    if default_set and quotes:
        with _QUOTES_LOCK:
            _QUOTES_CACHE = payload
    return payload
