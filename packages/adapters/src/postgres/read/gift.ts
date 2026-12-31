import {
  bestDays,
  boxArrives,
  dayOfBag,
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
import { type BoxNow, boxesOf, CANNOT_LEAVE, NEVER_CAME } from "../open-matters";
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";

/**
 * `asks`: nobody has said where it goes. `held`: it cannot leave the shop, and the giver says what happens now. `back`: the same, because the mail brings
 * it back. `over`: it does not come anymore.
 */
export type GiftState = "asks" | "answered" | "held" | "on_the_way" | "back" | "there" | "over";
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
      const then = await whereIs(trx, first.id);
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
      const { state, tracking, box } = order === first ? then : await whereIs(trx, order.id);
      // The one that is with them already. A new bag that has come is the better news.
      const theirs =
        order !== first && state !== "there" ? { id: first.id, state: then.state } : { id: order.id, state };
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
        doNotDrink: await unsafe(trx, theirs),
        /** They get another bag for the first one. */
        isNewBag: order !== first,
        first:
          order === first
            ? null
            : {
                why: whyAnother(again),
                state: then.state,
              },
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
        box,
        // A gift is always shipped. Only a box that came back can be picked up, by whoever paid for it.
        byHand: order.fulfillment === "pickup",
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

function whyAnother(
  again: { readonly replaces_stop_id: string | null; readonly reason: string | null } | undefined,
) {
  if (again?.replaces_stop_id) return "roast" as const;
  if (again?.reason === "late") return "late" as const;
  return NEVER_THERE.includes(again?.reason ?? "") ? ("never_came" as const) : ("not_right" as const);
}

async function whereIs(
  trx: Scoped,
  id: string,
): Promise<{ readonly state: GiftState; readonly tracking: string | null; readonly box: BoxNow | null }> {
  const o = await trx
    .selectFrom("orders as o")
    .select([
      "o.status",
      "o.fulfilled_at",
      "o.waits_for_address",
      NEVER_CAME.as("never_came"),
      CANNOT_LEAVE.as("cannot_leave"),
    ])
    .where("o.id", "=", id)
    .executeTakeFirstOrThrow();
  const box = (await boxesOf(trx, [id])).get(id) ?? null;
  const hasLeft = box !== null && box.status !== "label";
  const goesBack = box?.status === "returning" || box?.status === "returned";
  const numbered = hasLeft
    ? await trx
        .selectFrom("shipment")
        .select("tracking_number")
        .where("order_id", "=", id)
        .where("status", "not in", ["buying", "label", "cancelled"])
        .orderBy("created_at", "desc")
        .limit(1)
        .executeTakeFirst()
    : undefined;
  // The giver has the money, or another bag comes instead. A box that had left by then comes all the same.
  const isOver = ["cancelled", "refunded", "fulfilled"].includes(o.status);
  const state = ((): GiftState => {
    if (o.fulfilled_at) return o.never_came ? "over" : "there";
    if (o.status === "shipped" || (isOver && hasLeft)) {
      if (goesBack) return isOver ? "over" : "back";
      return box?.status === "delivered" ? "there" : "on_the_way";
    }
    if (isOver) return "over";
    if (o.waits_for_address) return "asks";
    if (!o.cannot_leave) return "answered";
    return box?.status === "returned" ? "back" : "held";
  })();
  return { state, tracking: numbered?.tracking_number ?? null, box };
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
