import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Cover } from "@/components/Cover";
import { ResubmitForm } from "@/components/sell/ResubmitForm";
import { ButtonLink, PageHeader, StatusPill, SupabaseNotice } from "@/components/ui";
import { PlusIcon } from "@/components/Icons";
import { getSettings, rowToListing } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";
import { fmtDate, inr } from "@/lib/pricing";

export const metadata: Metadata = { title: "My listings" };

const NEXT_STEP: Record<string, string> = {
  pending_verification: "Book Bee will contact you to schedule a pickup, then inspect the copy.",
  submitted: "Waiting to enter the verification queue.",
  draft: "Not submitted yet.",
  available: "Live and visible to readers.",
  reserved: "Someone has ordered it. We'll handle the handover.",
  rented: "Out with a reader. It comes back to the shelf after inspection.",
  sold: "Sold. Your payout is being processed.",
  approved: "Approved. Going live shortly.",
  unavailable: "Hidden from the shelf.",
};

export default async function MyListings({ searchParams }: PageProps<"/sell/listings">) {
  const submitted = (await searchParams).submitted;
  const { supabase, user } = await getSessionUser();
  if (!supabase)
    return (
      <div className="shell pt-40">
        <SupabaseNotice what="Your listings" />
      </div>
    );
  if (!user) redirect("/login?next=/sell/listings");

  const [{ data }, settings] = await Promise.all([
    supabase.from("listing_cards").select("*").eq("seller_id", user.id).order("created_at", { ascending: false }),
    getSettings(),
  ]);
  const listings = (data ?? []).map(rowToListing);
  const live = listings.filter((l) => l.status === "available").length;
  const queued = listings.filter((l) => l.status === "pending_verification").length;

  return (
    <>
      <PageHeader eyebrow="Selling" title="Your listings.">
        {listings.length ? `${live} live · ${queued} being verified` : "Nothing listed yet."}
      </PageHeader>
      <div className="shell">
        {submitted && (
          <div className="mb-10 rounded-3xl bg-butter/60 p-6">
            <p className="font-medium">Submitted. Thank you!</p>
            <p className="mt-1 text-sm text-ink-soft">It&rsquo;s in the verification queue, not public yet. We&rsquo;ll notify you at each step.</p>
          </div>
        )}

        <div className="mb-8 flex flex-wrap justify-end gap-2">
          <ButtonLink href="/sell/earnings" variant="secondary">
            Earnings
          </ButtonLink>
          <ButtonLink href="/sell/new">
            <PlusIcon width={16} height={16} /> New listing
          </ButtonLink>
        </div>

        {listings.length === 0 ? (
          <div className="dashed rounded-3xl py-24 text-center">
            <p className="display text-3xl">Your shelf is waiting.</p>
            <p className="mt-3 text-ink-soft">List your first book in a few minutes.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {listings.map((l) => (
              <li key={l.id} className="flex gap-5 py-7">
                <div className="w-20 shrink-0">
                  <Cover id={l.id} title={l.title} author={l.author} photo={l.photos[0]} size="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {l.status === "available" ? (
                          <Link href={`/books/${l.id}`} className="hover:underline">
                            {l.title}
                          </Link>
                        ) : (
                          l.title
                        )}
                      </p>
                      <p className="text-sm text-mute">
                        {l.author} · listed {fmtDate(l.createdAt)}
                      </p>
                    </div>
                    <StatusPill status={l.status} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
                    {l.price !== null && (
                      <span>
                        Sell {inr(l.price)} <span className="text-mute">→ you get ≈ {inr(l.price * (1 - settings.sellerCommissionRate))}</span>
                      </span>
                    )}
                    {l.rentalFee !== null && (
                      <span>
                        Rent {inr(l.rentalFee)}/{l.rentalDays}d · deposit {inr(l.deposit)}
                      </span>
                    )}
                    <span>
                      Condition {l.sellerCondition}/10{l.verifiedCondition ? ` · verified ${l.verifiedCondition}/10` : ""}
                    </span>
                  </div>
                  {l.status === "rejected" ? (
                    <div className="mt-4 rounded-2xl bg-rust/10 p-4 text-sm">
                      <p className="font-medium text-rust">What to change</p>
                      <p className="mt-1 text-ink-soft">{l.rejectionReason ?? "See the notes from the verification team."}</p>
                      <div className="mt-3">
                        <ResubmitForm l={l} commission={settings.sellerCommissionRate} />
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-mute">{NEXT_STEP[l.status]}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
