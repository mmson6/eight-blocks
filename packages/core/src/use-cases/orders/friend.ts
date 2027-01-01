import { canBeFetched, placeOf, waitsForThem } from "../../orders/order-now";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import type { OrderRecord, Tx } from "../tx";
import { type HereNow, type HereSays, hereNow, isOpenNow, notYet, ring } from "./arrivals";
import { isAsked } from "./one-trip";

// Somebody else picks it up (App C.8). Whoever has the link sees the name, the bag, the code and the way, and nothing about the money. It ends
// when the bag is picked up, when the customer ends it, and when the order is over.

const MINUTE = 60_000;
/** A day after the pickup nobody needs to read anymore that it worked. */
const SHOWN_AFTER = 24 * 60 * MINUTE;
const WAITS: readonly string[] = ["placed", "scheduled", "roasted", "ready", "expired"];

export interface FriendRecord {
  readonly orderId: string;
  readonly email: string | null;
  readonly createdAt: Date;
  readonly endedAt: Date | null;
}
export interface Friends {
  /** A new link. The one before it leads nowhere anymore. */
  open(o: {
    readonly orderId: string;
    readonly tokenHash: string;
    readonly email: string | null;
    readonly at: Date;
  }): Promise<void>;
  byToken(tokenHash: string): Promise<FriendRecord | null>;
  of(orderId: string): Promise<FriendRecord | null>;
  end(orderId: string, at: Date): Promise<void>;
  /**
   * The bag is on the shelf again: a tap on the wrong name, or they have forgotten it. Whoever had the link until the hand-over has it again. Asked
   * before the order forgets when that was. A link that the customer has ended stays over.
   */
  goesOn(orderId: string): Promise<void>;
}

/** stays: its roast was stopped, so nobody hands it over. asks: nobody can make it, and whoever bought it says what they want instead. */
export type FriendState = "waits" | "ready" | "stays" | "asks" | "picked_up" | "over";
export interface FriendSees {
  readonly state: FriendState;
  readonly order: OrderRecord | null;
  readonly here: HereNow | null;
}
const NOTHING: FriendSees = { state: "over", order: null, here: null };

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}
/** Nobody sends emails to strangers with our name. */
const MOST_LINKS = 5;

export function makeFriendPickup({ unit, clock, secrets }: Deps) {
  const hashOf = (token: string) => secrets.fingerprint(`friend:${token}`);

  async function find(tx: Tx, token: string, now: Date): Promise<FriendSees> {
    const f = await tx.friends.byToken(hashOf(token));
    if (!f) return NOTHING;
    const order = await tx.orders.get({ id: f.orderId });
    const state = await tx.orders.stateOf(order);
    const place = placeOf(state);
    if (place.is === "with_them") {
      const isFresh = now.getTime() - order.statusSince.getTime() < SHOWN_AFTER;
      return isFresh ? { state: "picked_up", order, here: null } : NOTHING;
    }
    // Or another bag comes instead. Whoever has bought it sends a new link for that one.
    const isOver = !canBeFetched(state) && place.is !== "stays_in_shop";
    if (f.endedAt !== null || isOver || order.fulfillment !== "pickup") return NOTHING;
    const here = await hereNow(tx, order, now);
    if (place.is === "stays_in_shop") return { state: "stays", order, here };
    if (waitsForThem(state)) return { state: "asks", order, here };
    // One of two coffees was stopped, or nobody can make it, and the friend comes for the other one.
    const held = await tx.stops.heldBack(order.id);
    const items = order.items.filter((i) => !held.includes(i.id) && !isAsked(i));
    // A bag from the shelf waits there from the first minute.
    const isThere = ["ready", "still_there", "from_the_shelf"].includes(place.is);
    return { state: isThere ? "ready" : "waits", order: { ...order, items }, here };
  }

  return {
    /** The customer sends it themselves, or we write to this address. */
    make: (who: Who, number: string, email: string | null): Promise<{ readonly token: string }> =>
      unit.run(who, async (tx) => {
        const now = clock.now();
        const order = await tx.orders.get({ number });
        if (order.fulfillment !== "pickup" || !WAITS.includes(order.status))
          throw new Refused("too_late", { status: order.status });
        const to = email?.trim().toLowerCase() || null;
        let isAllowed = to === null;
        for (let n = 1; n <= MOST_LINKS && !isAllowed; n++)
          isAllowed = await tx.once(`friend:${order.id}:${n}`);
        if (!isAllowed) throw new Refused("too_often");
        const token = secrets.token();
        await tx.friends.open({ orderId: order.id, tokenHash: hashOf(token), email: to, at: now });
        if (to)
          await tx.outbox.add({
            kind: "email",
            email: "friend_picks_up",
            about: { orderId: order.id, to, at: now.toISOString(), token },
          });
        return { token };
      }),

    end: (who: Who, number: string): Promise<void> =>
      unit.run(who, async (tx) => {
        const order = await tx.orders.get({ number });
        await tx.friends.end(order.id, clock.now());
      }),

    look: (token: string): Promise<FriendSees> => unit.look(SYSTEM, (tx) => find(tx, token, clock.now())),

    /** At the counter it rings as for the customer. A closed door rings, too, and the customer hears of it: the bag is theirs. */
    says: (token: string, what: HereSays | "door"): Promise<HereNow> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const { state, order } = await find(tx, token, now);
        if (!order || state === "over") throw new NotFound("pickup");
        if (state !== "ready") throw new Refused("too_late", { status: order.status });
        const isOpen = isOpenNow(order.shop, now);
        if (what === "door") {
          if (isOpen && (await ring(tx, order, "door", now, true)))
            await tx.outbox.add({
              kind: "email",
              email: "friend_at_closed_door",
              about: { orderId: order.id, at: now.toISOString() },
            });
        } else if (what === "not_yet") await notYet(tx, order, now);
        else if (order.shop.ringsHere && isOpen) await ring(tx, order, what, now, true);
        return hereNow(tx, order, now);
      }),
  };
}
