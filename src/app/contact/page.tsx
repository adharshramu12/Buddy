import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/Legal";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/site";

export const metadata: Metadata = { title: "Contact", alternates: { canonical: "/contact" } };

export default function Contact() {
  return (
    <LegalPage title="Contact us" intro="Questions about an order, a rental, a deposit or selling your books? We're a small team in Vijayawada and we read everything.">
      <section>
        <h2>Get in touch</h2>
        <ul>
          {SUPPORT_EMAIL && (
            <li>
              Email:{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-ink underline underline-offset-4">
                {SUPPORT_EMAIL}
              </a>
            </li>
          )}
          {SUPPORT_PHONE && (
            <li>
              Phone / WhatsApp:{" "}
              <a href={`tel:${SUPPORT_PHONE}`} className="font-medium text-ink underline underline-offset-4">
                {SUPPORT_PHONE}
              </a>
            </li>
          )}
          {!SUPPORT_EMAIL && !SUPPORT_PHONE && <li>Contact details are being set up. For anything about an order, open it from your Library.</li>}
          <li>Service area: Vijayawada and nearby areas, Andhra Pradesh, India.</li>
        </ul>
      </section>
      <section>
        <h2>Quick answers</h2>
        <ul>
          <li>Track an order or rental: your <Link href="/library" className="underline underline-offset-4">Library</Link>.</li>
          <li>How deposits and inspections work: <Link href="/legal/refunds" className="underline underline-offset-4">Refunds &amp; rentals</Link>.</li>
          <li>How selling and verification work: <Link href="/how-it-works" className="underline underline-offset-4">How it works</Link>.</li>
        </ul>
      </section>
    </LegalPage>
  );
}
