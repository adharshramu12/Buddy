import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { Cover } from "@/components/Cover";
import { BeeIllustration } from "@/components/Logo";
import { getFeatured } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";
import { getAuthProviders } from "@/lib/supabase/providers";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  const { user } = await getSessionUser();
  if (user) redirect(next.startsWith("/") ? next : "/");
  const [featured, providers] = await Promise.all([getFeatured(3), getAuthProviders()]);
  const books = featured.slice(0, 3);

  return (
    <div className="shell grid min-h-dvh items-center gap-16 pb-10 pt-28 lg:grid-cols-2">
      <div className="relative hidden h-[70vh] overflow-hidden rounded-[2.5rem] gingham-mint lg:block">
        <div className="absolute inset-0 flex items-center justify-center gap-4 px-16">
          {books.map((b, i) => (
            <div key={b.id} className="w-1/3" style={{ transform: `translateY(${[-30, 20, -10][i]}px) rotate(${[-6, 2, 7][i]}deg)` }}>
              <Cover id={b.id} title={b.title} author={b.author} isbn={b.isbn} size="sm" />
            </div>
          ))}
        </div>
        <BeeIllustration className="absolute right-10 top-8 w-28 rotate-12 text-ink/80" />
        <p className="display absolute bottom-10 left-10 right-10 text-3xl text-ink">One account to buy, rent and sell.</p>
      </div>
      <div className="mx-auto w-full max-w-md">
        <h1 className="display text-5xl">{sp.reason === "checkout" ? "Almost yours." : next.startsWith("/sell") ? "Sell with Book Bee." : "Welcome back."}</h1>
        <p className="mb-10 mt-3 text-ink-soft">
          {sp.reason === "checkout"
            ? "Sign in or create a free account to finish your order. Your bag is saved."
            : next.startsWith("/sell")
              ? "Sign in or create a free account to list your books. One account buys, rents and sells."
              : "Sign in or create an account. It takes a few seconds."}
        </p>
        {sp.error === "auth" && (
          <p className="-mt-4 mb-8 rounded-xl bg-rust/10 px-3 py-2.5 text-sm text-rust">
            That link has expired or was already used. Sign in below. If your email isn&rsquo;t confirmed yet, you can resend the confirmation email.
          </p>
        )}
        <AuthForm next={next} providers={providers} />
      </div>
    </div>
  );
}
