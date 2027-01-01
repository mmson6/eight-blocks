import {
  bestDays,
  boxArrives,
  dayOfBag,
  giftNow,
  giftOpenUntil,
  localTime,
  NotFound,
  type OrderRecord,
  type PlainDate,
  readGiftWord,
  type Secrets,
} from "@eightblocks/core";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu } from "../menu";
import { oneNow } from "../order-now";
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";

/** Reports about a bag that they do not have. `late` is one of its own: that box may still come. */
const NEVER_THERE = ["not_here", "not_found", "given_to_someone_else", "missing_bag"];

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
      // Something was wrong with it, and another bag comes instead. From then on that one is their gift.
      const again = await trx
        .selectFrom("orders as o")
        .leftJoin("problem_report as r", "r.id", "o.replaces_report_id")
        .select(["o.id", "o.replaces_stop_id", "r.reason"])
        .where("o.replaces_order_id", "=", first.id)
        .where("o.status", "not in", ["draft", "cancelled", "refunded"])
        .orderBy("o.created_at", "desc")
        .limit(1)
        .executeTakeFirst();
      const [order = first] = again ? await loadOrders(trx, now, [again.id]) : [];
      const bag = async (o: OrderRecord) => ({ state: await oneNow(trx, o, now), get: o.fulfillment });
      const before = await bag(first);
      const state = order === first ? giftNow(before) : giftNow(before, await bag(order));
      const item = order.items[0];
      const [coffee] = await loadMenu(trx, now, {
        variantIds: order.items.map((i) => i.variantId),
        everything: true,
      });
      const roastedOn: PlainDate | null = item ? dayOfBag(item, order) : order.roastOn;
      const isTheirs = gift.answeredBy === "friend";
      const photo = coffee?.photos[0];
      return {
        state,
        stop: state.is === "do_not_drink" ? await stopOf(trx, [first.id, order.id]) : null,
        first: order === first ? null : { why: whyAnother(again), state: giftNow(before) },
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
        arrives: boxArrives(order, now),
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
        tracking: await trackingOf(trx, order.id),
      };
    }),
  );

function whyAnother(
  again: { readonly replaces_stop_id: string | null; readonly reason: string | null } | undefined,
) {
  if (again?.replaces_stop_id) return "roast" as const;
  if (again?.reason === "late") return "late" as const;
  return NEVER_THERE.includes(again?.reason ?? "") ? ("never_came" as const) : ("not_right" as const);
}

/** The mail has it or had it, so there is a number to follow. */
async function trackingOf(trx: Scoped, orderId: string): Promise<string | null> {
  const box = await trx
    .selectFrom("shipment")
    .select("tracking_number")
    .where("order_id", "=", orderId)
    .where("status", "not in", ["buying", "label", "cancelled"])
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return box?.tracking_number ?? null;
}

/** The page about the stopped roast of one of these, once it is open. */
async function stopOf(trx: Scoped, orderIds: readonly string[]): Promise<string | null> {
  const stop = await trx
    .selectFrom("batch_stop as s")
    .innerJoin("batch_stop_order as b", "b.batch_stop_id", "s.id")
    .select("s.id")
    .where("b.order_id", "in", orderIds)
    .where("s.kind", "=", "safety")
    .where("s.told_at", "is not", null)
    .where("s.reopened_at", "is", null)
    .orderBy("s.told_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return stop?.id ?? null;
}
