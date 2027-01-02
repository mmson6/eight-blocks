import { byOs } from "@eightblocks/phone/look/os";
import type { Href } from "expo-router";
import type { ProblemOf } from "./problems/kinds";

/** The address of every page of the app, in one place. A page of the website leads to one of these (`app/+native-intent.ts`). */
const at = (
  path: string,
  values: Readonly<Record<string, string | number | null | undefined>> = {},
): Href => {
  const said = Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== "");
  const text = said.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
  return (text ? `${path}?${text}` : path) as Href;
};
const seg = encodeURIComponent;

export const paths = {
  today: at("/"),
  shop: at("/shop"),
  orders: at("/orders"),
  shelf: at("/shelf"),
  /** A tab on an iPhone, and a page on Android (kit/tab-bar.ts). */
  search: at(byOs("/search", "/find")),
  coffees: (filter: { when?: string; taste?: string; miles?: number; decaf?: string } = {}) =>
    at("/coffees", filter),
  coffee: (shop: string, coffee: string) => at(`/coffee/${seg(shop)}/${seg(coffee)}`),
  options: (shop: string, coffee: string) => at("/options", { shop, coffee }),
  roasters: at("/roasters"),
  map: at("/map"),
  roaster: (shop: string) => at(`/roaster/${seg(shop)}`),
  about: (shop: string) => at(`/about/${seg(shop)}`),
  recall: (id: string) => at(`/recall/${seg(id)}`),
  schedule: (shop: string) => at(`/schedule/${seg(shop)}`),
  hear: (shop: string) => at("/hear", { shop }),
  directions: (shop: string) => at("/directions", { shop }),
  brewGuides: at("/brew"),
  /** For the bag that is open at home, whichever it is. */
  brewNow: at("/brew-now"),
  /** For a bag at home, or for a coffee of a shop. Without either they are only guides. */
  brewBag: (bag: string) => at("/brew", { bag }),
  brewCoffee: (shop: string, coffee: string) => at("/brew", { shop, coffee }),
  brewing: (
    guide: string,
    of: { bag?: string | undefined; shop?: string | undefined; coffee?: string | undefined } = {},
  ) => at(`/brewing/${seg(guide)}`, { bag: of.bag, shop: of.shop, coffee: of.coffee }),
  brewed: at("/brewed"),
  concern: (about: { shop?: string; coffee?: string; name: string }) => at("/concern", about),
  wrongListing: (shop: string, name: string) => at("/wrong-listing", { shop, name }),
  area: at("/area"),
  cities: at("/cities"),
  tooFar: at("/too-far"),
  hi: (word: string) => at(`/hi/${seg(word)}`),
  welcome: at("/start"),
  where: at("/start/where"),
  typeArea: at("/start/type"),
  /** `again`: from "My taste", and it leads back there. */
  startTaste: (step: number, again?: boolean) => at(`/start/taste/${step}`, { again: again ? 1 : null }),
  startMatches: at("/start/matches"),
  startNotices: at("/start/notices"),
  order: (number: string) => at(`/order/${seg(number)}`),
  /** `ring`: they have pressed "I am here", and it rings in the shop. */
  counter: (number: string, ring?: boolean) => at(`/counter/${seg(number)}`, { ring: ring ? 1 : null }),
  /** A name that the counter can read, for whoever writes theirs in other letters. */
  counterName: (number: string) => at("/counter-name", { number }),
  code: (number: string) => at(`/code/${seg(number)}`),
  friend: (number: string) => at("/friend", { number }),
  askFriend: (number: string) => at("/ask-friend", { number }),
  cancel: (number: string) => at("/cancel", { number }),
  tooLate: (number: string) => at("/too-late", { number }),
  ship: (number: string) => at(`/ship/${seg(number)}`),
  change: (number: string) => at(`/change/${seg(number)}`),
  receipt: (number: string) => at(`/receipt/${seg(number)}`),
  talk: (number: string, who?: "us" | "shop") => at(`/talk/${seg(number)}`, { with: who }),
  again: (number: string, item?: string) => at(`/again/${seg(number)}`, { item }),
  /** They said "Not for me" already, and only what was off is left to say. */
  againNot: (number: string, item: string) => at(`/again/${seg(number)}`, { item, not: 1 }),
  kept: (number: string, item?: string) => at(`/kept/${seg(number)}`, { item }),
  findOrder: at("/find-order"),
  /** `to`: the page of the order that the email is about, as an address of the website. */
  openReceipt: (token: string, to?: string) => at("/open-receipt", { token, to }),
  shelfBag: (bag: string) => at(`/shelf-bag/${seg(bag)}`),
  finished: (bag: string) => at("/finished", { bag }),
  buyAgain: (shop: string, coffee: string, bag?: string) => at("/buy-again", { shop, coffee, bag }),
  tried: at("/tried"),
  /** What somebody thinks of a bag at home, or of a coffee they had. */
  noteOnBag: (bag: string) => at("/note", { bag }),
  noteOn: (number: string, item: string) => at("/note", { number, item }),
  scan: at("/scan"),
  /** What the phone has read on the label. */
  scanned: at("/scanned"),
  addBag: at("/add-bag"),
  /** What went wrong? With several coffees in the order, which one. */
  problem: (number: string, item?: string) => at(`/problem/${seg(number)}`, { item }),
  problemOf: (
    number: string,
    what: ProblemOf,
    more: { item?: string | undefined; after?: string | undefined; first?: string } = {},
  ) => at(`/problem/${seg(number)}/${what}`, more),
  photo: (number: string) => at(`/photo/${seg(number)}`),
  report: (number: string, id: string) => at(`/report/${seg(number)}/${seg(id)}`),
  lookAgain: (number: string, id: string) => at("/look-again", { number, id }),
  right: (number: string, id: string) => at("/right", { number, id }),
  stopped: (number: string, id: string) => at(`/stopped/${seg(number)}/${seg(id)}`),
  regulars: at("/regulars"),
  /** After the last one was stopped. */
  regularStopped: at("/regulars", { stopped: 1 }),
  regular: (id: string) => at(`/regular/${seg(id)}`),
  startRegular: (shop: string, coffee: string) => at("/start-regular", { shop, coffee }),
  /** With another coffee picked already. */
  regularChange: (id: string, coffee?: string) => at("/regular-change", { id, coffee }),
  regularPause: (id: string) => at("/regular-pause", { id }),
  regularCard: (id: string) => at("/regular-card", { id }),
  bag: at("/bag"),
  /** The line at this place, for another size or grind. */
  bagLine: (line: number) => at("/bag-line", { at: line }),
  bagHow: (shop: string) => at("/bag-how", { shop }),
  checkout: at("/checkout"),
  /** Apple Pay from the bag: it begins to pay by itself. */
  payNow: at("/checkout", { now: 1 }),
  shipTo: at("/ship-to"),
  newAddress: at("/new-address"),
  addressDoubt: at("/address-doubt"),
  pickupName: at("/pickup-name"),
  missed: at("/missed"),
  calendar: (checkout: string) => at("/calendar", { checkout }),
  correctEmail: (checkout: string) => at("/correct-email", { checkout }),
  update: at("/update"),
  /** `from`: where they can try once more if it did not work. Without it, it was the bag. */
  done: (checkout: string, from?: Href) => at(`/done/${seg(checkout)}`, { from: from && String(from) }),
  you: at("/you"),
  details: at("/details"),
  newEmail: at("/new-email"),
  newEmailCode: (email: string) => at("/new-email-code", { email }),
  points: at("/points"),
  pointsHow: at("/points-how"),
  following: at("/following"),
  myTaste: at("/my-taste"),
  invite: at("/invite"),
  addresses: at("/addresses"),
  /** Without a number it is a new one. */
  address: (id?: string) => at("/address", { id }),
  cards: at("/cards"),
  /** Coffee for somebody else. Without a coffee they pick one there. */
  gift: (shop?: string, coffee?: string) => at("/gift", { shop, coffee }),
  giftNote: at("/gift-note"),
  settings: at("/settings"),
  look: at("/look"),
  brewSettings: at("/brew-settings"),
  signInWays: at("/sign-in-ways"),
  privacy: at("/privacy-settings"),
  dataCopy: at("/data-copy"),
  leave: at("/leave"),
  leaveWhy: at("/leave-why"),
  left: at("/left"),
  help: at("/help"),
  answer: (part: number, n: number) => at("/answer", { part, n }),
  policy: (id: string) => at(`/legal/${seg(id)}`),
  /** What others have written and we use. With a number: the words of one license. */
  licenses: (n?: number) => at("/licenses", { n }),
  forRoasters: at("/for-roasters"),
  thread: (id: string) => at(`/thread/${seg(id)}`),
  legal: at("/legal"),
  contact: (about?: string) => at("/contact", { about }),
  notices: at("/notices"),
  noticeSettings: at("/notice-settings"),
  signin: (next?: string, email?: string | null) => at("/signin", { next, email }),
  signinEmail: at("/signin/email"),
  signinCode: at("/signin/code"),
  signinName: at("/signin/name"),
  signinPasskey: at("/signin/passkey"),
  passkeys: at("/passkeys"),
  signinKnown: at("/signin-known"),
} as const;
