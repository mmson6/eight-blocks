import { type BagWish, getCoffee, giftDays } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useOneCoffee } from "../bag/checked";
import { useHere } from "../me/visitor";
import { gift } from "./typed";

type Get = "shipping";
const BOX: Get = "shipping";

/** The coffee of a gift, the roasts that it can be in, and what it costs with its box. */
export function useGift() {
  const g = gift.useNow();
  const here = useHere();
  const page = useAsk(
    getCoffee,
    {
      params: { shop: g.coffee?.shop ?? "", coffee: g.coffee?.slug ?? "" },
      query: { near: here?.near },
    },
    { keep: true, when: g.coffee !== null, last: true },
  );
  const c = page.data;
  const sizes = (c?.sizes ?? []).filter((s) => s.fromRoast);
  const size = sizes.find((s) => s.variantId === g.sizeId) ?? sizes[0];
  const days = useAsk(
    giftDays,
    { query: { variantId: size?.variantId ?? "", quantity: g.quantity } },
    { when: Boolean(size), last: true },
  );
  const day = days.data?.days.find((d) => d.on === g.on) ?? days.data?.days[0];
  const grinds = size?.grinds ?? [];
  // The friend picks the grind. Until then the bag stays whole.
  const grind = g.how === "know" ? (grinds.find((x) => x === g.grind) ?? grinds[0]) : "whole_bean";
  const wish: BagWish | null =
    size && day
      ? {
          variantId: size.variantId,
          grind: (grind ?? "whole_bean") as BagWish["grind"],
          quantity: g.quantity,
          from: "roast",
          saw: null,
          notBefore: day.on,
        }
      : null;
  const sums = useOneCoffee(wish, c?.shop.id ?? "", BOX);
  return { g, page, coffee: c, sizes, size, days, day, grind, grinds, wish, sums };
}
