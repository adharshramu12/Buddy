# Dynamic pricing

Book Bee suggests a fair price for every copy, and checks it again at verification.

## Turn it on

Run `supabase/migrations/20261211001000_dynamic_pricing.sql` in Supabase → SQL Editor (it is also at the end of
`supabase/setup-all.sql`). The last line should show `column_ok = 1` and `functions_ok = 4`.

Until you do, selling keeps working exactly as before: the cover price isn't saved and demand shows as "steady".

## How the price guide works

`fair price = cover price (MRP) × condition share × demand`, worked out in `src/lib/price-guide.ts`.

| Condition | Share of cover price |
| --- | --- |
| 10/10 | 65% |
| 8/10 | 55% |
| 6/10 | 45% |
| 4/10 | 34% |
| 2/10 | 22% |

- **Demand** comes from Book Bee's own data (`price_signals()`): readers with the book in their cart, copies sold or rented
  in the last 90 days, and how many other copies are listed. High demand +15%, rising +7%, plenty of copies −10%.
  Counts only, never who.
- **Market**: once a category has 5+ sales with a cover price, the guide leans 30% towards what those books really sold for.
- **Caps**: a used copy is never suggested above 80% of the cover price, and no price may exceed the cover price (the
  database enforces this).
- **Rent**: about 7% of the cover price for 14 days, growing more slowly for longer loans. Deposit ≈ the sale price,
  rounded up to ₹50.
- Prices are shown as friendly numbers (₹279, ₹149).

## Where it shows

- **Sell a book → Pricing**: cover price field, the guide with "Use these prices", and a fair / too high note under each price.
- **Admin → Verification**: a price check at the condition *you* set, with the guide range and a one-click note for the seller.
- **Book page**: the cover price struck through and "Save X%".
- **Admin → House stock** and **Edit and resubmit**: the same guide.

To tune the numbers, edit `CONDITION_SHARE`, `demandOf()` or `MAX_SHARE` in `src/lib/price-guide.ts`; the tests in
`src/lib/price-guide.test.ts` describe the intended behaviour.
