# Tasks

Each task is a complete prompt. "Now" describes the code as reviewed on 24 Dec 2026.

---
## T01 Test safety net
Now: `npm test` only prints an error.
Do: Add unit tests for data and money logic, and Playwright tests at 390x844 with timezone Asia/Kolkata. Fake the server in browser tests.
Done when: `npm test` runs and passes; one test opens every screen with no console errors.

## T02 Stop deleting history (needs T01)
Now: `cleanOldData()` in `js/data.js` removes everything older than 7 days on every load.
Do: Remove it and its call.
Done when: an entry dated 400 days ago survives 3 reloads.

## T03 Remove fake data (needs T02)
Now: `mockTransactions` seeds 12 sample entries, and a version change can overwrite stored data.
Do: Start empty. Remove untouched sample entries from existing storage, keeping real ones. Never reset storage on a version change.
Done when: a new user has 0 entries; an existing real entry survives the upgrade.

## T04 Correct dates (needs T01)
Now: dates come from `toISOString()` in several files.
Do: One local-date helper used everywhere.
Done when: an entry added at 2:00 AM IST carries that day's date.

## T05 One data layer (needs T03, T04)
Now: screens use localStorage directly; duplicate function names across files override each other.
Do: Build `js/store.js` on IndexedDB as in SPEC.md. Migrate old data with a backup copy. Move every screen to it. Remove duplicate functions.
Done when: migration is tested; no other file reads or writes money data; no duplicate global function names.

## T06 Edit and delete (needs T05)
Now: the edit and delete popups exist but no main screen opens them.
Do: Edit and Delete on every entry, with undo after delete.
Done when: add, edit, delete and undo work for expense and income, and totals update.

## T07 Recurring payments (needs T05)
Now: `js/recurring.js` overrides the save function, so nothing is stored. Missed months are added only once.
Do: One implementation. Create, pause, edit, delete. Add every missed date once, handling month ends (31 Jan).
Done when: it survives reload; 3 missed months create 3 entries; reopening creates no duplicates.

## T08 Monthly totals and health score (needs T05)
Now: "Monthly Spend" sums all entries. Health score shows 100 when heavily overspent because the function gets the wrong arguments.
Do: Calendar-month totals with a month switcher. Score from that month's totals against budget.
Done when: last month's entries do not affect this month; overspending lowers the score.

## T09 New phone layout (needs T06, T08)
Now: desktop layout with a side menu.
Do: Move the mock's CSS, icons and layout into the app: phone bottom bar, desktop side menu, theme button (saved, follows the phone until chosen), Home with balance card and account split, Spent, Earned, Saved and Health cards, budget bars, recent activity, History with search, type filters and totals (day totals must include saved and invested; the mock shows +₹0), More menu, pop-ups and messages. Remove the old CSS and fake loading delays. Screens for features not built yet show "Coming soon".
Done when: screenshots match the mock side by side in light and dark; the chosen theme survives reload and charts stay readable in both; every screen fits 390px and 1280px with no sideways scroll; screenshots saved in `agent-kit/shots/`.

## T10 Quick entry (needs T09)
Do: Build Quick add as in the mock: type tabs, large amount, +₹ chips, category and account chips, note, date. Amount is focused, last account and category preselected. The A key opens it on desktop.
Done when: an expense can be saved with an amount and two taps.

## T11 Accounts and transfers (needs T09)
Do: Cash, bank and UPI accounts with opening balances. Transfer between them. Existing entries go to a default account.
Done when: a transfer changes both balances but not spending or income.

## T12 Savings, investments and goals (needs T11)
Do: Save and Invest entry types. Goals with target, progress and history. Convert old "savings" category expenses to Save.
Done when: saving does not count as spending; goal progress matches its entries.

## T13 Money lent and borrowed (needs T11)
Do: Per person: lend, borrow, part repay, settle.
Done when: balances are right after part repayments; loans are not counted as spending or income.

## T14 Cloud sync (needs T12, T13)
Now: only login reaches the server. Entries never do, and the server rejects some categories the app uses.
Do: Update models and routes for SPEC.md data. Sync by `updatedAt`, with soft deletes and safe retries. Validate input. Keep each user's data separate, and clear local data from view on logout.
Done when: two browser profiles show the same data; offline entries upload once when online; user B cannot see user A.

## T15 Backup and restore (needs T12, T13)
Do: Full JSON backup, CSV export, restore with preview. Escape CSV values that start with = + - @. Monthly backup reminder.
Done when: backup, wipe, restore gives identical totals.

## T16 Bank statement import (needs T11)
Do: Style as the mock. CSV upload, column mapping saved per bank, review screen, duplicate detection. Process on the phone only.
Done when: importing the same file twice adds nothing the second time.

## T17 Monthly review (needs T12)
Do: Build Review, Monthly, as in the mock: month switcher, four figures, 6-month cashflow chart, daily spending (7, 14, 30 days), category donut and bars, key insights, weekday chart, budget status. This replaces the old Statistics and Analytics pages.
Done when: figures match a hand-checked test set; empty months show a clear message.

## T18 Year view (needs T17)
Do: Build Review, 12 Months, as in the mock.
Done when: tested with a full year of generated entries and opens in under 1 second.

## T19 Real PDF report (needs T17)
Now: the button says "downloaded" but creates nothing.
Do: Export report as in the mock: tick boxes for Summary, Statistics and Analytics, Save as PDF through `window.print()` and print styles, and Export CSV for the period shown. Charts must appear in the PDF.
Done when: a generated PDF contains the ticked sections with their charts, leaves out unticked ones, and is readable when the app is in dark theme.

## T20 Saving and SIP guide (needs T12)
Do: The three-step order from SPEC.md, emergency fund progress, SIP calculator, suggested amount from real leftover money. No suggestion until there is a full month of data.
Done when: calculator results are unit tested; no fund or share is named.

## T21 Advisor (needs T14)
Now: the AI key box in Settings does nothing and stores the key in the browser.
Do: Remove it and delete stored keys. Keep the key on the server; provider and model come from environment variables. Send only summary numbers. Without a key, show answers labelled "Basic reply". Follow SPEC.md advice rules. Add a rate limit.
Done when: works with and without a key; "₹3,000" is read as 3000.

## T22 Install, offline, updates (needs T09)
Now: not installable; `vercel.json` caches JS and CSS for a year.
Do: Installable on Android, iPhone and desktop browsers. Manifest named Kosh, icons from the K logo, service worker, "New version, reload" prompt, sensible cache headers, self-hosted Chart.js.
Done when: the app opens and saves an entry offline; an update reaches an installed copy without losing data.

## T23 Cleanup (needs T09, T22)
Do: Remove dead files and CSS, `auth.js` in the root (stores plain passwords), dead footer links and newsletter, "Free Plan" labels. Merge the many guide files into an accurate README.
Done when: tests pass; README steps work from a fresh clone.

## T24 Security (needs T14)
Do: Limit login attempts, restrict CORS, never serve server code or config as static files, escape all user text, hide error details in production.
Done when: a note containing HTML shows as text; `/server.js` is not downloadable; repeated wrong logins are blocked.

## T25 Fix deployment (needs T14, T22, T24)
Now: the last deployment failed and the log has not been reviewed. Two suspects: `vercel.json` `env` uses a legacy secret reference `@frontend_url`; the rewrite `/api/(.*)` to `/api/$1` does not reach the single function `api/index.js`.
Do: Ask for the build log if available. Check current Vercel docs. Move env values to the dashboard, point API routes at the function, connect to the database before handling requests.
Done when: `vercel build` or `vercel dev` serves `/api/health` and login locally. Mark NEEDS-ME with the environment variables and deploy steps.

## T26 Final check (needs all others done or blocked)
Do: Use the app as a new user for a simulated 3 months: income, expenses, transfers, recurring, goals, loans, import, backup, restore. Compare every total by hand.
Done when: totals match and the FINAL REPORT is written, including what to test on a real phone.

For every screen task from T11 on: the screen must match the same screen in `design/kosh.html`.
