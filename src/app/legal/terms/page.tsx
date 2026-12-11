import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, LegalPage } from "@/components/Legal";

export const metadata: Metadata = { title: "Terms of service", alternates: { canonical: "/legal/terms" } };

export default function Terms() {
  return (
    <LegalPage
      title="Terms of service"
      intro="These terms are the agreement between you and Book Bee when you use the website to buy, rent or sell books. By creating an account or placing an order, you accept them."
    >
      <section>
        <h2>What Book Bee is</h2>
        <p>Book Bee is a managed marketplace for pre-loved books, currently serving Vijayawada and nearby areas. Sellers list books; Book Bee collects, verifies, prices-checks, delivers and handles returns. Buyers and sellers do not deal with each other directly.</p>
      </section>
      <section>
        <h2>Your account</h2>
        <ul>
          <li>Give accurate details and keep your password private. You&rsquo;re responsible for activity on your account.</li>
          <li>One person, one account. You can buy, rent and sell from the same account.</li>
          <li>We may suspend accounts used for fraud, abuse, or repeated damage to rented books.</li>
        </ul>
      </section>
      <section>
        <h2>Buying</h2>
        <p>Each listing is a single physical copy. Prices and availability are confirmed when you place the order. The condition score (1–10) is Book Bee&rsquo;s own assessment after inspecting the book. A purchased book is yours to keep once delivered.</p>
      </section>
      <section>
        <h2>Renting</h2>
        <ul>
          <li>You pay a <strong>rental fee</strong> for the stated number of days and a separate <strong>refundable deposit</strong>. The fee is not refundable once the book is delivered; the deposit is.</li>
          <li>The rental period starts on the day of delivery. Request a return pickup from your Library before the due date.</li>
          <li>Return the book in the condition you received it, allowing for normal careful reading. See the <Link href="/legal/refunds" className="underline underline-offset-4">Refunds &amp; rentals policy</Link> for inspections and deductions.</li>
        </ul>
      </section>
      <section>
        <h2>Selling</h2>
        <ul>
          <li>Only list books you own and have the right to sell. No counterfeit, pirated or photocopied books.</li>
          <li>Your photos and description must honestly show the book. Book Bee may adjust the condition score, ask for a price change, or reject a listing.</li>
          <li>Listings are not public until Book Bee approves them. When your book sells or rents, Book Bee keeps the service commission shown when you listed it and pays you the rest.</li>
          <li>If a book fails verification after collection, we return it to you.</li>
        </ul>
      </section>
      <section>
        <h2>Payments</h2>
        <p>Prices are in Indian rupees and include applicable taxes unless shown otherwise. Payment methods are shown at checkout. Pay-on-delivery orders are payable to the Book Bee courier.</p>
      </section>
      <section>
        <h2>Things you must not do</h2>
        <p>Misuse the site, scrape it, interfere with its security, place fake orders, or harass other users or our staff.</p>
      </section>
      <section>
        <h2>Liability</h2>
        <p>We take care to describe every book accurately and to deliver on time, but the service is provided &ldquo;as is&rdquo;. To the extent the law allows, Book Bee&rsquo;s liability for any order is limited to the amount you paid for it. Nothing here limits your rights under the Consumer Protection Act, 2019.</p>
      </section>
      <section>
        <h2>Changes, law and disputes</h2>
        <p>We may update these terms and will show the date of the latest version. These terms are governed by the laws of India, with courts in Vijayawada, Andhra Pradesh having jurisdiction. Questions or complaints: <ContactLine />.</p>
      </section>
    </LegalPage>
  );
}
