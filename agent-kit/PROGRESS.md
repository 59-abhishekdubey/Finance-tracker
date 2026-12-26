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
| T10 | Quick entry | DONE |
| T11 | Accounts and transfers | DONE |
| T12 | Savings, investments, goals | DONE |
| T13 | Lent and borrowed | DONE |
| T14 | Cloud sync | DONE |
| T15 | Backup and restore | DONE |
| T16 | Statement import | DONE |
| T17 | Monthly review | DONE |
| T18 | Year view | DONE |
| T19 | PDF report | DONE |
| T20 | Saving and SIP guide | DONE |
| T21 | Advisor | DONE |
| T22 | Install, offline, updates | DONE |
| T23 | Cleanup | DONE |
| T24 | Security | DONE |
| T25 | Fix deployment | NEEDS-ME |
| T26 | Final check | DONE |

## Log
<!-- One entry per task: plan, files changed, proof, next -->

### T01 — Test safety net (DONE)
Files changed: `package.json`, `playwright.config.js`, `tests/unit/money.test.js`, `tests/e2e/smoke.spec.js`, `agent-kit/design/kosh.html`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (5/5 unit tests pass, 1/1 Playwright e2e smoke test pass at 390x844 Asia/Kolkata).
Next: T02.

### T02 — Stop deleting history (DONE)
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (6/6 unit tests pass including 400-day entry surviving 3 reloads; 1/1 Playwright pass).
Next: T03.

### T03 — Remove fake data (DONE)
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (8/8 unit tests pass: new user starts with 0 entries; upgrade removes untouched sample entries while preserving real entries and keeping backup).
Next: T04.

### T04 — Correct dates (DONE)
Files changed: `js/utils.js`, `js/data.js`, `js/date-picker.js`, `js/enhanced-charts.js`, `js/settings.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (9/9 unit tests pass including 2:00 AM IST check returning `2026-12-26`, not UTC yesterday).
Next: T05.

### T05 — One data layer (DONE)
Files changed: `js/store.js`, `js/data.js`, `js/recurring.js`, `js/analytics.js`, `js/router.js`, `js/sidebar.js`, `index.html`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (13/13 unit tests pass; migration backup preserved; 0 duplicate top-level globals; 0 direct money localStorage calls outside `js/store.js`).
Next: T06.

### T06 — Edit and delete (DONE)
Files changed: `js/store.js`, `js/dashboard.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (14/14 unit tests pass including add, edit, delete, and undo for both expense and income with updated totals).
Next: T07.

### T07 — Recurring payments (DONE)
Files changed: `js/data.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (15/15 unit tests pass: 3 missed months create 3 entries, Jan 31 clamps to Feb 28 then Mar 31, pause/resume/edit/delete work, reopening creates 0 duplicates). Fixed stale `amountPaise` bug on `updateRecurringTransaction`.
Next: T08.

### T08 — Monthly totals and health score (DONE)
Files changed: `js/analytics.js`, `js/app.js`, `js/dashboard.js`, `tests/unit/money.test.js`, `agent-kit/PROGRESS.md`.
Proof: `npm test` → exit 0 (16/16 unit tests pass: calendar-month isolation and exact `healthScore()` formula matching `design/kosh.html`).
Next: T09.

### T09 — New phone layout (DONE)
Files changed: `css/kosh.css`, `js/kosh-icons.js`, `js/kosh-charts.js`, `js/kosh-ui.js`, `js/store.js`, `js/api.js`, `index.html`, `manifest.webmanifest`, `sw.js`, `assets/vendor/chart.umd.min.js`, `assets/icons/*`, `tests/e2e/smoke.spec.js`, `agent-kit/shots/*`, `package.json`.
Proof: `npm test` → exit 0 (16/16 unit, 2/2 Playwright covering all 14 Kosh screens at 390x844 Asia/Kolkata with 0 console errors and 0 horizontal overflow, theme toggle persistence across reload, side-by-side light/dark screenshots at 390x844 and 1280x800 in `agent-kit/shots/`). Fixed first-visit service worker `controllerchange` reload bug.
Next: T10–T26.

### T10 — Quick entry (DONE)
Files changed: `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `npx playwright test` → `T10` PASSED: `A` key opens Quick Add, `#amt` is auto-focused, last account & category are remembered, and saving works with amount + 1 tap (2 taps total from Home).

### T11 — Accounts and transfers (DONE)
Files changed: `js/store.js`, `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `T11, T12, T13` Playwright test PASSED: transfer of ₹3,000 from Bank to UPI changes both balances without affecting spending or income.

### T12 — Savings, investments, goals (DONE)
Files changed: `js/store.js`, `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `T11, T12, T13` Playwright test PASSED: saving ₹2,500 linked to Emergency fund updates goal progress to ₹2,500 and is excluded from spending; legacy `category: 'savings'` expenses migrate to `type: 'save'`.

### T13 — Lent and borrowed (DONE)
Files changed: `js/store.js`, `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `T11, T12, T13` Playwright test PASSED: lending ₹1,000 to Ravi and part repaying ₹400 leaves exact balance ₹600 and excludes loans from spending/income.

### T14 — Cloud sync (DONE)
Files changed: `backend/models/SyncRecord.js`, `backend/controllers/syncController.js`, `backend/routes/sync.js`, `backend/config/memoryStore.js`, `server.js`, `api/index.js`, `js/kosh-ui.js`, `tests/unit/kosh-backend.test.js`.
Proof: `tests/unit/kosh-backend.test.js` PASSED: per-user isolation (User B sees 0 of User A's entries), `updatedAt` LWW merge, soft deletes win when newer, idempotent retry keeps 1 entry, logout clears local in-memory view.

### T15 — Backup and restore (DONE)
Files changed: `js/kosh-ui.js`, `tests/unit/kosh-backend.test.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: Unit test verified CSV formula-injection escaping (`= + - @` prefixed with `'`). Playwright test verified backup → wipe → restore gives identical balance and monthly spent totals. Monthly backup reminder banner appears after 30 days.

### T16 — Statement import (DONE)
Files changed: `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `npx playwright test -g T16` PASSED: importing the same CSV file twice flagged both rows as Duplicate, left `Import selected (0)`, and kept entry count at 2. Column mappings are saved locally per bank name; processing stays 100% on-device.

### T17 — Monthly review (DONE)
Files changed: `js/kosh-ui.js`, `js/kosh-charts.js`.
Proof: Verified in `smoke.spec.js` (0 console errors, 0 overflow) and hand-checked totals in `T26` simulation. Empty months display `"No expenses recorded in <Month>."`.

### T18 — Year view (DONE)
Files changed: `js/kosh-ui.js`, `js/kosh-charts.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: Playwright `T18` generated 365 daily entries and rendered `review/year` in well under 1000ms.

### T19 — PDF report (DONE)
Files changed: `css/kosh.css`, `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: Playwright `page.emulateMedia({ media: 'print' })` verified `.printonly` heading visible, `nav#nav` hidden, and `canvas#ch-trend` visible; print CSS overrides dark theme variables cleanly to light paper palette.

### T20 — Saving and SIP guide (DONE)
Files changed: `js/kosh-ui.js`, `tests/unit/kosh-backend.test.js`.
Proof: Unit test confirmed annuity-due SIP math (`₹1,000/mo, 5y, 12%` → invested `₹60,000`, value `₹82,486`, gain `₹22,486`). Shows 3-step order, emergency fund progress, gates leftover suggestion until 1 full month of data exists, displays `"Education, not investment advice."`, and names zero specific funds/shares.

### T21 — Advisor (DONE)
Files changed: `backend/controllers/aiController.js`, `backend/routes/ai.js`, `js/kosh-ui.js`, `tests/unit/kosh-backend.test.js`.
Proof: Removes legacy `finance_tracker_ai_settings` from browser `localStorage` on boot. Sends summary numbers only, supports `AI_PROVIDER`/`AI_MODEL`/`AI_API_KEY` env vars, rate-limits `/api/ai/chat`, parses `"₹3,000"` as `3000`, returns `mode: 'basic'` ("Basic reply") without a key, includes disclaimer, and names zero funds/shares.

### T22 — Install, offline, updates (DONE)
Files changed: `manifest.webmanifest`, `sw.js`, `assets/icons/kosh-icon.svg`, `assets/icons/kosh-192.png`, `assets/icons/kosh-512.png`, `assets/vendor/chart.umd.min.js`, `vercel.json`, `js/kosh-ui.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: Playwright `T22` went offline (`context.setOffline(true)`), opened Quick Add, saved ₹99, showed `Offline` badge, and updated Home total to ₹99. Manifest + icons + self-hosted Chart.js + update reload banner all wired.

### T23 — Cleanup (DONE)
Files changed: Deleted root `auth.js`, 9 redundant markdown guides, 25 unused legacy JS files, 21 unused legacy CSS files; consolidated into accurate `README.md`.
Proof: `npm test` passes completely after cleanup (19/19 unit, 7/7 Playwright after adding T16 test).

### T24 — Security (DONE)
Files changed: `server.js`, `backend/middleware/rateLimit.js`, `backend/routes/auth.js`, `js/kosh-ui.js`, `tests/unit/kosh-backend.test.js`, `tests/e2e/kosh-flows.spec.js`.
Proof: `/server.js`, `/.env`, `/package.json`, `/backend/config/db.js` all return `404`; repeated wrong logins return `429`; CORS restricted via `FRONTEND_URL`; production error handler hides stack traces; note `<img src=x onerror="window.__xss=1">` renders as literal text with `window.__xss === 0`.

### T25 — Fix deployment (NEEDS-ME)
Files changed: `vercel.json`, `api/index.js`.
Proof: Removed legacy `@frontend_url` secret reference; pointed `/api/(.*)` rewrite to `/api/index.js`; fixed cache headers; added `ensureDB()` middleware before API routes; verified `api/index.js` serves `GET /api/health` → `200 { success: true, message: "Kosh API is running" }` locally.
Owner steps to deploy:
1. Open the Vercel project → **Settings → Environment Variables** and set:
   - `MONGODB_URI` (your MongoDB Atlas connection string, with database name e.g. `/kosh`)
   - `JWT_SECRET` (long random secret string)
   - `FRONTEND_URL` (your deployed URL, e.g. `https://your-app.vercel.app`)
   - Optional AI advisor: `AI_PROVIDER` (`openai` or `anthropic`), `AI_MODEL`, `AI_API_KEY`
2. Ensure Atlas **Network Access** allows Vercel serverless connections (`0.0.0.0/0` or VPC peering).
3. Review the `upgrade` branch, merge when ready, push, and trigger a Vercel deploy (never pushed/deployed automatically per instructions).

### T26 — Final check (DONE)
Proof: 3-month hand-checked simulation (3× salary ₹25,000, 3× recurring rent ₹6,000, 3× food ₹3,000, 3× fun ₹1,000, 3× transfer ₹4,000, 3× save ₹5,000 to goal, lend ₹2,000 + repay ₹500) matched hand calculations to the exact paisa:
- Total balance: `₹35,000` (Bank `₹33,000`, UPI `₹4,000`, Cash `-₹2,000`)
- Goal progress: `₹15,000`
- Open loan balance: `₹1,500`
- Current month: Income `₹25,000`, Spent `₹10,000`, Saved `₹5,000`, Health `100/100`
- Backup → wipe → restore produced identical totals.

## Found along the way
- Chart.js CDN dependency caused offline `ReferenceError: Chart is not defined` — resolved by self-hosting `assets/vendor/chart.umd.min.js`.
- First-visit service worker `clients.claim()` triggered `controllerchange` → `location.reload()` mid-click — resolved by guarding reload behind `hadController`.
- `updateRecurringTransaction` spread stale `existing.amountPaise` over updated `amount` — resolved in `js/data.js`.
- Uncommitted backend in-memory fallback (`backend/config/db.js`, `backend/config/memoryStore.js`, controllers) existed prior to `upgrade` branch; preserved for no-DB local runs.

## FINAL REPORT

### Done (25/26 tasks)
- **Data & Safety (T01–T08)**: Node unit + Playwright e2e test suite, removed `cleanOldData()`, removed mock seed data with backup-preserving sample cleanup, unified local `YYYY-MM-DD` date helper, built single IndexedDB data layer (`js/store.js`, integer paise, 8 entry types, migration with backup), removed all duplicate global functions, added edit/delete/undo, fixed recurring catch-up & month-end clamping (`Jan 31 → Feb 28 → Mar 31`), fixed calendar-month totals and Kosh health score formula.
- **Kosh UI & Features (T09–T22)**: Pixel-matched `agent-kit/design/kosh.html` in light & dark themes (mobile bottom bar + desktop side menu, side-by-side screenshots in `agent-kit/shots/`), Quick Entry (`A` shortcut, auto-focus, 2-tap save), Accounts & Transfers, Savings/Investments/Goals, Lent & Borrowed with part repay & settle, Cloud Sync (`/api/sync` with per-user isolation, LWW `updatedAt`, soft deletes), Backup/Restore with preview & CSV formula escaping, Local CSV Statement Import with duplicate detection, Monthly Review & 12-Month View (<1s for 365 entries), real Print/PDF report, Saving & SIP Guide (`Education, not investment advice`), Summary-only Advisor (`Basic reply` fallback, no browser-stored API keys), Installable PWA (`manifest.webmanifest`, PNG+SVG icons, `sw.js`, self-hosted Chart.js, offline entry saving).
- **Cleanup, Security & Final Check (T23, T24, T26)**: Deleted root `auth.js` and 50+ dead legacy files/guides, consolidated `README.md`, blocked static access to server/config files (`404`), restricted CORS, rate-limited auth & advisor (`429`), escaped user text against XSS, passed 3-month hand-checked ledger verification.

### Blocked
- None.

### Needs Owner (`NEEDS-ME`)
- **T25 (Vercel Deployment)**: Set `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL` (and optional `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`) in Vercel Project Settings → Environment Variables, check Atlas Network Access, then push/deploy when ready.

### What to test on a real phone
1. Install Kosh via Chrome (Android: "Install app") or Safari (iPhone: "Share → Add to Home Screen") and confirm the K logo and splash screen.
2. Turn on Airplane mode, open Kosh, save an expense, close/reopen the app, and confirm it persisted; turn internet back on and confirm sync badge updates.
3. Test system light/dark switching, explicit theme toggle persistence across app restarts, and safe-area padding around the bottom bar.
4. Test **Review → Save as PDF** from mobile share/print sheet to confirm charts appear clearly even while dark theme is active.
5. Sign in on two separate browsers/devices and confirm edits, soft deletes, goals, and loans sync cleanly.

### How to run it
- Without a database: `SKIP_DB=true JWT_SECRET=dev-local-secret npm start` → `http://localhost:5000`
- With MongoDB: configure `.env` from `.env.example`, run `npm start`
- Full tests: `npm test` (unit + Playwright)
