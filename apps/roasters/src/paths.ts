import type { Href } from "expo-router";

// Every address of this app. Where a page stands on a tablet is in where.ts.

const at = (path: string): Href => path as Href;
const q = (path: string, query: Readonly<Record<string, string | number | null | undefined>>): Href => {
  const all = Object.entries(query).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return at(all.length === 0 ? path : `${path}?${new URLSearchParams(all.map(([k, v]) => [k, String(v)]))}`);
};
const e = encodeURIComponent;

/** The pages behind the name of the shop (settings/shop.tsx). */
export type PageOfShop =
  | "pause"
  | "days-off"
  | "pickup"
  | "team"
  | "tablets"
  | "alerts"
  | "help"
  | "printers"
  | "review"
  | "sign-out"
  | "me"
  | "qr";

export const paths = {
  today: at("/"),
  orders: at("/orders"),
  /** The boxes in the list of orders. */
  ship: at("/orders?show=ship"),
  shelf: at("/orders?show=shelf"),
  roast: at("/roast"),
  coffees: at("/coffees"),
  numbers: at("/numbers"),

  start: at("/start"),
  startEmail: (email: string) => q("/start/email", { email }),
  startCode: at("/start/code"),
  which: at("/start/which"),
  none: at("/start/none"),
  /** `link`: the long word at the end of the address in an invite. */
  invited: (link: string) => q("/start/invited", { link }),
  tellMe: at("/start/tell-me"),
  /** The same on a phone of the shop: what it says to whoever is on the shift. */
  tellTheShift: at("/start/tell-me?of=shop"),
  /** This shop is not theirs anymore, or somebody has signed this device out. */
  gone: at("/start/gone"),
  pair: at("/start/pair"),
  place: at("/start/place"),
  ring: at("/start/ring"),

  writeToUs: at("/write-to-us"),
  /** What others have written and the app contains. `n`: the words of one license. */
  licenses: (n?: number) => q("/licenses", { n }),

  notices: at("/notices"),
  me: at("/me"),
  thisTablet: at("/this-tablet"),

  scan: at("/scan"),
  code: at("/code"),
  /** The camera sees nothing: nobody has allowed it, or the iPad keeps it beside another app. */
  codeBecause: (why: "off" | "beside") => q("/code", { why }),
  /** The shop asks for the code each time, and they have none: a photo ID with this name does as well. */
  photoId: (...numbers: readonly string[]) =>
    q(numbers.length > 1 ? `/both/${numbers.map(e).join("+")}` : `/order/${e(numbers[0] ?? "")}`, {
      id: "1",
    }),
  /** The code of one of these orders, where the shop wants it each time. */
  codeFor: (...numbers: readonly string[]) => q("/code", { number: numbers.join(",") }),
  find: at("/find"),
  notHere: (code: string, number?: string) => q("/not-here", { code, number }),
  order: (number: string) => at(`/order/${e(number)}`),
  /** Everything about it: what was paid, and what happened. */
  orderMore: (number: string) => at(`/order/${e(number)}?more=1`),
  /** They are here, and nobody can find the bag: where it should be, and who was there before. */
  lookFor: (number: string) => at(`/look-for/${e(number)}`),
  /** "Here it is": straight to the button. */
  orderFound: (number: string) => at(`/order/${e(number)}?found=1`),
  /** Their code is right: it was read from their phone, or typed. */
  orderShown: (number: string, code: string, proof: "code" | "qr") =>
    q(`/order/${e(number)}`, { code, proof }),
  write: (number: string) => at(`/write/${e(number)}`),
  /** `is`: "none", if it is known already that there is no other bag. */
  wrongBag: (number: string, is?: "none") => q("/wrong-bag", { number, is }),
  whichOne: (first: string) => at(`/which-one/${e(first)}`),
  cannotMake: (number: string) => q("/cannot-make", { number }),
  both: (numbers: readonly string[]) => at(`/both/${numbers.map(e).join("+")}`),
  /** They have shown the code of one of them, and the others are theirs, too. */
  bothShown: (numbers: readonly string[], code: string, proof: "code" | "qr") =>
    q(`/both/${numbers.map(e).join("+")}`, { code, proof }),
  box: (number: string) => at(`/box/${e(number)}`),
  /** The card that goes into the box of a gift. */
  cards: (number: string) => q("/web", { to: `/cards?order=${number}` }),
  labels: (numbers: readonly string[]) => q("/labels", { numbers: numbers.join(",") }),
  business: (number: string) => at(`/business/${e(number)}`),
  /** The bars on the label of a box for a café. */
  parcel: (number: string) => q("/parcel", { number }),
  closing: at("/closing"),
  shelfReady: at("/shelf-ready"),
  otherHours: (day?: string, open?: string) => q("/other-hours", { day, as: open }),

  roastDay: (on: string) => q("/roast", { on }),
  roastCoffee: (on: string, coffee: string) => at(`/roast-coffee/${on}/${coffee}`),
  weigh: (on: string, coffee: string, batch: number) => q("/weigh", { on, coffee, batch }),
  /** Without a coffee: another one, for bags of their own. */
  amounts: (on: string, coffee?: string) => q("/amounts", { on, coffee }),
  /** It lost too much: before it is saved, somebody says why. */
  lost: (o: {
    readonly on: string;
    readonly coffee: string;
    readonly batch: number;
    readonly green: number;
    readonly out: number;
  }) => q("/lost", o),
  short: (on: string, coffee: string) => at(`/short/${on}/${coffee}`),
  allRoasted: (on: string) => q("/all-roasted", { on }),
  /** Of today, or the next one. */
  allRoastedNow: at("/all-roasted"),
  cannotRoast: (on: string, coffee: string) => q("/cannot-roast", { on, coffee }),
  roasted: (on: string) => at(`/roasted/${on}`),
  pack: (on: string) => at(`/pack/${on}`),
  /** `items`: only the bags of these lines. `plain`: without a name, because somebody else buys them now. */
  stickers: (o: {
    readonly on?: string;
    readonly order?: string;
    readonly items?: string;
    readonly plain?: "1";
  }) => q("/stickers", o),
  roastDays: at("/roast-days"),
  moveRoast: (on: string) => q("/move-roast", { on }),
  roastLog: at("/roast-log"),
  batch: (id: string) => at(`/batch/${id}`),
  stopBatch: (coffee: string, on: string) => q("/stop-batch", { coffee, on }),
  stopped: (id: string) => at(`/stopped/${id}`),

  coffee: (id: string) => at(`/coffee/${id}`),
  soldOut: (id: string) => q("/sold-out", { id }),
  /** From outside of the app: it asks which one. */
  soldOutWhich: at("/sold-out"),
  readyBags: (id: string) => q("/ready-bags", { id }),
  /** `size`: somebody tapped this one. */
  price: (id: string, size?: string) => q(`/price/${id}`, { size }),
  photo: (id: string) => at(`/photo/${id}`),
  details: (id: string) => at(`/details/${id}`),
  newCoffee: at("/new-coffee"),
  green: at("/green"),
  count: at("/count"),
  arrived: at("/arrived"),
  arrivedLot: (lot: string) => q("/arrived", { lot }),

  week: (of?: string) => q("/week", { of }),
  thing: (n: number, of?: string) => q("/thing", { n, of }),
  sales: at("/sales"),
  bags: at("/bags"),
  missing: (what?: string, week?: string) => q("/missing", { what, week }),
  receipt: (id?: string) => q("/receipt", { id }),
  costs: (month?: string) => q("/costs", { month }),
  payouts: at("/payouts"),
  payout: (id: string) => at(`/payout/${id}`),
  ahead: at("/ahead"),

  problems: at("/problems"),
  problem: (id: string) => at(`/problem/${id}`),
  disagree: (id: string) => q("/disagree", { id }),
  addProblem: at("/add-problem"),
  pattern: at("/pattern"),

  shop: at("/shop"),
  shopAt: (page: PageOfShop) => at(`/shop/${page}`),
  /** Help, with one answer open. */
  helpWith: (about: "internet") => q("/shop/help", { about }),
  /** When the shop is open, for some days of the week at once: "2,3,4". */
  hours: (days: string) => q("/hours", { days }),
  invite: at("/invite"),
  addTablet: at("/add-tablet"),
  /** Its code was read already. */
  addTabletWith: (code: string) => q("/add-tablet", { code }),
  itsMe: at("/its-me"),
  /** A page of this shop on the website, inside this app: "/payouts". */
  web: (to: string) => q("/web", { to }),
  /** Any other page of our website: "/help". Everybody can read it. */
  ours: (to: string) => q("/web", { ours: to }),
} as const;
