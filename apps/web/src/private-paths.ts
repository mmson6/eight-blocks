/**
 * Pages that belong to somebody, and links from our emails: never in a search result (ARCHITECTURE.md, "Being found").
 * The rest of the first words of our addresses are public, and a test compares both lists with the folders of the website.
 */
export const PRIVATE = [
  "account",
  "account-deleted",
  "admin",
  "bag",
  "calendar",
  "checkout",
  "claim",
  "connected",
  "email-back",
  "gallery",
  "gift",
  "hi",
  "join",
  "orders",
  "pickup",
  "prepared",
  "receipt",
  "roaster",
  "sign-everyone-out",
  "signin",
  "stop",
  "stopped",
  "tablet",
] as const;
export const PUBLIC = [
  ".well-known",
  "business",
  "cities",
  "email-logo.png",
  "for-roasteries",
  "help",
  "how-it-works",
  "picture",
  "privacy",
  "refunds",
  "shipping-and-pickup",
  "taste",
  "terms",
] as const;

/** What somebody wrote to us stands below the help pages, and what a business orders below the page that opens an account. */
const PRIVATE_BELOW = ["/help/talk", "/business/"];

export const isPrivate = (pathname: string): boolean =>
  (PRIVATE as readonly string[]).includes(pathname.split("/")[1] ?? "") ||
  PRIVATE_BELOW.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
