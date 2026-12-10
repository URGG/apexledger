# ApexLedger — Adaptive Cash Flow, Debt, Credit & Retirement Planner

A beginner-friendly, dark-mode personal finance terminal and mobile-first Progressive Web App (PWA) for organizing paystub income, accelerating debt payoff, building credit, and modeling long-term index portfolio growth.

## Features
- **Mobile-First PWA:** Installable on iOS/Android/Desktop (`manifest.webmanifest` + service worker) with camera and PDF upload support.
- **Paystub PDF & Photo Scanner:** Extracts `Employer`, `Net Pay`, `Gross Pay`, and `Pay Frequency` locally on macOS via Apple `Vision` + `PDFKit` (or optional `GEMINI_API_KEY` on cloud/Linux) without retaining temporary files.
- **Supabase Auth & Postgres RLS:** Saves user profiles, multi-earner paystubs, living expenses, debts, and optional private paystub vault archives per account under strict Row-Level Security (`supabase/migrations/20261210000001_initial_apexledger_schema.sql`).
- **Adaptive Debt Fast-Track & Credit Builder:** Supports Avalanche vs. Snowball payoff schedules, credit card utilization targets (`<30%` and `<10%`), starter emergency reserve checks, and score-tier guidance.
- **Two-Phase 40-Year Monte Carlo Simulator:** Models investing during debt payoff and rolling freed-up debt payments into diversified index portfolios (`100/0`, `90/10`, `80/20`) in today's inflation-adjusted dollars.

## Quick Start
1. Configure `.env` (copy from `.env.example` and add your Supabase project URL & publishable key):
   ```bash
   cp .env.example .env
   ```
2. Apply the SQL schema in `supabase/migrations/20261210000001_initial_apexledger_schema.sql` to your Supabase project.
3. Start the server (Python 3.10+, zero required third-party Python dependencies):
   ```bash
   python3 app.py
   ```
   To open from a phone on the same Wi-Fi network:
   ```bash
   python3 app.py --host 0.0.0.0 --port 8765
   ```
4. Open `http://127.0.0.1:8765` in your browser.

## CLI Portfolio Simulator Only
```bash
python3 retirement_simulator.py --initial 2000 --monthly 400 --years 40
```

*Disclaimer: Educational model only, not licensed financial advice.*
