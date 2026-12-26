# Kosh — Personal Finance Ledger

Kosh is a local-first personal finance ledger built with vanilla JS, self-hosted Chart.js, Express, and MongoDB. Data lives in IndexedDB (`kosh_db`) on your device first and syncs to MongoDB when signed in and online.

## Quick start

```bash
npm install
cp .env.example .env
# Set MONGODB_URI (optional for local testing) and JWT_SECRET in .env
npm start
```

Open `http://localhost:5000`.

### Run locally without a database

```bash
SKIP_DB=true JWT_SECRET=dev-local-secret npm start
```

When `SKIP_DB=true` (or MongoDB is unreachable), the backend runs in in-memory mode for quick local testing.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Production | MongoDB connection string |
| `JWT_SECRET` | Yes | Signing secret for auth tokens |
| `FRONTEND_URL` | Production | Allowed CORS origin(s), comma-separated |
| `AI_PROVIDER` | Optional | `openai` or `anthropic` |
| `AI_MODEL` | Optional | Model override for the advisor |
| `AI_API_KEY` | Optional | Server-side AI key (never stored in the browser) |
| `PORT` | Optional | Server port (default `5000`) |

Without an AI key, `/api/ai/chat` returns a labelled **Basic reply** using summary numbers only.

## Tests

```bash
npm run test:unit   # Node unit tests (money rules, dates, migration, CSV, SIP, advisor, security)
npm run test:e2e    # Playwright tests at 390x844 and 1280x800 (Asia/Kolkata)
npm test            # Run both
```

## Architecture

- `index.html`, `manifest.webmanifest`, `sw.js`: Installable PWA shell with offline support and update banner.
- `css/kosh.css`: Light and dark design tokens, mobile floating bottom bar, desktop side menu (`>= 900px`), and print report styles.
- `assets/vendor/chart.umd.min.js`: Self-hosted Chart.js 4.4.1.
- `js/store.js`: Single IndexedDB data layer (`entries`, `accounts`, `goals`, `recurring`, `budgets`, `people`, `meta`). Amounts are integer paise; dates are local `YYYY-MM-DD`.
- `js/kosh-ui.js`, `js/kosh-charts.js`, `js/kosh-icons.js`: Home, Quick Add, History, Review (Monthly & 12 Months), and More (Accounts, Goals, Lent & Borrowed, Recurring, Saving & SIP Guide, Advisor, Statement Import, Settings & Backup).
- `backend/`: Express auth, budget, transactions, `/api/sync` (last-write-wins with soft deletes, per user), and summary-only `/api/ai/chat`.
- `api/index.js` + `vercel.json`: Serverless Vercel entry point.
