# Book Bee: known limitations and roadmap

Last reviewed: 11 December 2026. Ordered by risk to users and the business.
✅ = fixed in code. 🔧 = needs an account, a key or a decision from the owner.

## 1. Must fix before real customers

| # | Limitation | Why it matters | Status / what to do |
|---|---|---|---|
| 1 | **SQL migrations 0400–0700 not run** | Confirmed on 11 Dec 2026 with `node scripts/stranger-probe.mjs`: a signed-out visitor can read every profile's name, city, role and interests (and any phone added later) until 0500 runs. Until 0700 runs, photos of books under review are public and sellers can still submit with one photo and no checklist. Until 0400 runs, there are no database rate limits or fuzzy search. Reports and account deletion need 0600. | 🔧 Run `…0400_hardening.sql`, `…0500…`, `…0600…`, then `…0700_listing_quality.sql` in that order in the Supabase SQL editor, then re-run `node scripts/stranger-probe.mjs`. Every line should say "blocked". |
| 2 | **Leaked `sb_secret_` key** | It was pasted in chat and gives full database access, bypassing all security. | 🔧 Supabase → Settings → API Keys → revoke it and create a new one only if a server ever needs it. |
| 3 | **No online payments** | Orders are cash or manual UPI, and `confirm_payment` is run by staff. That doesn't scale and is error-prone. | 🔧 Razorpay account (KYC). Webhook → `confirm_payment`. |
| 4 | **Auth emails use Supabase's built-in sender** | It's limited to a few emails an hour, and its messages often land in spam. New users can't confirm. | 🔧 Custom SMTP (Resend, Zoho or AWS SES) in Supabase → Auth → SMTP. |
| 5 | **Free Supabase plan** | The project pauses after 7 days without traffic, has no daily backups and no point-in-time restore. | 🔧 Supabase Pro ($25/mo) before launch. |
| 6 | **Seed books** are demo data | Customers would try to order books that don't exist. | 🔧 Delete the seed rows once real listings exist. |
| 7 | ~~Orders accepted from any PIN code in India~~ | Book Bee only delivers in Vijayawada. | ✅ The delivery area is checked when saving an address **and** when placing an order. Configure it with `NEXT_PUBLIC_SERVICE_PIN_PREFIXES` (default `520,521`). |
| 8 | ~~No way to download or delete your data~~ | This is required by India's DPDP Act 2023. | ✅ Profile → Privacy & your data: JSON export and self-service deletion. Deletion anonymises the account and keeps order records the law requires. Needs 0600. |

## 2. Trust and safety

| # | Limitation | Status |
|---|---|---|
| 9 | ~~Users couldn't flag bad listings~~ | ✅ "Report this listing" on every book. Staff queue at `/admin/reports` with take-down/dismiss. Reporters are anonymous to sellers. Needs 0600. |
| 10 | No ID/phone verification for sellers | 🔧 Phone OTP via Supabase (needs an SMS provider such as MSG91 or Twilio). |
| 11 | No automated fraud signals (many accounts per device, rapid listing) | Later: velocity rules on top of the existing `rate_limits` table. |
| 12 | ~~Seller photos were public and optional~~ | ✅ (needs 0700) Sellers take 10 guided photos and fill in a condition checklist with an honesty confirmation. Books with missing pages are refused. Photos sit in a private bucket: only the seller and staff see them until approval. Staff approve only after ticking "photos match" and "physical copy checked page by page". Photos are compressed and EXIF/GPS is stripped in the browser. |
| 12a | Photos aren't scanned automatically | Later: an image moderation API and duplicate-photo detection across listings (today, the same uploaded file can't be reused, but a re-taken photo of someone else's book can). |
| 12b | Rejected sellers can't replace photos | "Edit and resubmit" changes price and condition only. A seller needing new photos must submit a new listing. |
| 12c | Book Bee's own stock | ✅ (needs 0700) `/admin/stock` adds books bought offline: live immediately, sold as "Book Bee", purchase cost kept staff-only, no seller payout. |

## 3. Reliability and operations

| # | Limitation | Status |
|---|---|---|
| 13 | ~~Browser crashes were invisible~~ | ✅ Crashes, unhandled promise errors and error-boundary hits are sent to `/api/client-error` and logged as structured JSON. A root-level `global-error` page has its own styles. |
| 14 | No error dashboard or alerting | 🔧 Sentry (free tier). The hook points are already in `instrumentation.ts` and `lib/report-error.ts`. |
| 15 | ~~Health check leaked database error text~~ | ✅ Errors go to logs only. The response now includes the deployed version and cache mode. |
| 16 | ~~No way to take the site down safely for upgrades~~ | ✅ `MAINTENANCE_MODE=on` shows a friendly 503 page. Staff, sign-in and health checks keep working. |
| 17 | ~~Hard to match a user's problem to log lines~~ | ✅ Every response carries an `x-request-id` header. |
| 18 | Cache is per-server without Upstash | When two servers run, one may show a sold book for up to 60 s. 🔧 Create Upstash Redis (Mumbai) and add the two env vars. |
| 19 | Supabase region | If the project isn't in Mumbai, each first page load pays about 0.5–1 s. 🔧 Check Settings → General → Region. |
| 20 | No uptime monitor | 🔧 Point UptimeRobot or Better Stack at `/api/health` (free). |
| 21 | Slow local builds | The project sits in OneDrive, which syncs `.next` and `node_modules` while building. Move the repo out of OneDrive (for example `C:\dev\bookbee`) or exclude those folders. |

## 4. User experience

| # | Limitation | Status |
|---|---|---|
| 22 | ~~No wishlist~~ | ✅ Heart button on every book and a `/saved` page. Works for guests, shows live prices and drops sold books. |
| 23 | Notifications are in-app only | 🔧 Transactional email (Resend), then WhatsApp Business for delivery updates, which Indian customers expect. |
| 24 | English only | Next: Telugu (తెలుగు) translation of the storefront. It's large and needs a translator's review, so it's deliberately not machine-translated. |
| 25 | No delivery tracking for customers beyond status steps | Later: a rider app or a courier API with live ETA. |
| 26 | No "notify me when this book is listed" | Later: saved searches with email alerts. |
| 27 | No offline mode | The PWA installs, but pages need a connection. Later: a service worker caching the shell and saved books. |

## 5. Business and legal

| # | Limitation | Status |
|---|---|---|
| 28 | No GST invoices | 🔧 Needed once turnover crosses the GST threshold, or if registered voluntarily. |
| 29 | Legal pages are templates | 🔧 Have a lawyer review the Terms, Privacy and Refund policies, and fill in `NEXT_PUBLIC_SUPPORT_EMAIL` / `_PHONE`. |
| 30 | Payouts are manual UPI transfers recorded by staff | Later: RazorpayX payouts API. |
| 31 | No analytics | 🔧 Privacy-friendly analytics (Plausible, or Vercel Analytics) to see what people search for and don't find. |

## Verified by tests

- **Unit (Vitest):** pricing, validation (including delivery area and reports), cover styles, cache and rate limits.
- **Browser (Playwright):** shopping flows on desktop and phone; saved books, reports, health and crash reporting; device matrix (watch, landscape phone, tablet, 4K).

## Support, assistant and analytics (added 11 Dec 2026)
| # | Limitation | Status |
|---|---|---|
| 20 | Migration `20261211000800_support_and_assistant.sql` is not run yet. Until it is, Bee says "being set up", and `/support`, `/admin/support` and `/admin/analytics` show a notice. | Waiting on you |
| 21 | No AI or Telegram keys are configured. Bee answers only after at least one of `NVIDIA_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY` is set, and alerts need `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. See docs/SUPPORT_AND_ASSISTANT.md. | Waiting on you |
| 22 | Bee's replies arrive whole, not word by word. That keeps provider fallback and tool calls reliable. | By design |
| 23 | Customers can't attach photos to help requests; they describe them, and the team calls back. | Open |
| 24 | Purchase returns are handled as help requests (category "return" / "not as described"). There is no automated purchase-refund flow until payments are integrated. | Open |
| 25 | The provider cool-down is per server instance, so after a cold start one request may wait on a provider that is down before falling back. | Accepted |