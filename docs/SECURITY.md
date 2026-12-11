# Book Bee — security

## Model

- **Least privilege by default.** The browser and server only hold the Supabase *publishable* key. Every query runs as the signed-in user, and Postgres row-level security decides what they can see or change.
- **Defence in depth.** Inputs are validated with zod in server actions, then re-checked by database constraints, triggers and functions, which hold even if someone calls the Supabase API directly.
- **No secrets in the client or repo.** `.env*` files are git-ignored. The `sb_secret_…` / service-role key is never used by the web app.

## Controls in place

| Area | Control |
|---|---|
| Auth | Supabase Auth (email + password, optional Google/Apple/phone OTP); sessions in HTTP-only cookies refreshed by `proxy.ts` |
| Authorisation | RLS on all 20+ tables; staff role checked in `requireStaff()` and inside every ops SQL function (`is_operator()`) |
| Marketplace integrity | New listings forced to `pending_verification`; status/verified fields locked by trigger; order totals computed in SQL; copies row-locked during checkout |
| Abuse | Per-user rate limits in the database (orders 10/h, listings 20/day, addresses 10/day, reviews 20/day, returns 10/h) |
| Uploads | Storage policy: users write only to `listing-photos/<their user id>/`; server rejects photo URLs outside that folder; 5 MB and image types enforced in the client |
| Web | CSP (self + Supabase only, `frame-ancestors 'none'`), HSTS, nosniff, X-Frame-Options DENY, strict referrer, Permissions-Policy, no `X-Powered-By` |
| Errors | Database errors are logged server-side and replaced with generic messages; only our own business-rule messages reach users |
| Audit | `audit_log` records listing decisions, order steps, cancellations, refunds, role and settings changes |
| Supply chain | Dependabot weekly; `npm audit --audit-level=high` in CI |

## Before launch (checklist)

- [ ] Revoke every secret key that was ever shared in chat or email (Supabase → API Keys).
- [ ] Enable "Leaked password protection" and a minimum password length of 8+ (Supabase → Auth).
- [ ] Custom SMTP sender with SPF/DKIM, so auth emails aren't spam-flagged.
- [ ] Turn on email confirmation (if disabled for testing).
- [ ] Supabase Pro for daily backups and point-in-time recovery.
- [ ] Add every production domain to Auth → URL Configuration; remove unused ones.
- [ ] Only trusted people have `admin`; verifiers get `verifier`.
- [ ] Payment webhook (when Razorpay is added) verifies the HMAC signature and calls `confirm_payment()` with the service role from the server only.

## Reporting a vulnerability

Email the address on `/contact` with steps to reproduce. Please don't test against real customer accounts or data.
