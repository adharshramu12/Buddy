import portrait from "@/assets/founder/keerthana.png";

/**
 * Everything the site says about the founder and the company's mission, in one place.
 * Edit the words here; the home page section and /about both read from this file.
 */
export const FOUNDER = {
  name: "Keerthana",
  role: "Founder, Book Bee",
  city: "Vijayawada",
  portrait,
  portraitAlt: "Keerthana, founder of Book Bee",
  /** The one line people remember. Shown large on the home page and /about. */
  quote: "Every book deserves more than one reader. I’m building the company that makes sure it finds them.",
  /** Short note under the quote on the home page. */
  note:
    "Novels finished in a weekend. Children’s books outgrown in a year. Cookbooks, biographies, business books, last year’s exam guides. Every home has shelves of stories that were read once and never opened again. Book Bee sets them moving again: every copy verified, fairly priced and delivered to your door.",
  /** The longer letter on /about, one paragraph per entry. */
  letter: [
    "Walk into almost any home and you’ll find them: shelves of books read once and never opened again. The thriller someone couldn’t put down, the picture books a child has outgrown, the cookbook that taught one recipe, the textbooks from a finished course. Meanwhile, a few streets away, someone is about to pay full price for the very same copy.",
    "Passing books on should be the easiest thing in the world. It wasn’t. You never knew the real condition of a used copy, prices were guesswork, and you had to meet a stranger to collect it. So most people simply didn’t bother.",
    "Book Bee exists to remove every one of those reasons. Our team checks every listing before it goes live. Prices are checked against each book’s condition and original price. We pick up, pack and deliver, and every rental carries a refundable deposit so owners can lend with confidence.",
    "Buy, rent or sell, all in one place, and you never share your number with a stranger. We are not a classifieds page. We are a company that takes responsibility for every book that moves through it, from the shelf it leaves to the hands it reaches. We started in Vijayawada. We are building for every bookshelf in India.",
  ],
} as const;

/** The company in a few lines, shown as the mission band on /about. */
export const MISSION = {
  /** Shown large; the second part is set in gold italic. */
  statement: ["Make every book easy to", "pass on."],
  how: "A managed marketplace: we verify every book, price it fairly and handle delivery, returns and payments end to end.",
  where: "Live in Vijayawada. Built to grow city by city.",
} as const;
