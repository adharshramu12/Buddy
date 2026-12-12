# Book Bee security audit — 12 December 2026

**Scope:** every API route (7), every server action (39), every database function (57+),
every row-level security rule, file storage, sign-in, security headers, and the live
Supabase project, tested the way an outside attacker would (read-only on the live database:
nothing was changed or deleted there).

**Bottom line:** the app's code is well protected. The one serious problem is that the
**live database is missing 8 of its 11 security migrations**. Until they are run, anyone on
the internet can read every user's profile.

---

## 1. Critical: run the database migrations (only you can do this)

The live database has only `0000`, `0100` and `0200`. Everything from `0300` to `1100` is
missing. I checked this from outside: functions such as `set_user_role`, `admin_dashboard`
and `is_admin` don't exist there.

| What's open right now | Fixed by |
|---|---|
| **Anyone, without signing in, can download every profile**: name, role (shows who the admins are), area, interests, and phone number if one is saved. Today 5 profiles are exposed and none has a phone number yet. That changes as soon as real users sign up. | `0500` |
| No rate limits on listings, reviews, reports or tickets (spam and abuse) | `0400` |
| Sellers can still edit draft listings directly instead of only through the checked submit flow | `0700` |
| Closed accounts, photo checks, support desk, AI keys and dynamic pricing aren't in the database, so those features fail | `0600`–`1000` |

**What to do:** open Supabase → SQL Editor and run each file in `supabase/migrations/`
from `20261128000300_admin_onboarding.sql` to `20261211001100_security_hardening.sql`, in
order. Each one ends with a check query; it should show the expected values.

**Check it worked** (run in a terminal; the answer should be `[]`):

```
curl "https://<project>.supabase.co/rest/v1/profiles?select=id" -H "apikey: <anon key>"
```

---

## 2. Fixed in this audit (code + migration `1100`)

| # | Severity | Problem | Fix |
|---|---|---|---|
| 1 | Medium | **Saved AI keys could be downloaded by anyone.** They were encrypted, so they weren't directly usable, but anyone could take the encrypted copies offline and try to crack them if `AI_KEYS_SECRET` was ever weak or leaked. | The database now hands the keys only to a caller who proves it holds `AI_KEYS_SECRET`. It stores only a one-way hash of that proof. The proof is registered when an admin opens **Admin → AI keys**. |
| 2 | Medium | **Users could edit hidden profile fields** through the API: back-date "seller since" to look more trustworthy, or clear the "account closed" flag to reopen a closed account and list books again. | Users can now change only their name, phone, city, area, interests, onboarding and payout UPI. |
| 3 | Low | **The same book twice in one checkout** created two order lines, two rentals and two deposits for one physical copy. | Rejected in the app and blocked by a database index. |
| 4 | Low | **Price quotes could be requested for hidden listings** (pending, rejected or sold) and for unlimited lists. | Quotes count only books on sale, at most 50 lines. Real orders are unchanged. |
| 5 | Low | **Sign-up names had no length limit.** | Capped at 80 characters. |
| 6 | Low | A request with `Origin: null` **crashed the assistant endpoint** (error 500) instead of being refused. | It now returns 403. |

**After running `1100`:** open **Admin → AI keys** once, so the server is registered as the
key reader. Until then Bee uses the backup keys from the server settings. Deploy the new code
before running `1100`; the code works with both the old and the new database.

---

## 3. Checked and secure

**Attack tests against the running site (all blocked):**

| Attack | Result |
|---|---|
| Download the admin orders export while signed out | 404 (doesn't reveal the page exists) |
| Download someone's data export while signed out | 401 |
| Read server files through the photo URL (`../../.env.local`) | 404 |
| Serve an SVG or script as a "photo" | 404; only jpg, png and webp are allowed, with a sandbox header |
| Call the assistant from another website | 403 |
| Send the assistant a huge message (7 KB) | 413 |
| Fake a chat token | 400 |
| Flood the crash-report endpoint with junk or large bodies | 400 / 413, and rate-limited |
| Redirect sign-in to another site (`next=//evil.example`) | Ignored; stays on Book Bee |
| Open `/admin` while signed out | Sent to sign-in |
| Write to the database without signing in (create a profile, change a price) | 401 |
| List the private photo storage without signing in | Empty |

**Design review:**

- **Money:** prices, fees and totals are always worked out in the database from the real
  listing. A buyer cannot change what they pay. Payment confirmation can't be called from
  outside.
- **Orders, rentals, payments, deliveries, addresses, carts and notifications:** each person
  sees only their own. Staff see everything.
- **Listings:** sellers can't change status, verified condition, "featured" or the owner. Hidden
  listings aren't visible to the public.
- **Roles:** only admins can make someone staff. Users can't make themselves admin.
- **Support:** customers never see staff-only notes. Guests can reach support only from their
  own chat, and must leave a phone number.
- **Bee assistant:**
  - Each chat is locked to its owner or a 32-character random token.
  - Its tools only read the signed-in person's own data.
  - It can't post fake system messages; the database allows only `user` and `assistant`.
- **Buyer–seller privacy:** the public sees only a masked name ("Ananya R."), the
  neighbourhood and the rating. Contact details are never shared.
- **Internal jobs** (notifications, overdue rentals, clean-ups, rate limiting) can't be called
  from outside.
- **Every privileged database function** checks who is calling. Each one pins its
  `search_path`, which blocks the "search-path hijack" trick.
- **Headers:**
  - A strict Content-Security-Policy.
  - The site can't be framed (`DENY`), which blocks clickjacking.
  - HSTS with preload, `nosniff`, and a Permissions-Policy that turns off camera, mic and location.
  - No "powered by" header.
- **Secrets:**
  - No server secret is used in any browser code.
  - No service-role key is used anywhere.
  - AI keys are encrypted with AES-256-GCM.
  - The health check exposes no details.
- **Spreadsheet export:** formulas are neutralised, which blocks CSV injection.
- **Search-engine data (JSON-LD):** escaped, so it can't inject a script.

---

## 4. Accepted trade-offs (no action now)

- **Inline scripts are allowed in the CSP** (`'unsafe-inline'`). Next.js needs this without
  per-request nonces. React escapes all text, and no user content is rendered as HTML, so the
  risk is low. Revisit if you add rich text.
- **Chat history:** a person can add made-up "assistant" lines to *their own* chat. It only
  affects their own conversation.
- **Price signals** (cart counts and sales per category) are public by design. They are
  counts only, never names.

---

## 5. Before launch (Supabase dashboard)

1. Run the migrations (section 1).
2. **Auth → SMTP:** set up your own email sender (see `docs/AUTH.md`).
3. **Auth → URL configuration:** set the Site URL and add `https://<domain>/auth/callback**`.
4. **Auth → Password:** minimum length 8, and turn on **leaked-password protection**.
5. **Revoke** the old `sb_secret_…` key if you haven't already.
6. Set `AI_KEYS_SECRET` (a long random value, 32+ characters) and the Telegram variables on the host.
7. If fake sign-ups appear: turn on CAPTCHA. That needs a small code change.
