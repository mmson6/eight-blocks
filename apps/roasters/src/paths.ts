import type { Href } from "expo-router";

// Every address of this app. Where a page stands on a tablet is in where.ts.

const at = (path: string): Href => path as Href;
const q = (path: string, query: Readonly<Record<string, string | number | null | undefined>>): Href => {
  const all = Object.entries(query).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return at(all.length === 0 ? path : `${path}?${new URLSearchParams(all.map(([k, v]) => [k, String(v)]))}`);
};
const e = encodeURIComponent;

export const paths = {
  today: at("/"),
  orders: at("/orders"),
  /** The boxes in the list of orders. */
  ship: at("/orders?show=ship"),
  roast: at("/roast"),
  coffees: at("/coffees"),
  numbers: at("/numbers"),

  start: at("/start"),
  startEmail: (email: string) => q("/start/email", { email }),
  which: at("/start/which"),
  none: at("/start/none"),
  invited: (id: string) => q("/start/invited", { id }),
  tellMe: at("/start/tell-me"),
  pair: at("/start/pair"),
  place: at("/start/place"),
  ring: at("/start/ring"),

  notices: at("/notices"),
  me: at("/me"),
  thisTablet: at("/this-tablet"),

  scan: at("/scan"),
  code: at("/code"),
  find: at("/find"),
  notHere: (code: string, number?: string) => q("/not-here", { code, number }),
  order: (number: string) => at(`/order/${e(number)}`),
  write: (number: string) => at(`/write/${e(number)}`),
  wrongBag: (number: string) => q("/wrong-bag", { number }),
  cannotMake: (number: string) => q("/cannot-make", { number }),
  both: (numbers: readonly string[]) => at(`/both/${numbers.map(e).join("+")}`),
  box: (number: string) => at(`/box/${e(number)}`),
  labels: (numbers: readonly string[]) => q("/labels", { numbers: numbers.join(",") }),
  business: (number: string) => at(`/business/${e(number)}`),
  closing: at("/closing"),
  shelfReady: at("/shelf-ready"),
  otherHours: (day?: string, open?: string) => q("/other-hours", { day, as: open }),

  roastDay: (on: string) => q("/roast", { on }),
  roastCoffee: (on: string, coffee: string) => at(`/roast-coffee/${on}/${coffee}`),
  weigh: (on: string, coffee: string, batch: number) => q("/weigh", { on, coffee, batch }),
  amounts: (on: string, coffee: string) => q("/amounts", { on, coffee }),
  lost: (id: string) => q("/lost", { id }),
  short: (on: string, coffee: string) => at(`/short/${on}/${coffee}`),
  allRoasted: (on: string) => q("/all-roasted", { on }),
  roasted: (on: string) => at(`/roasted/${on}`),
  pack: (on: string) => at(`/pack/${on}`),
  stickers: (o: { readonly on?: string; readonly order?: string }) => q("/stickers", o),
  roastDays: at("/roast-days"),
  moveRoast: (on: string) => q("/move-roast", { on }),
  roastLog: at("/roast-log"),
  batch: (id: string) => at(`/batch/${id}`),
  stopBatch: (coffee: string, on: string) => q("/stop-batch", { coffee, on }),
  stopped: (id: string) => at(`/stopped/${id}`),

  coffee: (id: string) => at(`/coffee/${id}`),
  soldOut: (id: string) => q("/sold-out", { id }),
  readyBags: (id: string) => q("/ready-bags", { id }),
  price: (id: string) => at(`/price/${id}`),
  photo: (id: string) => at(`/photo/${id}`),
  details: (id: string) => at(`/details/${id}`),
  newCoffee: at("/new-coffee"),
  green: at("/green"),
  count: at("/count"),
  arrived: at("/arrived"),

  week: (of?: string) => q("/week", { of }),
  thing: (n: number, of?: string) => q("/thing", { n, of }),
  sales: at("/sales"),
  bags: at("/bags"),
  missing: (what?: string) => q("/missing", { what }),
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
  shopAt: (page: string) => at(`/shop/${page}`),
  addTablet: at("/add-tablet"),
  itsMe: at("/its-me"),
  /** A page of this shop on the website, inside this app: "/payouts". */
  web: (to: string) => q("/web", { to }),
  /** Any other page of our website: "/help". Everybody can read it. */
  ours: (to: string) => q("/web", { ours: to }),
} as const;
