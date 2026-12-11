import type { Metadata } from "next";
import { ContactLine, LegalPage } from "@/components/Legal";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/legal/privacy" } };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="This explains what personal data Book Bee collects, why, who we share it with, and the choices you have. We collect only what we need to run the marketplace and deliver your books, in line with India's Digital Personal Data Protection Act, 2023."
    >
      <section>
        <h2>What we collect</h2>
        <ul>
          <li><strong>Account:</strong> your name, email address, and optionally phone number and area of Vijayawada.</li>
          <li><strong>Delivery:</strong> recipient name, phone and address for each order, so our team can deliver and collect books.</li>
          <li><strong>Orders and rentals:</strong> what you buy, rent or sell, prices, deposits, refunds, and delivery and return status.</li>
          <li><strong>Listings:</strong> photos and details of books you submit, and our verification notes.</li>
          <li><strong>Help and chat:</strong> messages you send to Bee (our assistant) or the support team, and a phone number if you ask us to call you. Guest chats are deleted after 30 days, account chats after 180 days unless they are part of an open request.</li>
          <li><strong>Reviews</strong> you write about sellers, and your reading interests if you choose to share them.</li>
          <li><strong>Technical:</strong> a sign-in cookie to keep you logged in, and server logs (time, page, error codes) to keep the service secure and working.</li>
        </ul>
        <p>We do not sell your data, and we do not use advertising or cross-site tracking cookies.</p>
      </section>
      <section>
        <h2>Why we use it</h2>
        <ul>
          <li>To run your account, process orders, rentals and listings, and deliver and collect books.</li>
          <li>To hold and refund rental deposits, and record inspection results.</li>
          <li>To send updates about your orders, rentals, listings and deposits.</li>
          <li>To prevent fraud and abuse, and to meet legal and tax obligations.</li>
        </ul>
      </section>
      <section>
        <h2>Who we share it with</h2>
        <ul>
          <li><strong>Book Bee delivery staff</strong> see the name, phone and address on the order they are handling.</li>
          <li><strong>Sellers</strong> see that their book sold or was rented. They do not see your address or phone.</li>
          <li><strong>Service providers</strong> who host our database and website (Supabase, Vercel or Render), and, when enabled, our payment and email providers, under contracts that limit their use of your data.</li>
          <li><strong>AI providers</strong> (NVIDIA, Groq or OpenRouter) process your chat messages with Bee to write its replies. Don&rsquo;t share passwords, OTPs or card numbers in the chat.</li>
          <li><strong>Our support team&rsquo;s Telegram alerts</strong> carry your request, name and the number you gave, so someone can call you back quickly.</li>
          <li><strong>Authorities</strong> when the law requires it.</li>
        </ul>
      </section>
      <section>
        <h2>How long we keep it</h2>
        <p>Account data is kept while your account is open. Order, payment and deposit records are kept for as long as Indian tax and accounting law requires (generally 8 years), even if you close your account. Listing photos are deleted when a listing is withdrawn or rejected and not resubmitted.</p>
      </section>
      <section>
        <h2>Your rights</h2>
        <p>You can see and update most of your data from your Profile. Under <strong>Profile → Privacy &amp; your data</strong> you can download a copy of your data at any time, and delete your account yourself: we erase your name, phone, addresses and payout details and switch off sign-in, keeping only the order records the law requires (without your personal details). You can also ask us to access, correct or erase your data, withdraw consent, or nominate someone to act for you, by contacting <ContactLine />. We respond within 30 days. If you&rsquo;re not satisfied, you may complain to the Data Protection Board of India.</p>
      </section>
      <section>
        <h2>Security</h2>
        <p>Data is encrypted in transit. Access is restricted by row-level security, so customers can only see their own orders, and staff access is logged. No system is perfectly secure; if a breach affects you, we will tell you and the Data Protection Board as the law requires.</p>
      </section>
      <section>
        <h2>Children</h2>
        <p>Book Bee is for people aged 18 and over, or younger readers using it with a parent or guardian&rsquo;s consent.</p>
      </section>
    </LegalPage>
  );
}
