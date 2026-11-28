import type { Metadata } from "next";
import { Reveal } from "@/components/Reveal";
import { BeeIllustration } from "@/components/Logo";
import { ButtonLink, PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/data";
import { inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "How it works" };

export default async function HowItWorks() {
  const s = await getSettings();
  const sections = [
    {
      id: "buy",
      tone: "bg-[#fffef9]",
      title: "Buying",
      steps: [
        "Browse verified books. The condition score is Book Bee's own, out of 10.",
        "Add to your bag and check out with a Vijayawada address.",
        "We pack and deliver in 2–3 days. The book is yours to keep.",
        "Once it arrives, rate the seller so the next reader knows what to expect.",
      ],
    },
    {
      id: "deposits",
      tone: "bg-mint",
      title: "Renting, fees and deposits",
      steps: [
        "Each rental shows two separate amounts: the rental fee for the reading period, and a refundable deposit.",
        "Both are paid at checkout. The deposit is held, never counted as a charge.",
        "Your rental period starts on the day of delivery. The due date shows in your Library.",
        "Request a return pickup before the due date. We collect it from your door.",
        "We inspect the book against the condition it left with. No new damage, full deposit back. If there is damage, the deduction and the reason are shown on your rental.",
      ],
    },
    {
      id: "verify",
      tone: "bg-butter/70",
      title: "Selling and verification",
      steps: [
        "Submit photos, details, the condition you'd give it, and your price. Buy, rent, or both.",
        "Your listing waits in Book Bee's verification queue. It is not public yet.",
        "We pick up the book, inspect it, confirm the photos are honest and the price is fair to readers.",
        "Approved books go live. If changes are needed, you'll see exactly why and can edit and resubmit.",
        `When it sells you keep about ${Math.round((1 - s.sellerCommissionRate) * 100)}% of the price. Book Bee's share covers pickup, checks, packaging and delivery.`,
      ],
    },
    {
      id: "delivery",
      tone: "bg-cream",
      title: "Delivery",
      steps: [
        "Book Bee handles every handover. Buyers and sellers never need to coordinate directly.",
        `Delivery is ${inr(s.deliveryFee)}, free on orders over ${inr(s.freeDeliveryOver)}.`,
        "We're starting in Vijayawada and nearby areas, and adding more cities as the shelf grows.",
      ],
    },
  ];

  return (
    <>
      <PageHeader eyebrow="How it works" title="A managed shelf, from your door to theirs.">
        Book Bee sits in the middle of every book that changes hands: checking it, carrying it and looking after the money until everyone&rsquo;s happy.
      </PageHeader>
      <Reveal className="shell space-y-6">
        {sections.map((sec) => (
          <section key={sec.id} id={sec.id} data-reveal className={`scroll-mt-24 rounded-[2.25rem] p-2 ${sec.tone}`}>
            <div className="grid gap-10 rounded-[1.9rem] border-[1.6px] border-dashed border-honey/70 p-8 md:grid-cols-[0.8fr_1.2fr] md:p-12">
              <h2 className="display text-[clamp(2rem,4vw,3.2rem)]">{sec.title}</h2>
              <ol className="space-y-5">
                {sec.steps.map((st, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-honey text-xs font-semibold">{i + 1}</span>
                    <p className="leading-relaxed text-ink-soft">{st}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        ))}
      </Reveal>
      <div className="shell mt-24 flex flex-col items-center text-center">
        <BeeIllustration className="w-28 text-ink/80" />
        <p className="display mt-6 text-4xl">Ready when you are.</p>
        <div className="mt-8 flex gap-3">
          <ButtonLink href="/explore">Find a book</ButtonLink>
          <ButtonLink href="/sell" variant="secondary">
            Sell one
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
