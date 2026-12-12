import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewPasswordForm } from "@/components/account/NewPasswordForm";
import { getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

/** Landing page of the "Forgot password?" email. The link signs the reader in; here they pick a new password. */
export default async function ResetPassword() {
  const { user } = await getSessionUser();
  if (!user) redirect("/login?error=auth");
  return (
    <div className="shell grid min-h-dvh place-items-center pb-10 pt-28">
      <div className="w-full max-w-md">
        <h1 className="display text-5xl">New password.</h1>
        <p className="mb-10 mt-3 text-ink-soft">
          Choose a new password for <span className="font-medium text-ink">{user.email ?? "your account"}</span>. You&rsquo;ll stay signed in on this device.
        </p>
        <NewPasswordForm />
      </div>
    </div>
  );
}
