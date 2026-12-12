import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

/** OAuth and email-confirmation landing: exchange the code for a session, then continue. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  let next = safeNext(url.searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = (await supabase?.auth.exchangeCodeForSession(code)) ?? { error: new Error("not configured") };
    if (!error) {
      // A password-reset link must end on the new-password page, even if Supabase dropped
      // our ?next= because the redirect URL wasn't allow-listed and fell back to the Site URL.
      if (next === "/") {
        const { data } = await supabase!.auth.getClaims();
        const amr = (data?.claims?.amr ?? []) as { method?: string }[];
        if (amr.some((a) => a?.method === "recovery")) next = "/reset-password";
      }
      return NextResponse.redirect(new URL(next, url.origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=auth", url.origin));
}
