import type { Secrets } from "../ports/secrets";
import type { UnitOfWork } from "../ports/unit-of-work";
import type { Clock } from "../shared/clock";
import { NotFound, Refused } from "../shared/refused";
import { VISITOR, type Who } from "../shared/who";
import { weLook } from "./joining/claims";
import type { Person, Tx } from "./tx";

// What a visitor asks for without buying: tell me when, hear before each roast, something is wrong here, stop.

export interface AskDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export type WaitFor =
  | { readonly about: "product_back"; readonly productId: string }
  | { readonly about: "roastery_back"; readonly roasteryId: string }
  | { readonly about: "listing_opens"; readonly listing: string }
  /** Home roasters may join one day (Web 6.24). */
  | { readonly about: "home_roaster" }
  | {
      readonly about: "area_opens" | "region_ships" | "search_match";
      readonly words: string;
      /** The city whose page they were on. */
      readonly market: string;
    };

/** One email on the day it happens. Asking twice is asking once. */
export const makeAskToBeTold =
  ({ unit, clock }: Omit<AskDeps, "secrets">) =>
  (who: Who, person: Person, wish: WaitFor): Promise<void> =>
    unit.run(who, async (tx) => {
      const { email } = person;
      if (!email) throw new Refused("invalid_request", { field: "email" });
      const isNew = await tx.asks.waitFor(email, wish, clock.now());
      if (wish.about !== "listing_opens" || !isNew) return;
      // Only here a first email says that it worked, with a button to stop (5.24).
      await tx.outbox.add({
        kind: "email",
        email: "tell_me_when",
        about: { listing: wish.listing, to: email },
      });
    });

/** "Hear before each roast", without an account (Web 1.12). */
export const makeFollowByEmail =
  ({ unit, clock }: Omit<AskDeps, "secrets">) =>
  (shop: string, email: string): Promise<void> =>
    unit.run(VISITOR, (tx) => tx.asks.followByEmail(shop, email, clock.now()));

/** With an account it is one tap, and it can be taken back. */
export const makeFollow =
  ({ unit, clock }: Omit<AskDeps, "secrets">) =>
  (userId: string, shop: string, on: boolean): Promise<void> =>
    unit.run({ kind: "user", userId }, (tx) => tx.asks.follow(userId, shop, on, clock.now()));

/** What reaches them from one shop. Whoever does not follow it has nothing to set. */
export const makeHearAbout =
  ({ unit }: Omit<AskDeps, "secrets">) =>
  (userId: string, shop: string, about: HearAbout): Promise<void> =>
    unit.run({ kind: "user", userId }, async (tx) => {
      if (!(await tx.asks.hearAbout(userId, shop, about))) throw new NotFound("following");
    });
export interface HearAbout {
  readonly roastDays: boolean;
  readonly newCoffee: boolean;
}

export interface Concern {
  readonly roasteryId: string;
  readonly kind: "food_safety" | "false_date" | "identity" | "other";
  readonly body: string;
  readonly email: string | null;
}
/** A concern about a roastery (Web 11.8). Food safety and somebody who pretends wake one of us. */
export const makeReportConcern =
  ({ unit, clock }: Omit<AskDeps, "secrets">) =>
  (concern: Concern): Promise<void> =>
    unit.run(VISITOR, async (tx) => {
      await tx.asks.addConcern(concern, clock.now());
      await tx.outbox.add({
        kind: "alarm",
        about: { what: "concern", kind: concern.kind, roasteryId: concern.roasteryId },
      });
    });

export interface ListingReport {
  readonly kind: "facts" | "closed_for_good" | "does_not_roast" | "old_price" | "remove_my_page";
  readonly body: string | null;
  readonly email: string | null;
}
/** Somebody says that a page about a roastery is wrong (Web 6.23). */
export const makeReportListing =
  ({ unit, clock }: Omit<AskDeps, "secrets">) =>
  (listing: string, report: ListingReport): Promise<void> =>
    unit.run(VISITOR, async (tx) => {
      await tx.asks.addListingReport(listing, report, clock.now());
      await tx.outbox.add(weLook("listing_report", listing));
    });

export type SeenOnListing =
  "view" | "outbound_click" | "directions_click" | "nearby_roastery_click" | "qr_scan" | "link_open";

/**
 * Counts what happens on a page. `browser` is what the request says about itself. It becomes a fingerprint that is
 * another one every day, so visitors can be counted and nobody can be followed.
 */
export const makeSeeListing =
  ({ unit, clock, secrets }: AskDeps) =>
  (listing: string, kind: SeenOnListing, browser: string): Promise<void> => {
    const at = clock.now();
    const visitor = secrets.sign(`${at.toISOString().slice(0, 10)}:${browser}`).slice(-32);
    return unit.run(VISITOR, (tx) => tx.asks.seeListing(listing, kind, visitor, at));
  };

// ---- "Stop these emails" ------------------------------------------------------------------------

export type StopTopic =
  | "roast_days"
  | "new_coffee"
  | "openings"
  | "one_question"
  | "tell_me_when"
  | "offers"
  | "listing_report"
  | "from_roaster"
  | "points"
  | "everything";

/** What a link under an email stands for. It holds no address, only its fingerprint and "d…a@example.com". */
export interface StopLink {
  readonly emailHash: string;
  readonly shownAs: string;
  readonly topic: StopTopic;
  readonly roasteryId: string | null;
}

/** "dana@example.com" is shown as "d…a@example.com". */
export function maskEmail(email: string): string {
  const [name = "", host = ""] = email.split("@");
  return name.length < 3 ? `${name.charAt(0)}…@${host}` : `${name.charAt(0)}…${name.at(-1)}@${host}`;
}

/** The link never runs out: the law gives everybody 30 days, and an old email is still an email. */
export function stopToken(
  secrets: Secrets,
  email: string,
  topic: StopTopic,
  roasteryId: string | null,
): string {
  const emailHash = secrets.fingerprint(email.toLowerCase());
  return secrets.sign(JSON.stringify([emailHash, maskEmail(email.toLowerCase()), topic, roasteryId]));
}

function readStop(secrets: Secrets, token: string): StopLink {
  const text = secrets.readSigned(token);
  if (text === null) throw new NotFound("link");
  const [emailHash, shownAs, topic, roasteryId] = JSON.parse(text) as [
    string,
    string,
    StopTopic,
    string | null,
  ];
  return { emailHash, shownAs, topic, roasteryId };
}

export interface StopState {
  readonly topic: StopTopic;
  readonly shop: string | null;
  readonly email: string;
  readonly stopped: boolean;
  readonly others: readonly { readonly topic: StopTopic; readonly on: boolean }[];
}

/** What can be switched off besides, on the page behind the link (Web 4.12). */
const OTHERS: readonly StopTopic[] = ["roast_days", "new_coffee", "openings", "one_question"];

export function makeStops({ unit, clock, secrets }: AskDeps) {
  const state = async (tx: Tx, link: StopLink): Promise<StopState> => {
    const others: { topic: StopTopic; on: boolean }[] = [];
    for (const topic of OTHERS.filter((t) => t !== link.topic))
      others.push({ topic, on: !(await tx.asks.isStopped({ ...link, topic, roasteryId: null })) });
    return {
      topic: link.topic,
      shop: link.roasteryId ? await tx.asks.shopName(link.roasteryId) : null,
      email: link.shownAs,
      stopped: await tx.asks.isStopped(link),
      others,
    };
  };
  return {
    stop: (
      token: string,
      o: { readonly all: boolean; readonly topic: StopTopic | null },
    ): Promise<StopState> =>
      unit.run(VISITOR, async (tx) => {
        const link = readStop(secrets, token);
        const what: StopLink = o.all
          ? { ...link, topic: "everything", roasteryId: null }
          : o.topic
            ? { ...link, topic: o.topic, roasteryId: null }
            : link;
        await tx.asks.stop(what, clock.now());
        return state(tx, link);
      }),
    /** Takes back the topic of this link, and "everything" if that was pressed. */
    startAgain: (token: string, topic: StopTopic | null): Promise<StopState> =>
      unit.run(VISITOR, async (tx) => {
        const link = readStop(secrets, token);
        await tx.asks.startAgain(topic ? { ...link, topic, roasteryId: null } : link);
        return state(tx, link);
      }),
  };
}

export interface Asks {
  /** False: they had asked before. */
  waitFor(email: string, wish: WaitFor, at: Date): Promise<boolean>;
  followByEmail(shop: string, email: string, at: Date): Promise<void>;
  follow(userId: string, shop: string, on: boolean, at: Date): Promise<void>;
  /** False: they do not follow it. */
  hearAbout(userId: string, shop: string, about: HearAbout): Promise<boolean>;
  addConcern(concern: Concern, at: Date): Promise<void>;
  addListingReport(listing: string, report: ListingReport, at: Date): Promise<void>;
  seeListing(listing: string, kind: SeenOnListing, visitor: string, at: Date): Promise<void>;
  shopName(roasteryId: string): Promise<string | null>;
  isStopped(link: StopLink): Promise<boolean>;
  stop(link: StopLink, at: Date): Promise<void>;
  startAgain(link: StopLink): Promise<void>;
  /** Everybody who still waits for this. */
  whoWaitsFor(
    what:
      | { readonly about: "roastery_back"; readonly roasteryId: string }
      | { readonly about: "product_back"; readonly productId: string },
  ): Promise<{ readonly id: string; readonly email: string }[]>;
}
