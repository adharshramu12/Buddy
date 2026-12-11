# Deploying Book Bee

Book Bee runs on **Vercel** or **Render** (or both, against the same Supabase project).
Everything the platforms need is already in the repo:

| File | What it does |
|---|---|
| `vercel.json` | Next.js on Vercel, functions in Mumbai (`bom1`) next to your readers |
| `render.yaml` | Render Blueprint: Node 24 web service in Singapore, `npm ci && npm run build`, health check |
| `src/app/api/health/route.ts` | `GET /api/health` → `200 {"status":"ok","database":"ok"}` or `503` if Supabase is unreachable |
| `next.config.ts` | Security headers (HSTS, no framing, nosniff, referrer policy), no `X-Powered-By` |
| `package.json` → `engines` | Node ≥ 20.9 |

## Environment variables (both platforms)

| Name | Value | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | Safe to expose; RLS protects data |
| `NEXT_PUBLIC_ONLINE_PAYMENTS` | `off` | `on` only after Razorpay is wired to `confirm_payment()` |
| `NEXT_PUBLIC_SITE_URL` | `https://your-domain` | Canonical links, sitemap, share cards |
| `UPSTASH_REDIS_REST_URL` | from Upstash console | **Server-only.** Rate limiting, cache, trending. Optional |
| `UPSTASH_REDIS_REST_TOKEN` | from Upstash console | **Server-only secret.** Never prefix with `NEXT_PUBLIC_` |

`NEXT_PUBLIC_*` values are **baked in at build time**. Set them before the first build, and redeploy after changing them.
Never add the `sb_secret_…` key to the frontend or these variables.

## Vercel

**From this computer (CLI):**
```powershell
npx.cmd vercel login
npx.cmd vercel link --yes
npx.cmd vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx.cmd vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
npx.cmd vercel env add NEXT_PUBLIC_ONLINE_PAYMENTS production
npx.cmd vercel deploy --prod
```

**Or from GitHub:** vercel.com → Add New → Project → import the repo → add the three env vars → Deploy.
Every push to `main` then redeploys; pull requests get preview URLs.

## Render

Render deploys from a Git repo, so push this repo to GitHub first.

1. dashboard.render.com → **New → Blueprint** → connect the GitHub repo.
2. Render reads `render.yaml` and asks for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Apply. The first build takes ~3–5 minutes; Render waits for `/api/health` to return 200 before going live.

The free plan sleeps after 15 minutes idle (first visit then takes ~30–50 s). Switch `plan: free` to `starter` in `render.yaml` for an always-on shop.

## After each new domain: tell Supabase

Supabase → **Authentication → URL Configuration**:

- **Site URL:** your main production URL, e.g. `https://bookbee.vercel.app` (or your custom domain)
- **Redirect URLs:** add every domain's callback:
  - `https://bookbee.vercel.app/auth/callback`
  - `https://bookbee.onrender.com/auth/callback`
  - `https://*-<your-vercel-team>.vercel.app/**` (Vercel preview deployments)
  - `http://localhost:3000/auth/callback` (keep for local development)

Without this, sign-up confirmation emails and Google/Apple sign-in send people back to localhost.

## Check a deploy

1. `https://<domain>/api/health` → `{"status":"ok","database":"ok"}`
2. Home page shows the 3D shelf; `/explore` lists books from Supabase (not "18 books" from seed if you've cleared the sample data).
3. Sign up → confirmation email link returns to the **production** domain.
4. Place a pay-on-delivery order → it appears in `/admin/orders`.

## Before real customers

- Revoke any secret key that was ever shared in chat or committed.
- Connect a custom SMTP sender (Supabase → Auth → SMTP), since the built-in one allows only a few emails per hour.
- Remove the sample books and sellers: `delete from listings where seller_id in (select id from auth.users where email like '%@seed.bookbee.local');` then delete those users in Authentication → Users.
- Turn "Confirm email" back on if you disabled it for testing.
