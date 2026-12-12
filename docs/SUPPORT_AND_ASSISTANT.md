# Support desk, Bee assistant and dashboards — setup

## 1. Database (once)
Run `supabase/migrations/20261211000800_support_and_assistant.sql` in the Supabase SQL editor,
after 0400 → 0500 → 0600 → 0700. The last query prints `tables_ok = 4` and `dashboard_fn = 1`.

It adds:
- `support_tickets` and `ticket_messages`. Readers see only their own tickets, staff see all, and internal notes are staff-only.
- `assistant_conversations` and `assistant_messages`, the chat memory. A guest chat is tied to a random browser token, and only its SHA-256 hash is stored.
- `admin_dashboard(days)`, which returns every analytics number in one staff-only call.
- A daily cleanup job that deletes guest chats after 30 days and account chats after 180 days.

## 2a. AI keys from the admin page (recommended)
1. Run `supabase/migrations/20261211000900_ai_keys.sql` in Supabase → SQL Editor.
2. Add `AI_KEYS_SECRET` to the host's environment variables: any random text of 32+ characters (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`). Redeploy once. **Never change it afterwards**: keys saved with one secret can't be opened with another.
3. Open **/admin/ai-keys** (admins only) and add keys. Each key is tested before it's saved, then stored encrypted. Nobody, admins included, can read a key back.

How switching works:
- Bee tries the keys top to bottom. **Use first**, ↑ and ↓ change the order; **Switch off** parks a key.
- When a provider says a key is used up (HTTP 429, or 402 for no credit), the key is marked *Limit reached* until the time the provider gives (1 hour if it gives none), every server skips it, and Bee carries on with the next key in the same conversation. When the time passes it's used again automatically.
- A rejected key (401/403: wrong, expired or revoked) is skipped until it passes **Test** again.
- What happens on each failure: rate limit (429) → key rests until the provider's reset time (1 hour if it doesn't say);
  out of credits (402) → rests 24 hours; wrong or revoked key (401/403) → switched out until you fix it; timeouts and
  5xx → skipped for one minute. A resting key is still tried last if nothing else answers, and comes back by itself.
- The team gets one Telegram message when a key is rejected or hits a limit lasting 15 minutes or more, and one
  (at most every 30 minutes) if every key fails. Short per-minute pauses switch keys quietly. The admin menu shows a red badge on **AI keys** when something needs a person.
- The env keys below still work as a backup, tried after every key on the page.

How the keys stay safe: the app encrypts them with AES-256-GCM before they reach the database; the key and its hash columns aren't readable through the API by anyone; and only the server, which holds the decrypted key, can change a key's status.

## 2. AI providers (server-only env vars on Vercel / Render)
| Key | Where to get it |
|---|---|
| `NVIDIA_API_KEY` | build.nvidia.com → any model → "Get API key" |
| `GROQ_API_KEY` | console.groq.com → API Keys |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys |

- `AI_PROVIDER_ORDER` (default `nvidia,groq,openrouter`) sets which provider is tried first. If one times out or errors, the next gets the same conversation, rules and tool results, so the reader doesn't notice.
- A failed provider is skipped for 60 seconds.
- Models default to `openai/gpt-oss-120b` on all three. Override one with `NVIDIA_MODEL`, `GROQ_MODEL` or `OPENROUTER_MODEL` if a provider retires a model; Groq retired Llama 3.3 70B in August 2026.
- If no key is set, or every provider is down, Bee shows a "call me back" form instead, which still reaches the team.

## 3. Telegram alerts
1. In Telegram, message **@BotFather**, send `/newbot` and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Create a group for the team and add the bot to it. Send any message in the group.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id`. A group id starts with `-100`. Put it in `TELEGRAM_CHAT_ID`.

Every new help request posts to the group: whether it came from Bee, the help form or an order page, its priority, the customer's name and tappable phone number, the problem, the order code, the last few chat lines and a link to `/admin/support/<code>`.

## What Bee can do
- **Tools:** search the live shop; the reader's own orders, rentals and deposits; an order's status by code; the reader's open requests; and hand-over to a human.
- **Privacy:** every lookup runs with the reader's own session, so row-level security stops one reader from seeing another's data, even if the model is tricked.
- **Memory:** the last 16 messages are sent each turn, and older ones are folded into a running summary.
- **Abuse limits:** 12 messages a minute and 150 a day per IP and account. Messages are capped at 1,000 characters. The endpoint is same-origin only.

## Pages
| Who | Page |
|---|---|
| Everyone signed in | `/dashboard` shows orders on the way, rentals and due dates, the seller summary (listings and payouts), help requests and to-dos |
| Everyone signed in | `/support` to open a request and see past ones; `/support/<code>` for the conversation |
| Order page | "Problem with this order?" opens a request with the order already attached |
| Staff | `/admin/support` queue (needs action, mine, waiting, resolved), filters and response-time warnings |
| Staff | `/admin/support/<code>` for the thread, internal notes, assign, status and priority, resolution, the Bee chat before hand-over, the customer's phone and earlier requests |
| Staff | `/admin/analytics` with 7-day, 30-day, 90-day and 12-month views: gross sales, revenue, average order, users, buyers and sellers, cancellations with reasons, returns, overdue rentals, complaints, support response times, best categories, payment methods, and a CSV export |
