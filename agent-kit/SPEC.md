# Fixed decisions

## Stack
- Keep vanilla JS, Express and MongoDB. No framework rewrite.
- One data module (`js/store.js`) is the only code that reads or writes data. Screens call it.
- Local first: IndexedDB on the phone, synced to MongoDB. The app must work with no internet.
- Chart.js and all other assets are served from the app so it works offline.

## Data
- Entry: `id` (made on the client), `type`, `amountPaise` (integer), `accountId`, `toAccountId`, `category`, `note`, `date` (local `YYYY-MM-DD`), `personId`, `createdAt`, `updatedAt`, `deletedAt`.
- `type`: income, expense, transfer, save, invest, lend, borrow, repay.
- Other records: account, goal, recurring, budget, person.

## Money rules (test each one)
- Spending = `expense` only. Transfers, savings, investments and loans are not spending.
- Account balance = opening balance plus money in minus money out. Always calculated, never typed over.
- "This month" means the calendar month in local time.
- Never build a date with `toISOString()`. It gives yesterday before 5:30 AM in India.
- Show ₹ with Indian digit grouping.

## Design: Kosh
`design/kosh.html` is the only design reference. The app is named Kosh.
- Open it in a browser and screenshot each screen before building that screen.
- Copy its CSS variables (light and dark), spacing, radii, shadows, fonts, SVG icons, markup and text into the app. No emoji icons. Do not restyle or "improve" it.
- Phone: floating bottom bar. 900px and wider: side menu with Quick Add and total balance.
- Screens: Home, History, Add, Review (Monthly, 12 Months), More (accounts, goals, lent and borrowed, recurring, SIP guide, advisor, import, settings).
- Keep login and register, styled with the same variables.
- It is a mock: sample data, nothing saved. Do not copy its sample data or data code.
- Do not show the "Sample data" badge. "Cloud sync" shows the real state.
- Where the mock and the money rules below disagree, the money rules win.
- Budget health score: same formula as `healthScore()` in the mock.

## Advice
- Order: clear costly debt, then emergency fund (3 to 6 months), then SIP from leftover money.
- Never name a specific share or fund to buy. Show "Education, not investment advice".
- SIP returns are an assumption the user can change, never a promise.

## Text
Short, plain words. All user text is escaped before it goes into HTML.
