# Sign-in and new accounts

## How it works

- **Create account**: name, email and a password of 8+ characters. Supabase emails a confirmation link; the account
  works once it's clicked. "Resend confirmation email" appears if someone tries to sign in before confirming.
- **New account → profile**: the `handle_new_user` trigger creates a `profiles` row (role `customer`) for every new
  user. Nobody can change their own role; only an admin can, through `set_user_role`.
- **First visit**: brand-new accounts see `/welcome` once (name and favourite categories), then go where they were heading.
- **Forgot password**: "Forgot password?" on the sign-in form emails a one-time link → `/reset-password` → new password.
  Other devices are signed out when the password changes. The form gives the same answer whether or not the email has
  an account, so it can't be used to find out who has signed up.
- **Account pages** (`/checkout`, `/sell/new`, `/library`, `/profile`, `/orders`, `/support`, `/dashboard`, `/welcome`,
  `/reset-password`) send signed-out visitors to sign in. Admin pages check the staff role on the server as well.
- **After sign-in** people return to the page they came from. Only paths on this site are accepted
  (`src/lib/safe-next.ts`), so a crafted link can't send them to another website.
- **Google, Apple and phone OTP** buttons appear by themselves once switched on in Supabase. No code change needed.

## Supabase dashboard settings (do these before launch)

Authentication → **URL Configuration**
- Site URL: your live address, e.g. `https://bookbee.in`
- Redirect URLs: add `https://bookbee.in/auth/callback**` (and `http://localhost:3000/auth/callback**` for local work).
  Without this, confirmation and reset links still work but lose the "go back to where you were" step.

Authentication → **Emails → SMTP Settings**
- **Set up your own SMTP** (Resend, Brevo, Amazon SES, Zoho…). Supabase's built-in sender is for testing only: it sends
  just a few emails an hour, so real customers will not get their confirmation or reset emails.
- Edit the "Confirm signup" and "Reset password" templates so they say Book Bee.

Authentication → **Sign In / Providers → Email**
- Keep "Confirm email" on.
- Minimum password length: 8 (matches the site). Turn on "Leaked password protection" if your plan has it.

Authentication → **Attack Protection**
- Turn on CAPTCHA (Cloudflare Turnstile is free) once you see fake sign-ups. The site will need a small change to send
  the CAPTCHA token; ask for it when you switch this on.

Optional: Google sign-in (Providers → Google) and phone OTP (needs an SMS provider such as Twilio or MSG91).
