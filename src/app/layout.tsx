import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { TabBar } from "@/components/TabBar";
import { SmoothScroll } from "@/components/SmoothScroll";
import { ErrorReporter } from "@/components/ErrorReporter";
import { HideOnAdmin } from "@/components/HideOnAdmin";
import { BeeLauncher } from "@/components/assistant/BeeLauncher";
import { OnboardingGate } from "@/components/OnboardingGate";
import { getSessionUser } from "@/lib/supabase/server";
import { SITE_TAGLINE, SITE_URL } from "@/lib/site";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], display: "swap", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Book Bee — Buy, rent and sell pre-loved books", template: "%s · Book Bee" },
  description:
    "A managed marketplace for second-hand books in Vijayawada. Every listing verified by hand, every delivery handled by Book Bee. Buy, rent with a refundable deposit, or sell the books on your shelf.",
  applicationName: "Book Bee",
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: "Book Bee", locale: "en_IN", title: "Book Bee — Buy, rent and sell pre-loved books", description: SITE_TAGLINE },
  twitter: { card: "summary_large_image" },
  keywords: ["second hand books Vijayawada", "rent books", "sell old books", "used textbooks", "book rental India", "Book Bee"],
  appleWebApp: { capable: true, title: "Book Bee", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // Apple Watch: render at the watch's real width (our compact layout) instead of a shrunken desktop page.
  other: { "disabled-adaptations": "watch" },
};

export const viewport: Viewport = {
  themeColor: "#fffaea",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets us paint under the notch and pad with safe-area insets
  colorScheme: "light",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { supabase, user } = await getSessionUser();
  let name: string | null = null;
  let unread = 0;
  let isStaff = false;
  let needsOnboarding = false;
  if (supabase && user) {
    const [{ data: full, error }, { count }] = await Promise.all([
      supabase.from("profiles").select("display_name, role, onboarded_at").eq("id", user.id).maybeSingle(),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
    ]);
    // Fallback while the onboarding migration hasn't been applied yet.
    const data: { display_name: string | null; role: string; onboarded_at?: string | null } | null = error
      ? (await supabase.from("profiles").select("display_name, role").eq("id", user.id).maybeSingle()).data
      : full;
    name = data?.display_name?.split(" ")[0] ?? "Account";
    unread = count ?? 0;
    isStaff = data?.role === "admin" || data?.role === "verifier";
    // Column arrives with the admin/onboarding migration; undefined (not yet migrated) means skip.
    needsOnboarding = data?.onboarded_at === null;
  }

  return (
    <html lang="en-IN" className={`${inter.variable} ${playfair.variable}`}>
      <body className="grain min-h-dvh pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-honey focus:px-4 focus:py-2">
          Skip to content
        </a>
        <SmoothScroll />
        <ErrorReporter />
        {needsOnboarding && <OnboardingGate />}
        <HideOnAdmin>
          <Nav userName={name} unread={unread} isStaff={isStaff} />
        </HideOnAdmin>
        <main id="main">{children}</main>
        <HideOnAdmin>
          <Footer />
          <TabBar />
        </HideOnAdmin>
        <BeeLauncher />
        <Toaster
          position="top-center"
          offset="4.5rem"
          mobileOffset={{ top: "calc(4rem + env(safe-area-inset-top))" }}
          toastOptions={{
            classNames: {
              toast: "!rounded-2xl !border !border-dashed !border-honey/70 !bg-[#fffef9] !text-ink !shadow-[var(--shadow-lift)] !font-sans",
              description: "!text-ink-soft",
              actionButton: "!rounded-full !bg-honey !text-ink !font-medium",
            },
          }}
        />
      </body>
    </html>
  );
}
