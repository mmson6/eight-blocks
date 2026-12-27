import type { BagWish, ShopChoice } from "@eightblocks/contracts";

// The bag lies in this browser until it is paid. It holds what somebody wants and what they saw, no name and no
// address. The server is asked for every price and every date anew (Web 2.1).

export const BAG_COOKIE = "eb_bag";

export interface BagInBrowser {
  readonly lines: readonly BagWish[];
  readonly shops: readonly ShopChoice[];
}
export const EMPTY_BAG: BagInBrowser = { lines: [], shops: [] };

const GRINDS = { w: "whole_bean", d: "drip", e: "espresso", f: "french_press" } as const;
const GRIND_LETTER = Object.fromEntries(Object.entries(GRINDS).map(([k, v]) => [v, k])) as Record<
  string,
  string
>;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** "id~w~2~r~2200~2027-04-20!…" and after a "*" the choices for each shop: "id~s~2!…" */
export function writeBag(bag: BagInBrowser): string {
  const lines = bag.lines.map((l) =>
    [
      l.variantId,
      GRIND_LETTER[l.grind],
      l.quantity,
      l.from === "shelf" ? "s" : "r",
      l.saw?.priceCents ?? "",
      l.saw?.day ?? "",
      ...(l.notBefore ? [l.notBefore] : []),
    ].join("~"),
  );
  const shops = bag.shops.map((s) =>
    [s.roasteryId, s.get === "shipping" ? "s" : "p", s.trips === "two" ? 2 : 1].join("~"),
  );
  return `${lines.join("!")}*${shops.join("!")}`;
}

/** Whatever stands there: what cannot be read is left out. */
export function readBag(raw: string | undefined): BagInBrowser {
  const [lines = "", shops = ""] = safe(raw).split("*");
  return {
    lines: lines.split("!").flatMap((text): BagWish[] => {
      const [variantId = "", grind = "", quantity = "", from, price = "", day = "", later = ""] =
        text.split("~");
      const count = Number(quantity);
      const ground = GRINDS[grind as keyof typeof GRINDS];
      if (!UUID.test(variantId) || !ground || !Number.isInteger(count) || count < 1 || count > 20) return [];
      const isDay = (text: string) => /^\d{4}-\d\d-\d\d$/.test(text);
      const saw = /^\d+$/.test(price) ? { priceCents: Number(price), day: isDay(day) ? day : null } : null;
      return [
        {
          variantId,
          grind: ground,
          quantity: count,
          from: from === "s" ? "shelf" : "roast",
          saw,
          // Only a gift waits for a later roast (Web 12.9).
          ...(isDay(later) ? { notBefore: later } : {}),
        },
      ];
    }),
    shops: shops.split("!").flatMap((text): ShopChoice[] => {
      const [roasteryId = "", get, trips] = text.split("~");
      return UUID.test(roasteryId)
        ? [{ roasteryId, get: get === "s" ? "shipping" : "pickup", trips: trips === "2" ? "two" : "one" }]
        : [];
    }),
  };
}

function safe(raw: string | undefined): string {
  try {
    return decodeURIComponent(raw ?? "");
  } catch {
    return "";
  }
}

export const bagsIn = (bag: BagInBrowser): number => bag.lines.reduce((n, l) => n + l.quantity, 0);

/** The same coffee in the same size, grind and roast is one line. */
const same = (a: BagWish, b: BagWish): boolean =>
  a.variantId === b.variantId && a.grind === b.grind && a.from === b.from;

export function withLine(bag: BagInBrowser, line: BagWish): BagInBrowser {
  const there = bag.lines.some((l) => same(l, line));
  return {
    ...bag,
    lines: there
      ? bag.lines.map((l) =>
          same(l, line) ? { ...line, quantity: Math.min(20, l.quantity + line.quantity) } : l,
        )
      : [...bag.lines, line].slice(0, 30),
  };
}

/** Changes the line at this place. Zero bags takes it out. */
export const changeLine = (bag: BagInBrowser, at: number, change: Partial<BagWish>): BagInBrowser => ({
  ...bag,
  lines: bag.lines.flatMap((l, i) => {
    if (i !== at) return [l];
    const next = { ...l, ...change };
    return next.quantity < 1 ? [] : [next];
  }),
});

export const withShop = (bag: BagInBrowser, choice: ShopChoice): BagInBrowser => ({
  ...bag,
  shops: [...bag.shops.filter((s) => s.roasteryId !== choice.roasteryId), choice],
});
