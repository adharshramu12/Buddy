# How Book Bee turns visitors into readers

What the storefront does to help a first-time visitor buy, the human reason behind each
choice, and the rules that keep it honest. Measured on the home page in December 2026.

## Books first

| | Before | After |
|---|---|---|
| First book with a price, on a phone | 8.5 screens down | **1.07 screens** |
| First book with a price, on a laptop | 7.6 screens down | **1.13 screens** |
| Home page length, on a phone | 15.4 screens | 12.6 screens |

**Why:** eye-tracking studies (Nielsen Norman Group) show most attention goes to the first
one or two screens. People judge a shop by what's on its shelf, so real covers and prices
now come straight after the hero. How renting and checking work still follows, for those
who want to know.

- **The hero is shorter than the screen** (82% on phones), so the next row peeks in from
  below. A cut-off edge tells people "there's more" without a word.
- **On phones, the shelf scrolls sideways**, with the next card half-visible. It works with
  one thumb, and the cut-off card invites a swipe.
- **Quick shelves** ("Under ₹199", "Rent from ₹49", "Like new", "Exams & study", …):
  a few clear starting points are easier than a long filter list (Hick's law).
- **"Browse the shelf"** instead of "Browse 18 books". A small number reads as a small shop.
  The count comes back by itself at 100+ books (`browseLabel` in `Hero.tsx`).

## Answer the worries before they're asked

Buying second-hand from someone new raises the same four questions: *Is it in good shape?
When will it come? Can I pay safely? What if I just want to read it once?*

- The **hero** answers three of them in one line: checked by hand, cash on delivery, at
  your door in 2–3 days.
- A **trust strip** under the first shelf answers all four.
- **Next to the buy button**: "Arrives by Tue, 15 Dec", "Cash on delivery, UPI or card",
  "Only 1 copy. You get this exact book."

## Price that people understand

- **Cards show ~~₹599~~ ₹349 · 42% off** when the cover price (MRP) is known. Against the
  cover price, our price is clearly a bargain (anchoring).
- **Rent-only cards show "₹399 to buy new"** under the rental fee, so ₹49 reads as the
  smart choice.
- **The hero says "up to X% below the cover price"**, but only once real data supports it
  (at least 20%).

## Scarcity that's true

Every listing is one physical copy, so **"Only 1 copy"** is a fact, not a sales trick. It
replaces "✓ Available", which every listed book was anyway.

## The bag

**"Add ₹450 more and delivery is free"**, with a progress bar and three books that would
close the gap: the cheapest that clear it first. People try harder as a goal gets close
(the goal-gradient effect). It sits under the shopper's own books, not above them. Once
delivery is free, the bag says so.

## Honesty rules (India's dark-pattern guidelines, CCPA 2023)

- Every number shown is real: no invented "12 people are viewing this", no fake countdown timers.
- Nothing is added to the bag without a tap. All charges are shown before checkout.
- The delivery date is the *later* of the 2–3 promised days, so it's a promise we keep.
- Cover prices are the publisher's printed price. The sample books' cover prices in
  `seed.json` and migration `1200` are typical Indian paperback prices; change them if a
  copy's printed price differs.

## To see the savings on the live site

1. Run migrations up to `20261211001000_dynamic_pricing.sql` (it adds the cover-price column).
2. Run `20261211001200_sample_cover_prices.sql`.
3. New listings need a cover price when sellers submit them, so savings show from then on.
