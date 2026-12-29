/**
 * The first word of every address that is ours: eightblocks.market/help, /orders, /chicago/... A shop never
 * gets one of them as its short address. A short address is printed and can never be taken back, so the
 * list also holds words that we may want one day. The database has the same list
 * (`roastery_link_name_is_free`), and a test compares the two.
 */
export const OUR_PATHS = [
  "about",
  "account",
  "admin",
  "api",
  "app",
  "bag",
  "blog",
  "business",
  "calendar",
  "careers",
  "cart",
  "checkout",
  "cities",
  "city",
  "claim",
  "claims",
  "coffee",
  "coffees",
  "connected",
  "contact",
  "events",
  "faq",
  "files",
  "gallery",
  "gift",
  "gifts",
  "guide",
  "guides",
  "hello",
  "help",
  "eightblocks",
  "hi",
  "home",
  "image",
  "images",
  "jobs",
  "join",
  "learn",
  "legal",
  "login",
  "mail",
  "map",
  "market",
  "markets",
  "new",
  "news",
  "offers",
  "office",
  "order",
  "orders",
  "out",
  "partners",
  "pay",
  "pickup",
  "picture",
  "pictures",
  "points",
  "prepared",
  "press",
  "privacy",
  "quiz",
  "receipt",
  "refunds",
  "rewards",
  "roast",
  "roaster",
  "roasters",
  "roasts",
  "robots",
  "search",
  "security",
  "settings",
  "shipping",
  "shop",
  "signin",
  "signup",
  "sitemap",
  "start",
  "static",
  "status",
  "stop",
  "stopped",
  "stories",
  "subscribe",
  "support",
  "tablet",
  "taste",
  "team",
  "terms",
  "test",
  "today",
  "track",
  "welcome",
  "wholesale",
  "www",
] as const;

const SAYS_NOTHING = new Set(
  "the and a of coffee coffees cafe roaster roasters roastery roasting works co company llc inc".split(" "),
);
const LONGEST = 30;

const wordsOf = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’']/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * eightblocks.market/bluedoor: the address on counter cards, bags and Instagram (Web 8.9). Whoever comes
 * through it is the shop's own customer. This is our suggestion. The owner says yes or types another
 * one, once, and it stays the same when the shop changes its name, because it is printed. It is never the name of a town alone: the address
 * of that town may be ours one day.
 */
export function linkNameFor(name: string, city: string, isTaken: (linkName: string) => boolean): string {
  const all = wordsOf(name);
  const short = all.filter((word) => !SAYS_NOTHING.has(word)).join("");
  const long = all.join("");
  const town = wordsOf(city).join("");
  const inCity = `${short || long || "roaster"}${town}`;
  const free = (candidate: string) =>
    candidate.length >= 3 &&
    candidate.length <= LONGEST &&
    candidate !== town &&
    !(OUR_PATHS as readonly string[]).includes(candidate) &&
    !isTaken(candidate);
  for (const candidate of [short, long, inCity]) if (free(candidate)) return candidate;
  for (let i = 2; ; i++) {
    const candidate = `${inCity.slice(0, LONGEST - 4)}${i}`;
    if (free(candidate)) return candidate;
  }
}
