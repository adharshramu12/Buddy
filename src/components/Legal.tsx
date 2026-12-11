import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/site";

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <article className="shell max-w-3xl pb-10 pt-32 md:pt-40">
      <p className="eyebrow mb-4">Book Bee policies</p>
      <h1 className="display text-[clamp(2.6rem,6vw,4.2rem)]">{title}</h1>
      <p className="mt-4 text-sm text-mute">Last updated {LEGAL_UPDATED}</p>
      <p className="mt-6 text-[1.05rem] leading-relaxed text-ink-soft">{intro}</p>
      <div className="legal mt-12 space-y-10 text-[0.98rem] leading-relaxed text-ink-soft [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_p+p]:mt-3 [&_strong]:text-ink [&_ul]:mt-3 [&_ul]:space-y-1.5">
        {children}
      </div>
      <nav className="mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t border-dashed border-line pt-6 text-sm">
        <Link href="/legal/privacy" className="hover:text-honey-deep">Privacy</Link>
        <Link href="/legal/terms" className="hover:text-honey-deep">Terms</Link>
        <Link href="/legal/refunds" className="hover:text-honey-deep">Refunds &amp; rentals</Link>
        <Link href="/contact" className="hover:text-honey-deep">Contact</Link>
      </nav>
    </article>
  );
}

export function ContactLine() {
  return SUPPORT_EMAIL ? (
    <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-ink underline underline-offset-4">
      {SUPPORT_EMAIL}
    </a>
  ) : (
    <Link href="/contact" className="font-medium text-ink underline underline-offset-4">
      our contact page
    </Link>
  );
}
