# Book Bee — operations runbook

Day-to-day work happens in **/admin**. This page is for when something looks wrong.

## Is the site up?

`GET https://<domain>/api/health`

| Response | Meaning | Do |
|---|---|---|
| `200 {"database":"ok"}` | Healthy | — |
| `503 {"database":"unreachable"}` | App up, Supabase down or paused | Supabase dashboard → project status; free projects pause after 7 days idle → *Restore* |
| `503 {"database":"not_configured"}` | Env vars missing | Set `NEXT_PUBLIC_SUPABASE_URL` / `_PUBLISHABLE_KEY`, **redeploy** (they're baked in at build) |
| No response | Hosting down / cold start | Render free plan wakes in ~30–50 s; check Vercel/Render dashboard |

## Finding errors

All server logs are one-line JSON. In Vercel (Logs) or Render (Logs), search for:

- `"event":"request_error"`: unhandled server errors, with route and digest. A user's error screen shows the same *Reference* digest.
- `"event":"db_error"`: a database call failed; `action` says which.
- `"event":"order_placed"` / `"listing_submitted"`: business events.

## Common situations

**Customer says "You're doing that too often".** They hit a rate limit. It resets within the hour (orders) or day (listings). To clear it now:
```sql
delete from rate_limits where user_id = (select id from auth.users where email = '<their email>');
```

**Order stuck in "Awaiting payment".** Online payments aren't live yet; only COD orders confirm automatically. Cancel it from /admin → Orders, or confirm manually:
```sql
select confirm_payment('<order id>', 'manual', 'note', true);  -- run as ops in SQL editor
```

**Book delivered but rental didn't start.** The order must be marked *Delivered* in /admin → Orders; that sets `starts_at` and `due_at`.

**Deposit refund disputed.** /admin → Rentals → Completed shows the inspection condition, deduction and note. The full history is in `deposit_transactions` for that rental.

**Someone needs admin access.** /admin → Users → change role (admins only). Or in SQL:
```sql
select set_user_role((select id from auth.users where email = '<email>'), 'verifier');
```

**Sign-up emails not arriving.** Supabase's built-in sender allows only a few per hour. Configure custom SMTP (Auth → SMTP). Meanwhile confirm a user manually:
```sql
update auth.users set email_confirmed_at = now() where email = '<email>';
```

## Releasing

1. Open a pull request; CI must pass (lint, types, unit, build, browser tests).
2. Database changes go in a new file in `supabase/migrations/` and are run in the SQL editor **before** merging code that depends on them. Migrations are written to be safe to re-run.
3. Merge to `main`, and Vercel and Render deploy automatically. Check `/api/health` afterwards.
4. Roll back: Vercel → Deployments → *Promote* the previous one; Render → *Rollback*.

## Scheduled jobs (pg_cron)

| Job | When (UTC) | Does |
|---|---|---|
| `bookbee-overdue` | 03:30 daily | Marks overdue rentals, sends due-soon reminders |
| `bookbee-housekeeping` | 04:00 daily | Clears old rate-limit windows |

Check: `select jobname, schedule, active from cron.job;` and recent runs in `cron.job_run_details`.
