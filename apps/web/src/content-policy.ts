// What a page of ours may load, and from where (Content-Security-Policy). If somebody ever gets a script into a page, it
// does not run: it does not know the word of this answer, which is another one every time (docs/ARCHITECTURE.md, "Headers").

/** Tells the page the word of this answer, for the one script that we write into it ourselves (browser/early-script.ts). */
export const NONCE_HEADER = "x-nonce";

/** Card fields, the bank form and the window of a bank are frames of Stripe. https://docs.stripe.com/security/guide */
const STRIPE = ["https://js.stripe.com", "https://*.js.stripe.com", "https://connect-js.stripe.com"];
const LINK = ["https://link.com", "https://*.link.com"];

export function contentPolicy(nonce: string, isDevelopment: boolean): string {
  const rules: Readonly<Record<string, readonly string[]>> = {
    "default-src": ["'self'"],
    // Our own scripts carry the word, and may load others: Stripe's, on pages with a card. A browser that does not know
    // `strict-dynamic` goes by the addresses.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...STRIPE,
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    // React writes sizes and colors into the page itself. A style can run nothing.
    "style-src": ["'self'", "'unsafe-inline'"],
    // Photos lie at our file storage, the map at whoever draws it.
    "img-src": ["'self'", "blob:", "data:", "https:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", "https://api.stripe.com", ...LINK, ...(isDevelopment ? ["ws:"] : [])],
    "frame-src": [...STRIPE, "https://hooks.stripe.com", ...LINK],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(rules)
    .map(([name, from]) => `${name} ${from.join(" ")}`)
    .join("; ");
}
