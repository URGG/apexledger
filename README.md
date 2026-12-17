# ApexLedger — Adaptive Cash Flow, Debt, Credit & Retirement Planner

A beginner-friendly personal finance terminal and mobile-first Progressive Web App (PWA) with a **React + TypeScript + Vite** frontend (`frontend/`) and a **Python** API backend (`app.py`, `api/index.py`) for organizing paystub income, accelerating debt payoff, building credit, and modeling long-term index portfolio growth.

## Features
- **Mobile-First PWA:** Installable on iOS/Android/Desktop (`manifest.webmanifest` + service worker) with camera and PDF upload support.
- **Paystub PDF & Photo Scanner:** Extracts `Employer`, `Net Pay`, `Gross Pay`, and `Pay Frequency` locally on macOS via Apple `Vision` + `PDFKit` (or optional `GEMINI_API_KEY` on cloud/Linux) without retaining temporary files.
- **Supabase Auth & Postgres RLS:** Saves user profiles, multi-earner paystubs, living expenses, debts, and optional private paystub vault archives per account under strict Row-Level Security (`supabase/migrations/20261210000001_initial_apexledger_schema.sql`).
- **Adaptive Debt Fast-Track & Credit Builder:** Supports Avalanche vs. Snowball payoff schedules, credit card utilization targets (`<30%` and `<10%`), starter emergency reserve checks, and score-tier guidance.
- **Rocket Money & Robinhood Views:** Interactive Cash-Flow Breakdown Donut, Dual-Curve Debt Burn-Down Trajectory, Live ETF Watchlist & Timeframe Charts (`1M`–`10Y`), and 10th–90th Percentile Wealth Fan Chart.
- **2026 Payday Execution Launchpad & Rebalancer:** Routes monthly investing across 401(k) Match, Roth IRA (`$7,500/yr` 2026 cap), and Brokerage, outputs exact dollar & fractional-share buy orders using live prices, and computes zero-sell cash-flow rebalance buys.
- **Live Market Data & Walk-Forward Neural Network (`market_data.py`, `quant_nn.py`):** Pulls 10-year weekly adjusted-close history from Yahoo Finance for `VTI`, `VXUS`, `BND`, `SPY`, `QQQ`, `VLXVX`, `FFIJX`, `SWYOX` and runs a pure-Python MLP with a 70/30 chronological walk-forward split and 13-week purge gap.
- **Verified Math Suite:** Run `python3 tests/verify_math.py` to check amortization, rebalancer, Monte Carlo consistency, and MLP backpropagation gradients.

## Quick Start
1. Configure `.env` (copy from `.env.example` and add your Supabase project URL & publishable key):
   ```bash
   cp .env.example .env
   ```
2. Apply the SQL schema in `supabase/migrations/20261210000001_initial_apexledger_schema.sql` to your Supabase project.
3. Build or develop the React frontend (`frontend/`):
   ```bash
   cd frontend && npm install && npm run build
   ```
   *(Or run `npm run dev` inside `frontend/` with the Python backend running on port `8765` for Vite hot-reload.)*
4. Start the server (Python 3.10+, serves `static/` and `/api/*`):
   ```bash
   python3 app.py
   ```
   To open from a phone on the same Wi-Fi network:
   ```bash
   python3 app.py --host 0.0.0.0 --port 8765
   ```
5. Open `http://127.0.0.1:8765` in your browser.

## Deploy with Render (Python API) + Vercel (React Frontend & API)
1. **Render (`render.yaml`):**
   - In Render Dashboard, choose **New → Blueprint** and connect `URGG/apexledger`.
   - Set environment variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and optionally `GEMINI_API_KEY` (for cloud image OCR on Linux).
2. **Vercel (`vercel.json`):**
   - Import `URGG/apexledger` in Vercel (`buildCommand` builds `frontend/` into `static/`, and `api/index.py` handles `/api/*`).

## CLI Portfolio Simulator Only
```bash
python3 retirement_simulator.py --initial 2000 --monthly 400 --years 40
```

*Disclaimer: Educational model only, not licensed financial advice.*
