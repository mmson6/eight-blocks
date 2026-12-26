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
  "email-back",
  "gift",
  "hi",
  "join",
  "orders",
  "prepared",
  "receipt",
  "roaster",
  "sign-everyone-out",
  "signin",
  "stop",
  "stopped",
] as const;
export const PUBLIC = [
  "cities",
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

/** What somebody wrote to us stands below the help pages. */
const PRIVATE_BELOW = ["/help/talk"];

export const isPrivate = (pathname: string): boolean =>
  (PRIVATE as readonly string[]).includes(pathname.split("/")[1] ?? "") ||
  PRIVATE_BELOW.some((p) => pathname === p || pathname.startsWith(`${p}/`));
