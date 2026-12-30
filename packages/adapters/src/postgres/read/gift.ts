import {
  bestDays,
  giftOpenUntil,
  localTime,
  NotFound,
  type PlainDate,
  readGiftWord,
  type Secrets,
} from "@eightblocks/core";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";

/** `asks`: nobody has said where it goes. `over`: it does not come anymore. */
export type GiftState = "asks" | "answered" | "on_the_way" | "there" | "over";

/**
 * What the friend sees behind the link in the email (Web 12.12): whose gift it is, the coffee, and where it goes. Never a price, and
 * nothing else about the order.
 */
export const readGift = (
  db: Database,
  secrets: Pick<Secrets, "readSigned">,
  token: string,
  { now, fileUrl }: { readonly now: Date; readonly fileUrl: (key: string) => string },
) =>
  withLook(db, { kind: "system" }, (trx) =>
    asSystem(trx, async () => {
      const link = readGiftWord(secrets, token);
      const [first] = link ? await loadOrders(trx, now, [link.orderId]) : [];
      const gift = first?.gift;
      // Another letter went to another address, or the giver has typed it.
      if (!link || !first || !gift?.asked || gift.asked.letter !== link.letter) throw new NotFound("gift");
      const then = await whereIs(trx, first.id);
      // Something was wrong with it, and another bag comes instead. From then on that one is their gift.
      const again = await trx
        .selectFrom("orders")
        .select("id")
        .where("replaces_order_id", "=", first.id)
        .where("status", "not in", ["draft", "cancelled", "refunded"])
        .orderBy("created_at", "desc")
        .limit(1)
        .executeTakeFirst();
      const [order = first] = again ? await loadOrders(trx, now, [again.id]) : [];
      const { state, tracking } = order === first ? then : await whereIs(trx, order.id);
      // The one that is with them already. A new bag that has come is the better news.
      const theirs =
        order !== first && state !== "there" ? { id: first.id, state: then.state } : { id: order.id, state };
      const item = order.items[0];
      const [coffee] = await loadMenu(trx, now, {
        variantIds: order.items.map((i) => i.variantId),
        everything: true,
      });
      const roastedOn: PlainDate | null = item?.roastedOn ?? order.roastOn;
      const isTheirs = gift.answeredBy === "friend";
      const photo = coffee?.photos[0];
      return {
        state,
        doNotDrink: await unsafe(trx, theirs),
        /** They get another bag for the first one. */
        isNewBag: order !== first,
        from: gift.from,
        to: gift.to,
        note: gift.note,
        coffee: {
          name: item?.name ?? "",
          size: item?.size ?? "",
          quantity: item?.quantity ?? 1,
          photo: photo ? { url: fileUrl(photo.key), alt: photo.alt } : null,
          look: { color: coffee?.color ?? ("straw" as const), bag: photo?.cut ? fileUrl(photo.cut) : null },
          grinds: [...(coffee?.sizes.find((s) => s.variantId === item?.variantId)?.grinds ?? [])],
          best: coffee && roastedOn ? bestDays(coffee, roastedOn) : null,
        },
        shop: { name: order.shop.name, slug: order.shop.slug, market: order.shop.market.slug },
        shipsTo: [...order.shop.market.shipsTo],
        timeZone: order.shop.timeZone,
        today: localTime(now, order.shop.timeZone).day,
        roastOn: order.roastOn,
        arrives: order.arrives,
        answerBy: giftOpenUntil(order, gift.asked.giveUpAt),
        // Until orders close they can say it anew.
        mayChange:
          isTheirs &&
          order === first &&
          order.status === "placed" &&
          order.changeUntil !== null &&
          now < order.changeUntil,
        grind: isTheirs ? (item?.grind ?? null) : null,
        address: isTheirs ? order.shipTo : null,
        byGiver: gift.answeredBy === "giver",
        tracking,
      };
    }),
  );

async function whereIs(
  trx: Scoped,
  id: string,
): Promise<{ readonly state: GiftState; readonly tracking: string | null }> {
  const o = await trx
    .selectFrom("orders")
    .select(["status", "fulfilled_at", "waits_for_address"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const box = await trx
    .selectFrom("shipment")
    .select("tracking_number")
    .where("order_id", "=", id)
    .where("status", "not in", ["buying", "label", "cancelled"])
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const isBack = o.status === "cancelled" || o.status === "refunded";
  const state: GiftState = o.fulfilled_at
    ? "there"
    : o.status === "shipped" || (isBack && box)
      ? // The giver can have the money back also for a box that has left, and then it comes all the same.
        "on_the_way"
      : isBack
        ? "over"
        : o.waits_for_address
          ? "asks"
          : "answered";
  return { state, tracking: box?.tracking_number ?? null };
}

/** The roast of a bag that is with them or on its way to them was stopped, because nobody should drink it. */
async function unsafe(
  trx: Scoped,
  o: { readonly id: string; readonly state: GiftState },
): Promise<string | null> {
  if (o.state !== "there" && o.state !== "on_the_way") return null;
  const stop = await trx
    .selectFrom("batch_stop as s")
    .innerJoin("batch_stop_order as b", "b.batch_stop_id", "s.id")
    .select("s.id")
    .where("b.order_id", "=", o.id)
    .where("s.kind", "=", "safety")
    .where("s.told_at", "is not", null)
    .where("s.reopened_at", "is", null)
    .limit(1)
    .executeTakeFirst();
  return stop?.id ?? null;
}
