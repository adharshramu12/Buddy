import type { Metadata } from "next";
import { ContactLine, LegalPage } from "@/components/Legal";

export const metadata: Metadata = { title: "Refunds, cancellations & rentals", alternates: { canonical: "/legal/refunds" } };

export default function Refunds() {
  return (
    <LegalPage
      title="Refunds, cancellations & rentals"
      intro="How cancellations, returns, deposits and refunds work on Book Bee. Rental fees and refundable deposits are always handled separately."
    >
      <section>
        <h2>Cancelling an order</h2>
        <ul>
          <li>You can cancel from the order page any time before it&rsquo;s packed. Anything you paid, including deposits, is refunded in full.</li>
          <li>After packing, contact us and we&rsquo;ll cancel if the parcel hasn&rsquo;t left. Book Bee may cancel an order if a book is found damaged or unavailable, with a full refund.</li>
        </ul>
      </section>
      <section>
        <h2>Purchases</h2>
        <p>If a purchased book arrives in a clearly worse condition than its verified score, with missing pages, or isn&rsquo;t the book you ordered, tell us within <strong>48 hours of delivery</strong>. We&rsquo;ll collect it and refund the book price and delivery fee. Change-of-mind returns aren&rsquo;t accepted for purchases.</p>
      </section>
      <section>
        <h2>Rentals and deposits</h2>
        <ul>
          <li>The <strong>rental fee</strong> pays for the reading period and isn&rsquo;t refunded once the book is delivered.</li>
          <li>The <strong>refundable deposit</strong> is held while the book is with you and refunded after we inspect the returned copy against the condition it left with.</li>
          <li><strong>No new damage:</strong> the full deposit is refunded.</li>
          <li><strong>New damage</strong> (water damage, torn or missing pages, heavy new markings, broken binding): we deduct a fair amount for the damage, up to the full deposit, and show you the reason in your Library. Normal careful reading wear is not damage.</li>
          <li><strong>Not returned:</strong> if a book isn&rsquo;t returned within 30 days after the due date, the deposit may be kept in full.</li>
          <li><strong>Late returns:</strong> please request a pickup before the due date. Late fees, if introduced, will be shown before you rent.</li>
        </ul>
      </section>
      <section>
        <h2>When refunds arrive</h2>
        <p>Refunds and deposit refunds are processed within <strong>2 working days</strong> of cancellation or inspection, to the original payment method. Banks may take 5–7 working days to show them. Pay-on-delivery refunds are made by UPI or bank transfer to details you confirm with us.</p>
      </section>
      <section>
        <h2>Disagree with an inspection?</h2>
        <p>Contact <ContactLine /> within 7 days of the inspection result. We keep photos of returned books and will review the decision with you.</p>
      </section>
    </LegalPage>
  );
}
