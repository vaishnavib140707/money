# Managing Money

A personal budgeting app for tracking monthly income, bills, everyday purchases and savings in Indian rupees. Built with HTML, CSS, JavaScript modules and Supabase Auth and Postgres. GitHub Pages serves the static site.

[Existing live site](https://vaishnavib140707.github.io/money/login.html) · [Supabase configuration and release checklist](RELEASE.md)

The live site reflects the last deployment. Changes on a review branch are not automatically live.

## How it works

1. Create an account with email and password. The existing Supabase project has **Confirm email disabled**. New registrations normally open the dashboard immediately using the session returned by Supabase. Returning users sign in with their password.
2. Set this month's income and add fixed bills. The available balance subtracts bills, expenses and savings from income. A negative balance stays visible.
3. Record purchases dated this month through today. The daily target divides the balance before today's purchases by the remaining days including today, rounded down to whole paise. Overspending reduces tomorrow's forecast. For example, ₹300 over three days gives ₹100 today. Spending ₹120 leaves ₹90 per day for the next two days.
4. **Close today & save** locks today's purchases and reserves any unused target as savings. Closing is manual and final. Unclosed money stays available. Remove incorrect entries before closing. Open days allow corrections by removing and re-entering purchases.
5. Goals record contributions independently across months. They do not transfer money or debit the budget. Calendar history shows spending from earlier months. Export JSON downloads all accessible monthly records and goals for the signed-in account. Keep exports private.

The local calendar determines the month. A new month starts with an empty plan. Balances and bills do not roll over. The app refreshes when the day changes, so finish edits before midnight. Use one editing tab at a time. The client checks for intervening changes before writing, but simultaneous writes are not atomic.

## Email delivery

The default Supabase email service has not reliably delivered confirmation messages. With confirmation disabled, signup does not verify ownership of the address. Double-check the address before registering. Password resets still require email and may not arrive. A successful request does not guarantee delivery. If confirmation is required again, the app supports confirmation links and offers resend when Supabase indicates verification is pending.

## Run locally

Use Python 3 from the repository root. No npm install or build is required.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/login.html in a modern browser. Use HTTP on loopback or HTTPS, not file URLs. The checked-in project URL and **publishable** key in `client.js` connect to the existing database. For development, use a separate Supabase project with the same schema and update both public values locally. Never commit an elevated key or password. Follow [RELEASE.md](RELEASE.md) before using real accounts. A network connection to Supabase and browser storage for sessions are required.

## Code map

- `login.html`, `auth.css`, `auth.js` handle sign-in and email links.
- `client.js` builds one SDK client per page. `dashboard-auth.js` verifies the user before loading financial data.
- `index.html`, `style.css`, `script.js` provide the dashboard, calendar and forms.
- `budget.js` handles calculations, format checks and date rules. `storage.js` reads and writes existing per-owner JSON documents. The server must enforce ownership with RLS.
- `vendor/supabase-2.121.0.js` is the unmodified [Supabase JS browser build](https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js) under the [MIT license](vendor/LICENSE). SHA-256 is `4ec3b7e87b1e41c3b11e62ff3a5a066bb8f35cc18a9f06ea97e03ed58952b782`. Review SDK updates and repeat browser tests before replacing it.

## Test

From the root, run `node --test tests/*.mjs` with Node 22.7+ or 24. For optional browser tests, install Python Playwright in a virtual environment and Chromium with `python -m playwright install chromium`, or use an installed chromium executable. Run `python tests/browser.py`. It starts an ephemeral local server at a /money/ path and simulates Supabase HTTPS responses using Playwright. It does not test live authorization, delivery of email, actual database writes or deployed Pages settings.
