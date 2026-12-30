# Managing Money release guide

## Supabase dashboard

1. Confirm that the project referenced in client.js is active. Under Settings → API Keys, verify the publishable key belongs to that project. Never put a service-role key or database password in this static site.
2. Under Authentication → Providers → Email, keep email/password enabled and **Confirm email off** for the current project. This allows immediate signup without verifying address ownership. Check email rate limits, SMTP delivery and Auth logs around the reported failed login. Ask for the time, browser and visible error only. Do not collect passwords, tokens or links.
3. Under Authentication → URL Configuration set Site URL to `https://vaishnavib140707.github.io/money/login.html` if this is the project's primary app. Add that exact URL to Redirect URLs. For a development project add `http://127.0.0.1:8000/login.html`. Avoid wildcard redirects. If the project serves other apps, preserve their settings and check impact before changing the default.
4. Under Authentication → Email Templates ensure Confirm signup and Reset password use Supabase's `{{ .ConfirmationURL }}` link. This app expects the browser SDK's implicit callback fragment. Test links in a fresh tab. Do not send users directly to index.html for recovery.
5. Default email delivery has been unreliable. Password reset still depends on email. Check delivery logs and test receipt before relying on recovery or reconsidering mandatory confirmation. No additional email service is configured by this change.

## Database review

Use the SQL Editor as project administrator. **Back up first.** No SQL runs from this branch. Inspect existing types, uniqueness, grants, and all policies before making changes.

```sql
select table_name,column_name,data_type,is_nullable
from information_schema.columns where table_schema='public'
and table_name in ('monthly_budgets','savings_goals');
select tablename,rowsecurity from pg_tables where schemaname='public'
and tablename in ('monthly_budgets','savings_goals');
select tablename,indexdef from pg_indexes where schemaname='public'
and tablename in ('monthly_budgets','savings_goals');
select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname='public'
and tablename in ('monthly_budgets','savings_goals');
select table_name,grantee,privilege_type from information_schema.table_privileges
where table_schema='public' and grantee in ('anon','authenticated','PUBLIC')
and table_name in ('monthly_budgets','savings_goals');
```

Expect UUID user_id referencing auth.users, month stored as YYYY-MM text, budget_data and goals_data as JSON or JSONB. Each owner has one row per month and one goals row. Keep existing rows and extra columns. If records or types differ, investigate before deploying. For a **new empty development project only**, create the matching tables first.

```sql
create table public.monthly_budgets (
  user_id uuid not null references auth.users(id),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  budget_data jsonb not null, primary key (user_id, month)
);
create table public.savings_goals (
  user_id uuid primary key references auth.users(id), goals_data jsonb not null
);
```

If existing tables lack equivalent unique indexes, check duplicates before adding the missing index. Stop if duplicates exist. Preserve all records for manual reconciliation.

```sql
select user_id, month, count(*) from public.monthly_budgets group by user_id, month having count(*) > 1;
select user_id, count(*) from public.savings_goals group by user_id having count(*) > 1;
-- Run only missing indexes after both checks return no rows.
-- create unique index monthly_owner_month on public.monthly_budgets(user_id,month);
-- create unique index goals_owner on public.savings_goals(user_id);
```

For dedicated app tables without equivalent protection, review this **one-time** transaction in staging first. It intentionally restricts client privileges, including delete. The app removes entries by updating JSON. A restrictive policy limits even existing permissive policies. Existing restrictive policies still apply. Check other clients, grants inherited from other roles, views and security-definer functions separately. Skip equivalent rules. If names conflict, inspect the existing definitions first.

```sql
begin;
alter table public.monthly_budgets enable row level security;
alter table public.savings_goals enable row level security;
revoke all on public.monthly_budgets, public.savings_goals from public, anon, authenticated;
grant select, insert, update on public.monthly_budgets, public.savings_goals to authenticated;
create policy budget_owner_guard on public.monthly_budgets as restrictive
  for all to public using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy budget_owner_access on public.monthly_budgets
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy goal_owner_guard on public.savings_goals as restrictive
  for all to public using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy goal_owner_access on public.savings_goals
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
```

## Manual verification and release checklist

Use two disposable accounts A and B in staging with the public client. The SQL Editor's administrator bypasses RLS and cannot validate isolation.

- [ ] Verify registration opens the dashboard without an email prompt, then reload, sign out and sign in again. Check incorrect passwords. The existing live version passed owner registration and login checks. Repeat with the upgraded branch.
- [ ] If confirmation is enabled later, verify delivery, resend, expired links, unconfirmed sign-in and successful confirmation to the correct /money/ path.
- [ ] Reproduce the friend's browser conditions with a test account. Distinguish Auth failures from missing table access in logs. Confirm normal reload, closing/reopening, token refresh past expiry, revocation, logout, browser Back and cross-tab account changes. No previous financial data should appear.
- [ ] Request reset, follow the email link, set a new password, verify the old one fails and the new one works. Verify expired/reused links cannot reset a password.
- [ ] Verify A can insert and update a plan and goals. Reload on another device. Compare a known existing account against a backup before editing. Ensure exports include only that account. Legacy local-only backups remain untouched and are not imported automatically.
- [ ] In staging using B's regular SDK session, select both tables without owner filters. Only B's rows should appear. Filtering by A's UUID should return no rows. Updating A's test rows should affect zero rows. Inserting a fresh row with A's UUID or changing B's owner to A must fail. Check both tables and verify A's records remain unchanged. Signed-out access must be denied or return no records.
- [ ] Test zero income, decimal amounts, empty names, negative input, bills, overspending, deleting an open purchase, closing once and goal limits. Check February, month-end, December rollover and historical calendar data with a staging clock.
- [ ] Disconnect before a save. Verify no false success and reload to reconcile before retrying. Test a stale tab. Check keyboard navigation, 200% zoom, actual iOS Safari and Android Chrome.
- [ ] Run both automated suites. Review changes and SDK provenance. Confirm Pages publishes the repository root from main and no workflow publishes review branches. Keep other apps on the same GitHub Pages origin trusted because browser storage is origin-wide.
- [ ] Obtain approval before merging or deploying. After approval verify the public login URL, callback URLs, asset paths and a test-account round trip. If needed revert the application commit through review. Never restore or remove live user records as part of a code rollback.
