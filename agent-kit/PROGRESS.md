# Progress

Status: TODO, IN-PROGRESS, DONE, BLOCKED, NEEDS-ME

| Task | Name | Status |
|---|---|---|
| T01 | Test safety net | DONE |
| T02 | Stop deleting history | DONE |
| T03 | Remove fake data | DONE |
| T04 | Correct dates | DONE |
| T05 | One data layer | DONE |
| T06 | Edit and delete | DONE |
| T07 | Recurring payments | DONE |
| T08 | Monthly totals and health score | DONE |
| T09 | New phone layout | DONE |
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

### T05 — One data layer (DONE)
Plan:
1. Build `js/store.js` implementing SPEC.md schema (`entries`, `accounts`, `goals`, `recurring`, `budgets`, `people`, `meta`) backed by IndexedDB (`kosh_db`) with an in-memory synchronous mirror so all existing screens read/write via `KoshStore` and `js/data.js` delegates to it.
2. Migrate legacy `finance_tracker_data` & `finance_tracker_recurring` into IndexedDB once while keeping immutable backup copies (`finance_tracker_data_migration_backup`, `finance_tracker_recurring_migration_backup`) and filtering untouched sample entries.
3. Add money rules helpers on `KoshStore` (paise integers, `expense`-only spending, calculated account balances, local `YYYY-MM-DD` dates, `formatINR`).
4. Route `js/recurring.js` through `js/store.js` (remove direct `localStorage` access) and remove all 7 duplicate global function definitions across `js/*.js`.
5. Add unit tests for schema migration, backup preservation, paise math, balance/spending rules, and a test asserting zero duplicate top-level functions and zero direct money `localStorage` writes outside `js/store.js`.
Files changed: `js/store.js`, `js/data.js`, `js/recurring.js`, `js/analytics.js`, `js/router.js`, `js/sidebar.js`, `index.html`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (13/13 unit tests pass; 0 duplicate top-level functions; 0 direct money localStorage calls outside `js/store.js`; 1/1 Playwright e2e smoke test pass).
Next: T06 (Edit and delete).

### T06 — Edit and delete (DONE)
Plan:
1. Ensure `KoshStore.updateEntry`, `deleteEntry`, `restoreEntry` cleanly support expense and income entries and update monthly totals.
2. Add `undoLastDelete` helper in `js/store.js` and wire Edit/Delete buttons + undo toast on transaction rows in `js/dashboard.js`.
3. Add unit tests for add, edit, delete, and undo on both expense and income verifying totals recalculate accurately.
Files changed: `js/store.js`, `js/dashboard.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (14/14 unit tests pass; 1/1 Playwright e2e smoke test pass).
Next: T07 (Recurring payments).

### T07 — Recurring payments (DONE)
Plan:
1. Upgrade `calculateNextDueDate(frequency, fromDate, anchorDay)` in `js/data.js` to clamp month ends cleanly (e.g. Jan 31 → Feb 28/29 → Mar 31).
2. Upgrade `processDueRecurring(asOfDate)` to catch up EVERY missed date in a loop with deterministic entry IDs (`rec_${rec.id}_${dueDate}`) so reopening never creates duplicates.
3. Preserve `anchorDay` on `addRecurringTransaction` and test create, pause, edit, delete, 3 missed months, Jan 31 month-end, and idempotent re-run.
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (15/15 unit tests pass; 1/1 Playwright e2e smoke test pass). Fixed stale `amountPaise` override bug on `updateRecurringTransaction`.
Next: T08 (Monthly totals and health score).

### T08 — Monthly totals and health score (DONE)
Plan:
1. Wire `js/dashboard.js` and `js/alerts.js` monthly totals & health score strictly to `KoshStore.calculateMonthlySummary(monthKey)` and `KoshStore.calculateHealthScore(monthKey)`.
2. Verify last month's entries never affect this month's totals or score.
3. Add unit tests proving calendar-month isolation and exact `healthScore()` formula matching `design/kosh.html`.
Files changed: `js/analytics.js`, `js/app.js`, `js/dashboard.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (16/16 unit tests pass; 1/1 Playwright e2e smoke test pass).
Next: T09 (New phone layout — Kosh).

### T09 — New phone layout (DONE)
Plan:
1. Screenshot `agent-kit/design/kosh.html` at 390x844 and 1280x800 in light and dark mode to `agent-kit/shots/mock-*.png` for exact visual reference.
2. Create `css/kosh.css` copying the exact CSS variables, spacing, radii, shadows, fonts, light/dark themes, print styles, bottom bar (phone), and side menu (900px+) from `agent-kit/design/kosh.html`.
3. Create `js/kosh-icons.js` with the exact Lucide-style stroke SVG icons from `agent-kit/design/kosh.html` (zero emoji icons).
4. Create `js/kosh-charts.js` and `js/kosh-ui.js` implementing the complete Kosh shell & screens wired to `KoshStore` (zero sample data, no "Sample data" badge, real Cloud sync status, theme persisted in `localStorage` following OS preference until chosen, login/register styled with Kosh variables, History day totals including saved & invested).
5. Replace `index.html` CSS/script shell cleanly with Kosh and self-hosted `assets/vendor/chart.umd.min.js`.
6. Also added `manifest.webmanifest`, `assets/icons/kosh-icon.svg`, `kosh-192.png`, `kosh-512.png`, and `sw.js` (fixing first-visit `controllerchange` reload bug so no 404s occur).
Files changed: `css/kosh.css`, `js/kosh-icons.js`, `js/kosh-charts.js`, `js/kosh-ui.js`, `js/store.js`, `js/api.js`, `index.html`, `manifest.webmanifest`, `sw.js`, `assets/vendor/chart.umd.min.js`, `assets/icons/*`, `tests/e2e/smoke.spec.js`, `agent-kit/shots/*`, `package.json`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (16/16 unit tests pass; 2/2 Playwright tests pass covering all 14 Kosh screens at 390x844 Asia/Kolkata with 0 console/page errors, 0 horizontal overflow, theme persistence across reload, and screenshots saved in `agent-kit/shots/`).
Next: T10–T13 (verify Quick Entry, Accounts/Transfers, Savings/Goals, Lent/Borrowed with dedicated tests).

## Found along the way
- Chart.js is loaded from CDN; blocking CDN causes `ReferenceError: Chart is not defined` (handled in T22 by self-hosting Chart.js).
- Uncommitted backend in-memory fallback (`backend/config/db.js`, `backend/config/memoryStore.js`, controllers) existed before upgrade branch started; kept untouched for local no-DB dev.
