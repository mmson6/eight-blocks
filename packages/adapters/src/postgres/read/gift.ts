import {
  bestDays,
  giftOpenUntil,
  localTime,
  NotFound,
  type PlainDate,
  readGiftWord,
  type Secrets,
} from "@eightblocks/core";
import { withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu } from "../menu";
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";

/** `asks`: nobody has said where it goes. `over`: it does not come any more. */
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
      const [order] = link ? await loadOrders(trx, now, [link.orderId]) : [];
      const gift = order?.gift;
      // Another letter went to another address, or the giver has typed it.
      if (!link || !order || !gift?.asked || gift.asked.letter !== link.letter) throw new NotFound("gift");
      const item = order.items[0];
      const [coffee] = await loadMenu(trx, now, {
        variantIds: order.items.map((i) => i.variantId),
        everything: true,
      });
      const box = await trx
        .selectFrom("shipment")
        .select(["tracking_number", "expected_on", "status"])
        .where("order_id", "=", order.id)
        .where("status", "not in", ["buying", "label", "cancelled"])
        .orderBy("created_at", "desc")
        .limit(1)
        .executeTakeFirst();
      const isOver = ["cancelled", "refunded"].includes(order.status);
      const state: GiftState = isOver
        ? "over"
        : order.waitsForAddress
          ? "asks"
          : order.status === "fulfilled"
            ? "there"
            : order.status === "shipped"
              ? "on_the_way"
              : "answered";
      const roastedOn: PlainDate | null = item?.roastedOn ?? order.roastOn;
      const isTheirs = gift.answeredBy === "friend";
      const photo = coffee?.photos[0];
      return {
        state,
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
          isTheirs && order.status === "placed" && order.changeUntil !== null && now < order.changeUntil,
        grind: isTheirs ? (item?.grind ?? null) : null,
        address: isTheirs ? order.shipTo : null,
        byGiver: gift.answeredBy === "giver",
        tracking: box?.tracking_number ?? null,
      };
    }),
  );
