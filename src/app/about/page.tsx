import type { Metadata } from "next";
import { Reveal } from "@/components/Reveal";
import { BeeIllustration } from "@/components/Logo";
import { ButtonLink } from "@/components/ui";
import { FounderPortrait } from "@/components/founder/FounderPortrait";
import { FOUNDER, MISSION } from "@/lib/founder";
import { getListings } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Our story",
  description: `Book Bee is a startup founded by ${FOUNDER.name} in ${FOUNDER.city}: buy, rent and sell verified pre-loved books of every kind, fairly priced and delivered to your door.`,
  alternates: { canonical: "/about" },
};

const PROMISES: [string, string][] = [
  ["Checked before it’s listed", "Our team reviews every book’s photos, condition and price before anyone can buy or rent it. If it isn’t right, it doesn’t go live."],
  ["Fair, open prices", "Prices are checked against the book’s condition and original price, so nothing is overpriced and you always see what you pay for."],
  ["Door to door", "We pick books up from sellers, pack them with care, deliver them, and collect rentals when they’re due back."],
  ["Rent without worry", "Every rental has a refundable deposit, kept separate from the rental fee. Owners are protected; readers get it back on return."],
  ["Your number stays yours", "Buyers and sellers never see each other’s phone or address. Book Bee handles every step in between."],
];

const FOR_WHO: [string, string][] = [
  ["Readers of every genre", "Thrillers, romance, fantasy, literary fiction, poetry. Rent the book everyone is talking about for a fortnight, or buy it to keep, without paying new-book prices."],
  ["Curious minds", "Biographies, history, business, self-help and science: the non-fiction that changes how you think, at a price that lets you read more of it."],
  ["Parents and young readers", "Children outgrow books faster than shoes. Pass the old favourites on and find the next ones, checked and clean."],
  ["Students and learners", "Textbooks, exam guides and reference books for a fraction of the cover price, and an easy way to sell them on when the course is done."],
  ["Anyone with a full shelf", "Every book you’ve finished can earn you money and find its next reader. We collect it from your door."],
];

export default async function About() {
  const books = await getListings({}, 5000).catch(() => []);
  const shelves = new Set(books.map((b) => b.categoryGroup).filter(Boolean)).size;
  const rentable = books.filter((b) => b.mode !== "buy").length;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    url: `${SITE_URL}/about`,
    mainEntity: {
      "@type": "Organization",
      name: "Book Bee",
      url: SITE_URL,
      areaServed: FOUNDER.city,
      founder: { "@type": "Person", name: FOUNDER.name, jobTitle: "Founder" },
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* ------------------------------------------------ opening */}
      <section className="relative overflow-hidden pb-24 pt-28 md:pb-32 md:pt-32">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-butter/70 via-paper to-paper" />
        <div aria-hidden className="honeycomb pointer-events-none absolute -right-10 top-0 h-[60vh] w-[45vw] [mask-image:radial-gradient(closest-side,black,transparent)]" />
        <div className="shell relative grid items-center gap-16 lg:grid-cols-[1.1fr_0.9fr] lg:gap-24">
          <div>
            <p className="eyebrow mb-6">Our story</p>
            <h1 className="display text-[clamp(2.8rem,min(6.6vw,11vh),6rem)]">
              Books should keep <span className="italic text-honey-deep">moving.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[1.1rem] lg:mt-[min(2rem,3vh)] leading-relaxed text-ink-soft">
              Book Bee is a startup building a better way to pass books on. Fiction, non-fiction, children&rsquo;s books, textbooks and everything
              in between: bought, rented and sold in one place, every copy checked by hand, fairly priced and carried door to door. Founded by{" "}
              {FOUNDER.name} in {FOUNDER.city}.
            </p>
            <div className="mt-8 flex flex-wrap gap-3 lg:mt-[min(2.5rem,4vh)]">
              <ButtonLink href="/explore">Find a book</ButtonLink>
              <ButtonLink href="/sell" variant="secondary">
                Sell your books
              </ButtonLink>
            </div>
          </div>
          <div className="px-6 sm:px-12 lg:px-0">
            <FounderPortrait priority sizes="(min-width: 1024px) 28rem, 85vw" />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ letter */}
      <section aria-labelledby="letter-title" className="shell py-20 md:py-28">
        <div className="mx-auto max-w-3xl">
          <p className="eyebrow mb-6">A letter from {FOUNDER.name}</p>
          <h2 id="letter-title" className="display text-[clamp(2.1rem,4.4vw,3.6rem)] leading-[1.05]">
            <span aria-hidden className="mr-1 text-honey-deep">&ldquo;</span>
            {FOUNDER.quote}
            <span aria-hidden className="text-honey-deep">&rdquo;</span>
          </h2>
          <Reveal className="mt-12 space-y-6 text-[1.1rem] leading-[1.8] text-ink-soft">
            {FOUNDER.letter.map((p) => (
              <p key={p.slice(0, 24)} data-reveal>
                {p}
              </p>
            ))}
          </Reveal>
          <div className="mt-12 border-t border-dashed border-honey/70 pt-8">
            <p className="font-serif text-[2.8rem] italic leading-none text-honey-deep">{FOUNDER.name}</p>
            <p className="mt-3 text-sm text-ink-soft">
              {FOUNDER.role} · {FOUNDER.city}
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ mission */}
      <section aria-labelledby="mission-title" className="bg-ink py-24 text-paper md:py-32">
        <div className="shell grid gap-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <p className="eyebrow mb-5 !text-honey">Our mission</p>
            <h2 id="mission-title" className="display text-[clamp(2.6rem,6vw,5.2rem)]">
              {MISSION.statement[0]} <span className="italic text-honey">{MISSION.statement[1]}</span>
            </h2>
            <p className="mt-8 max-w-xl text-[1.1rem] leading-relaxed text-paper/75">{MISSION.how}</p>
            <p className="mt-3 max-w-xl text-[1.1rem] leading-relaxed text-paper/75">{MISSION.where}</p>
          </div>
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-[1.75rem] border border-dashed border-honey/40 bg-honey/20">
            {[
              [books.length, "verified books live"],
              [shelves, "shelves, from fiction to education"],
              [rentable, "books you can rent today"],
            ].map(([n, label]) => (
              <div key={label} className="bg-ink px-4 py-7 sm:px-6">
                <dt className="sr-only">{label}</dt>
                <dd>
                  <span className="display block text-[clamp(2.2rem,4vw,3.4rem)] text-honey tabular-nums">{n}</span>
                  <span className="mt-2 block text-sm leading-snug text-paper/70">{label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ------------------------------------------------ promises */}
      <section className="gingham-mint py-24 md:py-32">
        <div className="shell">
          <p className="eyebrow mb-4">What we promise</p>
          <h2 className="display mb-14 max-w-2xl text-[clamp(2.2rem,4.6vw,3.8rem)]">Trust, built into every step.</h2>
          <Reveal className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PROMISES.map(([t, d], i) => (
              <div key={t} data-reveal className="rounded-[1.75rem] border-[1.6px] border-dashed border-honey-deep/40 bg-[#fffef9]/95 p-7">
                <span className="display text-3xl text-honey-deep">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-4 text-xl font-medium">{t}</h3>
                <p className="mt-2 leading-relaxed text-ink-soft">{d}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ who it's for */}
      <section className="shell py-24 md:py-32">
        <div className="grid gap-14 md:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow mb-4">Who it&rsquo;s for</p>
            <h2 className="display text-[clamp(2.2rem,4.6vw,3.8rem)]">For everyone who reads.</h2>
          </div>
          <Reveal className="divide-y divide-line border-y border-line">
            {FOR_WHO.map(([t, d]) => (
              <div key={t} data-reveal className="py-8">
                <h3 className="text-xl font-medium">{t}</h3>
                <p className="mt-2 max-w-lg leading-relaxed text-ink-soft">{d}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ close */}
      <section className="shell pb-24">
        <div className="relative overflow-hidden rounded-[2.5rem] bg-honey p-2">
          <div className="relative overflow-hidden rounded-[2.2rem] border-[1.6px] border-dashed border-ink/25 px-8 py-16 md:px-16 md:py-20">
            <div className="relative max-w-xl">
              <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">Pass one on.</h2>
              <p className="mt-5 max-w-md text-[1.05rem] leading-relaxed text-ink/75">
                Find your next read for less, or list the books you&rsquo;ve finished. We&rsquo;ll take it from there.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href="/explore">Browse books</ButtonLink>
                <ButtonLink href="/sell" variant="secondary">
                  List a book
                </ButtonLink>
              </div>
            </div>
            <BeeIllustration className="pointer-events-none absolute -bottom-6 right-10 hidden w-52 -rotate-12 text-ink/80 md:block" />
          </div>
        </div>
      </section>
    </>
  );
}
