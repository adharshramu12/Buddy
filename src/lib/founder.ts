import portrait from "@/assets/founder/keerthana.png";

/**
 * Everything the site says about the founder, in one place.
 * Edit the words here; the home page section and /about both read from this file.
 */
export const FOUNDER = {
  name: "Keerthana",
  role: "Founder, Book Bee",
  city: "Vijayawada",
  portrait,
  portraitAlt: "Keerthana, founder of Book Bee",
  /** The one line people remember. Shown large on the home page and /about. */
  quote: "The price of a book should never decide the course of a life.",
  /** Short note under the quote on the home page. */
  note:
    "Every semester, bright students in this city face the same quiet trade-off: the book they need, or the money they don’t have. I built Book Bee to end that choice. We verify every copy, price it with integrity and bring it to your door, so the only thing you need to bring is the will to learn.",
  /** The longer letter on /about, one paragraph per entry. */
  letter: [
    "Every year, the same thing happens. Students buy new textbooks at full price, use them for a semester, and stack them in a corner. Next year, someone a few streets away buys the very same books, new, at full price again.",
    "The old way of passing books on didn’t help much. You never knew what condition a copy was really in, prices were whatever the seller felt like, and you had to meet a stranger to collect it.",
    "Book Bee fixes the parts that made people give up. Every listing is checked by our team before it goes live. Prices are checked against the book’s condition and original price. We pick up, pack and deliver, and rentals come with a refundable deposit so owners can lend without worry.",
    "Buy, rent or sell: it all happens in one place, and you never have to share your number with a stranger. This isn’t just a marketplace. It’s a promise that in this city, no one gives up on learning because of what a book costs. I intend to keep it.",
  ],
} as const;
