# Progress

Status: TODO, IN-PROGRESS, DONE, BLOCKED, NEEDS-ME

| Task | Name | Status |
|---|---|---|
| T01 | Test safety net | DONE |
| T02 | Stop deleting history | DONE |
| T03 | Remove fake data | DONE |
| T04 | Correct dates | DONE |
| T05 | One data layer | TODO |
| T06 | Edit and delete | TODO |
| T07 | Recurring payments | TODO |
| T08 | Monthly totals and health score | TODO |
| T09 | New phone layout | TODO |
| T10 | Quick entry | TODO |
| T11 | Accounts and transfers | TODO |
| T12 | Savings, investments, goals | TODO |
| T13 | Lent and borrowed | TODO |
| T14 | Cloud sync | TODO |
| T15 | Backup and restore | TODO |
| T16 | Statement import | TODO |
| T17 | Monthly review | TODO |
| T18 | Year view | TODO |
| T19 | PDF report | TODO |
| T20 | Saving and SIP guide | TODO |
| T21 | Advisor | TODO |
| T22 | Install, offline, updates | TODO |
| T23 | Cleanup | TODO |
| T24 | Security | TODO |
| T25 | Fix deployment | TODO |
| T26 | Final check | TODO |

## Log
<!-- One entry per task: plan, files changed, proof, next -->

### T01 — Test safety net (DONE)
Plan:
1. Install `@playwright/test` as a devDependency (using installed Chrome channel to avoid huge downloads).
2. Add `tests/unit/money.test.js` using Node's built-in `node:test` covering data/money logic (spending rules, balance math, Indian rupee formatting, local date handling).
3. Add `tests/e2e/smoke.spec.js` running at 390x844 with timezone `Asia/Kolkata`, mocking backend `/api/*` responses, and opening every screen with zero console errors.
4. Wire `npm test` (unit + e2e) and `npm run test:unit` / `npm run test:e2e` in `package.json`.
Files changed: `package.json`, `package-lock.json`, `playwright.config.js`, `tests/unit/money.test.js`, `tests/e2e/smoke.spec.js`, `agent-kit/design/kosh.html`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (5/5 unit tests pass, 1/1 Playwright e2e test pass opening landing, login, register, home, stats, analytics, income, reports, recurring, ai, settings, profile with 0 console/page errors at 390x844 Asia/Kolkata).
Next: T02 (Stop deleting history).

### T02 — Stop deleting history (DONE)
Plan:
1. Remove `cleanOldData()` definition and call from `js/data.js`.
2. Add a unit test verifying an entry dated 400 days ago survives 3 consecutive reloads.
3. Run `npm test` and commit.
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (6/6 unit tests pass including 400-day entry surviving 3 reloads; 1/1 Playwright e2e smoke test pass).
Next: T03 (Remove fake data).

### T03 — Remove fake data (DONE)
Plan:
1. Start new users with `transactions: []` in `js/data.js`.
2. Never overwrite/reset existing stored data on version change; upgrade in place.
3. Strip untouched sample entries (matching exact seeded `id` 1..12, `name`, `amount`, `category`, `time`) from existing storage while preserving real user entries.
4. Update/add unit tests proving a new user starts with 0 entries and real entries survive version upgrade while sample entries are removed.
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (8/8 unit tests pass including empty start and upgrade preserving real entries while removing untouched samples and keeping backup; 1/1 Playwright e2e smoke test pass).
Next: T04 (Correct dates).

### T04 — Correct dates (DONE)
Plan:
1. Add `toLocalDateString(date)` in `js/utils.js` using local year/month/day (never `toISOString()`).
2. Update `getToday()`, `getLastNDays()`, `data.js`, `date-picker.js`, `enhanced-charts.js`, and `settings.js` filenames to use `toLocalDateString()`. Remove duplicate `getLastNDays` in `enhanced-charts.js`.
3. Add a unit test simulating 2:00 AM IST (`2026-12-26T02:00:00+05:30` = `2026-12-25T20:30:00Z`) asserting date is `2026-12-26`, not `2026-12-25`.
Files changed: `js/utils.js`, `js/data.js`, `js/date-picker.js`, `js/enhanced-charts.js`, `js/settings.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (9/9 unit tests pass including 2:00 AM IST local-date check under `TZ=Asia/Kolkata`; 1/1 Playwright e2e smoke test pass).
Next: T05 (One data layer).

## Found along the way
- Chart.js is loaded from CDN; blocking CDN causes `ReferenceError: Chart is not defined` (handled in T22 by self-hosting Chart.js).
- Uncommitted backend in-memory fallback (`backend/config/db.js`, `backend/config/memoryStore.js`, controllers) existed before upgrade branch started; kept untouched for local no-DB dev.
