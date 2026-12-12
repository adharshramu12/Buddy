"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { getBrowserClient } from "@/lib/supabase/client";
import type { AuthProviders } from "@/lib/supabase/providers";
import { safeNext as toSafeNext } from "@/lib/safe-next";
import { Button } from "../ui";

type Tab = "email" | "phone";

/** Only shows sign-in methods that are switched on in Supabase (see getAuthProviders). */
export function AuthForm({ next, providers }: { next: string; providers: AuthProviders }) {
  const anyOAuth = providers.google || providers.apple;
  const router = useRouter();
  const supabase = getBrowserClient();
  const [tab, setTab] = useState<Tab>("email");
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  const resend = () =>
    start(async () => {
      const { error } = await supabase!.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
      });
      if (error) return setMsg({ kind: "error", text: error.status === 429 ? "Too many emails just now. Please wait a minute and try again." : error.message });
      setResent(true);
      setMsg({ kind: "info", text: `Sent a fresh confirmation link to ${email}.` });
    });

  const safeNext = toSafeNext(next);
  const done = () => {
    router.replace(safeNext);
    router.refresh();
  };
  const e164 = "+91" + phone.replace(/\D/g, "").slice(-10);

  if (!supabase)
    return <p className="text-sm text-ink-soft">Sign-in turns on once Supabase keys are added to .env.local.</p>;

  const oauth = (provider: "google" | "apple") =>
    start(async () => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
      });
      if (error) setMsg({ kind: "error", text: error.message });
    });

  const emailSubmit = () =>
    start(async () => {
      setMsg(null);
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
        });
        if (error?.status === 429) return setMsg({ kind: "error", text: "Too many emails just now. Please wait a minute and try again." });
        if (error && error.status !== 400 && error.status !== 404) return setMsg({ kind: "error", text: error.message });
        // Same answer whether or not the email has an account, so nobody can use this to check who's signed up.
        return setMsg({ kind: "info", text: `If ${email} has a Book Bee account, a link to choose a new password is on its way. It works once, for one hour.` });
      }
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error?.code === "email_not_confirmed") {
          setUnconfirmed(true);
          return setMsg({ kind: "info", text: "Almost there. Open the confirmation email we sent you, then sign in. Can't find it? Check spam, or resend it below." });
        }
        if (error) return setMsg({ kind: "error", text: error.code === "invalid_credentials" ? "That email and password don't match." : error.message });
        return done();
      }
      if (password.length < 8) return setMsg({ kind: "error", text: "Use at least 8 characters for your password." });
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name }, emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
      });
      if (error) return setMsg({ kind: "error", text: error.message });
      if (data.session) return done();
      setMsg({ kind: "info", text: "Check your inbox to confirm your email, then come back to sign in." });
    });

  const phoneSubmit = () =>
    start(async () => {
      setMsg(null);
      if (!/^\+91[6-9]\d{9}$/.test(e164)) return setMsg({ kind: "error", text: "Enter a 10-digit Indian mobile number." });
      if (!otpSent) {
        const { error } = await supabase.auth.signInWithOtp({ phone: e164 });
        if (error) return setMsg({ kind: "error", text: error.message });
        setOtpSent(true);
        return setMsg({ kind: "info", text: `We sent a code to ${e164}.` });
      }
      const { error } = await supabase.auth.verifyOtp({ phone: e164, token: otp, type: "sms" });
      if (error) return setMsg({ kind: "error", text: error.message });
      done();
    });

  return (
    <div>
      {anyOAuth && (
      <div className={clsx("grid gap-2", providers.google && providers.apple && "sm:grid-cols-2")}>
        {providers.google && (
        <button onClick={() => oauth("google")} className="flex h-12 items-center justify-center gap-2 rounded-full border border-line bg-white text-sm font-medium hover:border-ink/30">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8L20 3.2A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z" />
          </svg>
          Continue with Google
        </button>
        )}
        {providers.apple && (
        <button onClick={() => oauth("apple")} className="flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-sm font-medium text-paper hover:bg-ink/85">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 4.9c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" />
          </svg>
          Continue with Apple
        </button>
        )}
      </div>
      )}

      {anyOAuth && (
      <div className="my-8 flex items-center gap-4 text-xs text-mute">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      )}

      {providers.phone && (
      <div className="mb-6 grid grid-cols-2 rounded-full bg-cream p-1">
        {(["email", "phone"] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setMsg(null);
            }}
            className={clsx("h-9 rounded-full text-sm font-medium transition", tab === t ? "bg-white shadow-[var(--shadow-soft)]" : "text-ink-soft")}
          >
            {t === "email" ? "Email" : "Phone OTP"}
          </button>
        ))}
      </div>
      )}

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (tab === "email") emailSubmit();
          else phoneSubmit();
        }}
      >
        {tab === "email" ? (
          <>
            {mode === "up" && (
              <label className="block">
                <span className="label">Your name</span>
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </label>
            )}
            <label className="block">
              <span className="label">Email</span>
              <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            {mode !== "reset" && (
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor="auth-password" className="label">
                    Password
                  </label>
                  {mode === "in" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("reset");
                        setMsg(null);
                        setUnconfirmed(false);
                      }}
                      className="text-xs font-medium text-ink-soft underline underline-offset-4 hover:text-ink"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  className="field"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "in" ? "current-password" : "new-password"}
                  minLength={mode === "up" ? 8 : undefined}
                  required
                />
              </div>
            )}
          </>
        ) : (
          <>
            <label className="block">
              <span className="label">Mobile number</span>
              <div className="flex">
                <span className="grid place-items-center rounded-l-[0.9rem] border border-r-0 border-line bg-cream px-3 text-sm text-ink-soft">+91</span>
                <input className="field rounded-l-none" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98xxxxxxxx" disabled={otpSent} />
              </div>
            </label>
            {otpSent && (
              <label className="block">
                <span className="label">6-digit code</span>
                <input className="field tracking-[0.5em]" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" />
              </label>
            )}
          </>
        )}

        {msg && <p className={clsx("rounded-xl px-3 py-2.5 text-sm", msg.kind === "error" ? "bg-rust/10 text-rust" : "bg-sage/20 text-moss")}>{msg.text}</p>}
        {unconfirmed && tab === "email" && (
          <button type="button" onClick={resend} disabled={pending || resent} className="w-full text-center text-sm font-medium underline underline-offset-4 disabled:no-underline disabled:opacity-60">
            {resent ? "Confirmation email sent" : "Resend confirmation email"}
          </button>
        )}

        <Button className="w-full" disabled={pending}>
          {pending
            ? "One moment…"
            : tab === "phone"
              ? otpSent
                ? "Verify and continue"
                : "Send code"
              : mode === "reset"
                ? "Email me a reset link"
                : mode === "in"
                  ? "Sign in"
                  : "Create account"}
        </Button>
      </form>

      {tab === "email" && (
        <p className="mt-6 text-center text-sm text-ink-soft">
          {mode === "in" ? "New to Book Bee? " : mode === "reset" ? "Remembered it? " : "Already have an account? "}
          <button
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setMsg(null);
            }}
            className="font-medium text-ink underline underline-offset-4"
          >
            {mode === "in" ? "Create an account" : "Back to sign in"}
          </button>
        </p>
      )}
    </div>
  );
}
