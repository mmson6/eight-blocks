import { GIFT_DAYS, giftAnswerBy, LONGEST_GIFT_NOTE, whenGiftWaits } from "../../orders/gift";
import type { Secrets } from "../../ports/secrets";
import type { Address, ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { By, CheckoutRecord, OrderRecord, Tx } from "../tx";
import { lookLater } from "./address-later";
import { plainAddress, refuseUnclear } from "./customer";
import { may } from "./may";
import { endWithMoneyBack, isWithTheBank } from "./money-back";
import { moveBags, offersFor } from "./moving";

// Coffee for somebody else (Web 12.9, 12.12; docs/FLOWS.md, situation 38). The giver is the customer: they pay, they get the news,
// they decide when something goes wrong. The friend only says where it goes and how it is ground, on a page of their own.

const DAY = 86_400_000;
const LETTERS_A_DAY = 3;
/** With the first one and the reminder. After that the giver types the address. */
const LETTERS_IN_ALL = 8;
const LONGEST_NAME = 100;
const system: By = { kind: "system" };

/** What the giver typed (Web 12.9). */
export interface GiftWish {
  readonly to: string;
  /** On a card in the box. */
  readonly note: string | null;
  /** The email of the friend, who says where it goes. Null: the giver has typed the address. */
  readonly ask: string | null;
}

/** What is known about the gift in an order. A new bag for one that went wrong knows it, too. */
export interface GiftOfOrder {
  readonly from: string;
  readonly to: string;
  readonly note: string | null;
  readonly asked: {
    readonly email: string;
    /** The number of the newest letter. Only its link works. */
    readonly letter: number;
    readonly giveUpAt: Date;
    /** A roast went by, and we asked once more. */
    readonly again: boolean;
    /** The newest letter came back. */
    readonly bounced: boolean;
  } | null;
  /** An address that the friend typed is never shown to the giver. */
  readonly answeredBy: "friend" | "giver" | null;
}

export interface Gifts {
  begin(o: {
    readonly orderId: string;
    readonly from: string;
    readonly to: string;
    readonly note: string | null;
    readonly ask: { readonly email: string; readonly giveUpAt: Date } | null;
    readonly at: Date;
  }): Promise<void>;
  /** Another letter, maybe to another address. The links of the earlier ones end. Returns its number. */
  askAgain(orderId: string, o: { readonly email: string; readonly at: Date }): Promise<number>;
  remindedAt(orderId: string, at: Date): Promise<void>;
  answered(
    orderId: string,
    o: { readonly by: "friend" | "giver"; readonly to: string; readonly at: Date },
  ): Promise<void>;
  /** The letter did not arrive. False: it was an earlier one, or somebody has answered in the meantime. */
  cameBack(orderId: string, o: { readonly email: string; readonly at: Date }): Promise<boolean>;
  /** Nobody has answered, and the fourteen days are over. */
  overdue(now: Date): Promise<readonly string[]>;
}

const words = (text: string): string => text.trim().replace(/\s+/g, " ");

/** What can be bought as a gift: one coffee from a roast, in a box. */
export function readGift(wish: GiftWish, address: Address | null): GiftWish {
  const to = words(wish.to);
  const note = wish.note?.trim() || null;
  const ask = wish.ask?.trim().toLowerCase() || null;
  if (to === "" || to.length > LONGEST_NAME) throw new Refused("invalid_request", { field: "gift.to" });
  if (note && note.length > LONGEST_GIFT_NOTE) throw new Refused("invalid_request", { field: "gift.note" });
  if ((ask === null) === (address === null)) throw new Refused("invalid_request", { field: "address" });
  return { to, note, ask };
}

/** The payment is through. The friend hears it at once, unless it is a surprise. */
export async function beginGift(tx: Tx, order: OrderRecord, checkout: CheckoutRecord, now: Date) {
  const { gift, name } = checkout.wish;
  if (!gift) return;
  await tx.gifts.begin({
    orderId: order.id,
    from: name,
    to: gift.to,
    note: gift.note,
    ask: gift.ask ? { email: gift.ask, giveUpAt: new Date(now.getTime() + GIFT_DAYS * DAY) } : null,
    at: now,
  });
  if (gift.ask) await write(tx, order.id, 1);
}
const write = (tx: Tx, orderId: string, letter: number) =>
  tx.outbox.add({ kind: "email", email: "gift_ask", about: { orderId, letter: String(letter) } });

/** What the link in a letter says. It is signed, so nobody can write one, and it names no person. */
export const giftWord = (orderId: string, letter: number): string => `gift:${orderId}:${letter}`;
export function readGiftWord(
  secrets: Pick<Secrets, "readSigned">,
  token: string,
): { readonly orderId: string; readonly letter: number } | null {
  const [what, orderId, letter] = (secrets.readSigned(token) ?? "").split(":");
  return what === "gift" && orderId && letter ? { orderId, letter: Number(letter) } : null;
}

/** Until when an answer still makes the roast that the bag has its place in. */
export const giftOpenUntil = (order: Pick<OrderRecord, "changeUntil">, giveUpAt: Date): Date =>
  order.changeUntil ? giftAnswerBy(order.changeUntil, giveUpAt) : giveUpAt;

/**
 * Orders for its roast close, and nobody has said where it goes: the bag waits for the next one of its coffee, and we ask once more. Without another
 * roast the giver has the money back. A bag from a later roast has its place there until that one closes, too.
 */
export async function giftWaits(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const asked = order.gift?.asked;
  const giveUpAt = asked?.giveUpAt ?? now;
  const isOver = whenGiftWaits({ now, giveUpAt, hasNextRoast: true }) === "money_back";
  const next = new Map<string, string>();
  for (const item of order.items) {
    // A bag from the shelf stands there already.
    if (item.roastId === null || (await tx.roasts.get(item.roastId)).orderBy > now) continue;
    const { options, offers } = await offersFor(tx, order, [item.id], now, item.roastId);
    if (isOver || !options.includes("next_roast") || !offers.roastId) {
      await endUnanswered(tx, order, now);
      return;
    }
    next.set(item.id, offers.roastId);
  }
  await moveBags(tx, order, next, system, now, "gift_waits");
  if (asked && !asked.again) {
    await tx.gifts.remindedAt(order.id, now);
    await write(tx, order.id, await tx.gifts.askAgain(order.id, { email: asked.email, at: now }));
  }
}

async function endUnanswered(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  // The roast closes all the same. What becomes of the money, the giver's bank says.
  if (await isWithTheBank(tx, order)) return;
  await endWithMoneyBack(tx, order, {
    action: "cancel",
    actor: "us",
    by: system,
    reason: "gift_unanswered",
    undoesSale: true,
    note: "gift_unanswered",
    now,
  });
  await tx.outbox.add({ kind: "email", email: "gift_over", about: { orderId: order.id } });
}

/** Whose name stands on the box and on the lists of the shop: whoever drinks it. */
export const nameForShop = (o: Pick<OrderRecord, "gift" | "pickupName" | "counterName" | "shipTo">): string =>
  o.gift?.to || (o.pickupName ? o.counterName : o.shipTo?.recipient) || o.counterName;

/** What the giver sees of the address. A street that the friend typed was for the box only. */
export const addressForGiver = (o: Pick<OrderRecord, "gift" | "shipTo">): Address | null =>
  o.shipTo && o.gift?.answeredBy === "friend"
    ? { ...o.shipTo, street: "", unit: null, postalCode: "" }
    : o.shipTo;

export interface GiftAnswer {
  readonly name: string;
  readonly address: Address & { readonly overruled: boolean };
  readonly grind: string;
}

export function makeGifts({
  unit,
  clock,
  labels,
  secrets,
}: {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly labels: ShippingLabels;
  readonly secrets: Pick<Secrets, "readSigned">;
}) {
  /** The gift behind a link that still works. */
  const behind = async (tx: Tx, token: string): Promise<OrderRecord> => {
    const link = readGiftWord(secrets, token);
    if (!link) throw new NotFound("gift");
    const order = await tx.orders.get({ id: link.orderId });
    if (order.gift?.asked?.letter !== link.letter) throw new NotFound("gift");
    return order;
  };

  return {
    /** The friend says where it goes and how it is ground (Web 12.12). Until orders close they can say it anew. */
    async answer(token: string, wish: GiftAnswer): Promise<void> {
      const name = words(wish.name);
      if (name === "" || name.length > LONGEST_NAME) throw new Refused("invalid_request", { field: "name" });
      const { shop } = await unit.run(SYSTEM, (tx) => behind(tx, token));
      const region = wish.address.region.toUpperCase();
      if (!shop.market.shipsTo.includes(region))
        throw new Refused("does_not_ship_there", { region, shipsTo: shop.market.shipsTo });
      const nobodyLooked = await refuseUnclear(labels, wish.address);

      await unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        let order = await behind(tx, token);
        if (order.gift?.answeredBy === "giver") throw new Refused("too_late", { why: "giver_did" });
        // Orders have closed in this minute, and the job has not been here yet.
        if (order.waitsForAddress && order.changeUntil && order.changeUntil <= now) {
          await giftWaits(tx, order, now);
          order = await tx.orders.get({ id: order.id });
        }
        const to = may(order, "change", "customer", now);
        const menu = await tx.shopping.menu(order.items.map((i) => i.variantId));
        for (const item of order.items) {
          const size = menu.flatMap((c) => c.sizes).find((s) => s.variantId === item.variantId);
          if (!size?.grinds.includes(wish.grind)) throw new Refused("changed_meanwhile", { field: "grind" });
          if (item.grind !== wish.grind) await tx.orders.changeItem(item.id, { grind: wish.grind });
        }
        const isFirst = order.waitsForAddress === true;
        await tx.orders.step(order, {
          to,
          event: "changed",
          at: now,
          by: system,
          note: isFirst ? "gift_answered" : "gift_changed",
          change: {
            shipTo: { ...plainAddress(wish.address), region, recipient: name },
            waitsForAddress: false,
          },
        });
        await tx.gifts.answered(order.id, { by: "friend", to: name, at: now });
        if (nobodyLooked) await lookLater(tx, { orderId: order.id }, now);
        if (isFirst)
          await tx.outbox.add({
            kind: "email",
            email: "order_changed",
            about: { orderId: order.id, what: "gift", at: now.toISOString() },
          });
      });
    },

    /** The giver sends the letter once more, maybe to another address (Web 3.1). */
    askAgain: (who: Who, number: string, email: string | null): Promise<void> =>
      unit.run(who, async (tx) => {
        const now = clock.now();
        const order = await tx.orders.get({ number });
        const asked = order.gift?.asked;
        if (!asked || !order.waitsForAddress) throw new Refused("too_late", { status: order.status });
        if (asked.letter >= LETTERS_IN_ALL) throw new Refused("too_often", { why: "gift_letters" });
        const day = now.toISOString().slice(0, 10);
        for (let n = 1; ; n++) {
          if (n > LETTERS_A_DAY) throw new Refused("too_often");
          if (await tx.once(`gift_letter:${order.id}:${day}:${n}`)) break;
        }
        const to = email?.trim().toLowerCase() || asked.email;
        await write(tx, order.id, await tx.gifts.askAgain(order.id, { email: to, at: now }));
      }),

    /** Nobody said where it goes within fourteen days. */
    async giveUp(): Promise<number> {
      const now = clock.now();
      const over = await unit.run(SYSTEM, (tx) => tx.gifts.overdue(now));
      return oneByOne(over, (id) =>
        unit.run(SYSTEM, async (tx) => {
          const order = await tx.orders.get({ id });
          const asked = order.gift?.asked;
          if (!order.waitsForAddress || !asked || asked.giveUpAt > now) return 0;
          await endUnanswered(tx, order, now);
          return 1;
        }),
      );
    },
  };
}
