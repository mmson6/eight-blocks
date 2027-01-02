// Every address of the website, in one place: for its own pages, for emails and notices, and for the two apps. Whoever makes one by hand is found by
// `scripts/check-addresses.mjs`. So a shop can have an address of its own one day, and every link leads there.

export const paths = {
  home: "/",
  city: (market: string) => `/${market}`,
  /** "We tell you", after somebody has asked for it. */
  told: (market: string, roaster?: string) => withQuery(`/${market}/told`, { roaster }),
  tooFar: (market: string, far: { readonly miles: string; readonly from: string }) =>
    withQuery(`/${market}/too-far`, far),
  /** "Where are you?", once there is a second city (Web 12.11). */
  cities: "/cities",
  coffees: (market: string, filter: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/${market}/coffee`, filter),
  coffee: (market: string, shop: string, coffee: string) => `/${market}/coffee/${shop}/${coffee}`,
  roasters: (market: string, filter: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/${market}/roasters`, filter),
  /** `by`: the short address of the shop that led here, while the shop is on a break. */
  roaster: (
    market: string,
    shop: string,
    came: { readonly by?: string; readonly qr?: "1" | undefined } = {},
  ) => withQuery(`/${market}/roasters/${shop}`, came),
  /** The short address of a shop, behind the square code at its counter. */
  shopCode: (name: string) => `/${name}`,
  concern: (market: string, shop: string) => `/${market}/roasters/${shop}/concern`,
  wrong: (market: string, shop: string, remove?: "yes") =>
    withQuery(`/${market}/roasters/${shop}/wrong`, { remove }),
  area: (market: string, area: string) => `/${market}/near/${area}`,
  /** The picture of a shared link. `roast` makes it another address after each roast. */
  picture: (kind: "coffee" | "roaster" | "area" | "city", what: readonly string[], roast?: string) =>
    withQuery(`/picture/${[kind, ...what].join("/")}`, { r: roast }),
  /** Three questions. The answers of somebody without an account travel in the address. */
  taste: (query: Readonly<Record<string, string | undefined>> = {}) => withQuery("/taste", query),
  tasteResult: (query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery("/taste/result", query),
  search: (market: string, q?: string) => withQuery(`/${market}/search`, { q }),
  bag: "/bag",
  checkout: "/checkout",
  paid: (id: string) => `/checkout/${id}/done`,
  /** The first one of a regular order (Web 12.6). Which coffee and how often stand in the address. */
  checkoutRegular: (query: Readonly<Record<string, string | undefined>>) =>
    withQuery("/checkout/regular", query),
  /** Coffee for somebody else (Web 12.9). Only the coffee stands in the address, never a name. */
  gift: (query: Readonly<Record<string, string | undefined>>) => withQuery("/gift", query),
  checkoutGift: (query: Readonly<Record<string, string | undefined>>) => withQuery("/checkout/gift", query),
  signIn: (next?: string, email?: string) => withQuery("/signin", { next, email }),
  account: "/account",
  addresses: "/account/addresses",
  points: "/account/points",
  /** What somebody has tried (Web 12.8), and their link for friends (12.10). */
  notes: "/account/notes",
  invite: "/account/invite",
  /** `regular`: the regular order that it is for. Saving it leads back there. */
  address: (id?: string, regular?: string) => withQuery("/account/addresses/edit", { id, regular }),
  emails: "/account/emails",
  leaving: "/account/delete",
  left: "/account-deleted",
  orders: "/orders",
  order: (number: string, page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/orders/${number}${page ? `/${page}` : ""}`, query),
  /** A regular order (Web 12.7), and the page where it is changed. */
  regular: (id: string, page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/orders/regular/${id}${page ? `/${page}` : ""}`, query),
  findOrder: "/orders/find",
  stopped: (id: string) => `/stopped/${id}`,
  talk: "/help/talk",
  following: "/account/following",
  how: "/how-it-works",
  forRoasteries: "/for-roasteries",
  calculator: "/for-roasteries/calculator",
  example: "/for-roasteries/example",
  claim: (slug = "", page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/claim${slug ? `/${slug}` : ""}${page ? `/${page}` : ""}`, query),
  help: "/help",
  terms: "/terms",
  privacy: "/privacy",
  refunds: "/refunds",
  shipping: "/shipping-and-pickup",
  /** A page for the team of a shop. */
  shop: (slug: string, page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/roaster/${slug}${page ? `/${page}` : ""}`, query),
  /** Where a shop takes a roast off sale. Each link names the same two, or the form would open with another coffee of that day. */
  stopRoast: (
    slug: string,
    of: { readonly coffee: string | undefined; readonly roasted: string | undefined },
  ) => withQuery(`/roaster/${slug}/problems/stop`, of),
  /** Behind the square code on a new tablet. `shop`: the one whose page they came from. */
  tablet: (code: string, shop?: string) => withQuery(`/tablet/${code}`, { shop }),
  /** Coffee for an office or a café (Web 13.8 to 13.14). Without a company: opening one. */
  business: (company = "", page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/business${company ? `/${company}` : ""}${page ? `/${page}` : ""}`, query),
  // Behind a link that only an email, a notice or a code has. Nobody signs in for it, so the last word is a seal of ours.
  stop: (token: string) => `/stop/${token}`,
  receipt: (token: string) => `/receipt/${token}`,
  pickup: (token: string) => `/pickup/${token}`,
  giftFor: (token: string) => `/gift/${token}`,
  copy: (token: string) => `/account/copy/${token}`,
  emailBack: (token: string) => `/email-back/${token}`,
  signEveryoneOut: (token: string) => `/sign-everyone-out/${token}`,
  join: (link: string) => `/join/${link}`,
  businessJoin: (token: string) => `/business/join/${token}`,
  prepared: (link: string) => `/prepared/${link}`,
  hi: (word: string) => `/hi/${word}`,
  /** Square leads an owner back to it, after a yes or a no. */
  squareConnected: "/connected/square",
  /** One of our own pages. */
  admin: (page = "", query: Readonly<Record<string, string | undefined>> = {}) =>
    withQuery(`/admin${page ? `/${page}` : ""}`, query),
} as const;

export function withQuery(path: string, query: Readonly<Record<string, string | undefined>>): string {
  const words = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value) words.set(name, value);
  const text = words.toString();
  return text ? `${path}?${text}` : path;
}
