import type { Secrets } from "../../ports/secrets";
import { SYSTEM } from "../../shared/who";
import { allOf, oneByOne } from "../one-by-one";
import type { TellingDeps } from "../telling/once-a-day";

// What has reached its last day goes, every night. The table of docs/JOBS_AND_MESSAGES.md, part 5, with the same numbers:
// the policy promises them to everybody (Web 11.10).

const DAY = 1;
const MONTH = 30.4375;
const YEAR = 12 * MONTH;

/** After so many days. */
export const KEEP_DAYS = {
  /** Orders lose the name, the address and the card. The amounts stay. */
  names_on_orders: 7 * YEAR,
  /** Licenses, agreements and yearly answers of a shop that left. */
  papers_of_shops: 3 * YEAR,
  checkouts_nobody_paid: 30 * DAY,
  /** The address of a guest of whom nothing else is here anymore: no payment, and no shop that they follow. */
  guests_without_a_trace: 1 * DAY,
  /** With the words somebody said yes to. */
  stopped_regulars: 3 * YEAR,
  codes: 0,
  /** Once the one email went out. It can wait for the morning, so not at once. */
  told_when: 2 * DAY,
  tell_me_when: 24 * MONTH,
  shop_news: 24 * MONTH,
  call_keys: 30 * DAY,
  /** "This was said already." Longer than anything we say once a year. */
  once_keys: 400 * DAY,
  messages: 90 * DAY,
  problem_photos: 12 * MONTH,
  safety_photos: 7 * YEAR,
  questions: 24 * MONTH,
  page_views: 13 * MONTH,
  sign_ins: 90 * DAY,
  /** A phone that nobody has opened our app on. The app says so each time it opens. */
  phones: 60 * DAY,
  /** The list of notices in the app. */
  notices: 90 * DAY,
  /** Who stood at a counter. Only the numbers of the day stay (`arrival_day`). */
  arrivals: 1 * DAY,
  /** What stood on lock screens, and the phones that paid without an account, once their order is over. */
  lock_screens: 2 * DAY,
  /** Which phones have a card of an order in their wallet, once it is over. */
  wallets: 30 * DAY,
  /** "What happened", for the team of a shop. */
  shop_notes: 14 * DAY,
  /** A tablet of a shop that somebody has signed out, and one that nobody has let in. Until then we take what was tapped on it before. */
  shop_devices: 3 * DAY,
  card_codes: 24 * MONTH,
  /** The database itself looks at the date here, and for `sign_ins` and `codes`. */
  what_we_did: 3 * YEAR,
  what_they_heard: 24 * MONTH,
  trouble: 30 * DAY,
  /** What our own programs could not do, after the last time. */
  mistakes: 30 * DAY,
  /** How often somebody asked, for the limits. */
  counts: 2 * DAY,
  /** Links, invitations and requests to come in, once they are over. */
  invitations: 90 * DAY,
  /** Of a page that nobody got: the name and the address. */
  claims: 90 * DAY,
  /** Where a gift went, once it is there. The state and the ZIP stay, because of the tax. */
  gift_addresses: 90 * DAY,
  /** Cafés and offices that opened an account, or were typed in, and never got a bag. */
  quiet_businesses: 24 * MONTH,
  /** Those that did, after their last order and invoice, once nobody orders for them anymore. */
  old_businesses: 7 * YEAR,
} as const;
export type Tidied = keyof typeof KEEP_DAYS;

export interface Tidying {
  /** Everything of this kind that ended before this moment. Files are named, so they can go too. */
  tidy(
    what: Tidied,
    before: Date,
    at: Date,
  ): Promise<{ readonly rows: number; readonly files: readonly string[] }>;
  /** Who follows a shop with only an email. */
  followsByEmail(): Promise<{ readonly email: string; readonly shopId: string }[]>;
  dropFollows(some: readonly { readonly email: string; readonly shopId: string }[]): Promise<void>;
  /** Whoever has an account now follows with it. Shops that left are followed by nobody. */
  moveFollows(): Promise<number>;
}

/** So many files in one message to the worker. */
const FILES_AT_ONCE = 50;

export const makeTidyUp =
  ({ unit, clock, secrets }: TellingDeps & { readonly secrets: Pick<Secrets, "fingerprint"> }) =>
  async (): Promise<Readonly<Partial<Record<Tidied, number>>>> => {
    const at = clock.now();
    const done: Partial<Record<Tidied, number>> = {};
    const tidyKinds = () =>
      oneByOne(Object.entries(KEEP_DAYS) as [Tidied, number][], async ([what, days]) => {
        const rows = await unit.run(SYSTEM, async (tx) => {
          const before = new Date(at.getTime() - days * 86_400_000);
          const { rows, files } = await tx.tidying.tidy(what, before, at);
          for (let i = 0; i < files.length; i += FILES_AT_ONCE) {
            const keys = files.slice(i, i + FILES_AT_ONCE).join(" ");
            await tx.outbox.add({ kind: "remove_files", about: { keys } });
          }
          return rows;
        });
        if (rows > 0) done[what] = rows;
      });
    const tidyFollows = () =>
      unit.run(SYSTEM, async (tx) => {
        await tx.tidying.moveFollows();
        const follows = await tx.tidying.followsByEmail();
        const hashOf = (email: string) => secrets.fingerprint(email.toLowerCase());
        const stops = await tx.telling.stops([...new Set(follows.map((f) => hashOf(f.email)))]);
        await tx.tidying.dropFollows(
          follows.filter((f) =>
            stops.some(
              (s) =>
                s.who === hashOf(f.email) &&
                (s.topic === "everything" ||
                  (s.topic === "roast_days" && (s.shopId === null || s.shopId === f.shopId))),
            ),
          ),
        );
      });
    await allOf(tidyKinds, tidyFollows);
    return done;
  };
