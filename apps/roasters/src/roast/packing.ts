import type { PackBag, RoastPlan } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// The packing table: coffee by coffee, and in each one grind after the other, because nobody wants to change the grinder twice (roasters 4.8). The
// stickers come out of the printer in the same order.

export interface PackCard {
  readonly key: string;
  readonly name: string;
  /** "2 × 12 oz (340 g)" */
  readonly line: string;
  /** Something else belongs to this order that is roasted only on that day. */
  readonly restOn: string | null;
  readonly bags: readonly { readonly item: string; readonly bag: number }[];
  readonly isPacked: boolean;
  readonly get: PackBag["get"];
  readonly gift: boolean;
}
export interface PackGrind {
  readonly grind: string;
  readonly cards: readonly PackCard[];
}
export interface PackGroup {
  readonly product: string;
  readonly name: string;
  readonly color: string;
  readonly done: number;
  readonly of: number;
  readonly grinds: readonly PackGrind[];
}

export function groupsOf(plan: RoastPlan): readonly PackGroup[] {
  const colors = new Map(plan.coffees.map((c) => [c.id, c.look.color as string]));
  const products = [...new Set([...plan.coffees.map((c) => c.id), ...plan.bagsToPack.map((b) => b.product)])];
  return products.flatMap((product): PackGroup[] => {
    const bags = plan.bagsToPack.filter((b) => b.product === product);
    const [first] = bags;
    if (!first) return [];
    const grinds = [...new Set(bags.map((b) => b.grind))].map((grind): PackGrind => {
      const some = bags.filter((b) => b.grind === grind);
      const items = [...new Set(some.map((b) => b.item))];
      return {
        grind: w.sentence(w.grind(grind)),
        cards: items.flatMap((item): PackCard[] => {
          const mine = some.filter((b) => b.item === item);
          const [one] = mine;
          if (!one) return [];
          return [
            {
              key: item,
              name: one.name,
              line: `${mine.length > 1 ? `${mine.length} × ` : ""}${w.bothWeights(one.size)}`,
              restOn: one.waitsFor,
              bags: mine.map((b) => ({ item: b.item, bag: b.bag })),
              isPacked: mine.every((b) => b.packed !== null),
              get: one.get,
              gift: one.gift,
            },
          ];
        }),
      };
    });
    return [
      {
        product,
        name: first.coffee,
        color: colors.get(product) ?? "straw",
        done: bags.filter((b) => b.packed !== null).length,
        of: bags.length,
        grinds,
      },
    ];
  });
}

/** Bags that nobody ordered here: for their own website, for cafés, for the shelf. Only this device knows their ticks. */
export interface OwnLine {
  readonly key: string;
  readonly where: "Your website" | "Cafés" | "Your shelf";
  readonly name: string;
  readonly line: string;
  readonly color: string;
  readonly bags: number;
  readonly product: string | null;
}
export function ownOf(plan: RoastPlan): readonly OwnLine[] {
  const colorOf = (name: string) => plan.coffees.find((c) => c.name === name)?.look.color ?? "straw";
  const extra = (where: "Your website" | "Your shelf", key: "website" | "shelf") =>
    plan.coffees.flatMap((c): OwnLine[] => {
      const bags = Math.round(c.extra[key] / Math.max(1, c.stepGrams));
      return bags > 0
        ? [
            {
              key: `${key} ${c.id}`,
              where,
              name: `${bags} × ${w.shortCoffee(c.name)}`,
              line: `${w.weight(c.stepGrams)} each`,
              color: c.look.color,
              bags,
              product: c.id,
            },
          ]
        : [];
    });
  const cafes = plan.businesses.flatMap((b) =>
    b.lines.map(
      (l): OwnLine => ({
        key: `cafe ${b.number} ${l.name}`,
        where: "Cafés",
        name: `${l.bags} × ${w.shortCoffee(l.name)}`,
        line: `5 lb, for ${b.company}`,
        color: colorOf(l.name),
        bags: l.bags,
        product: null,
      }),
    ),
  );
  const others = plan.coffees.flatMap((c): OwnLine[] =>
    c.extra.wholesale > 0
      ? [
          {
            key: `wholesale ${c.id}`,
            where: "Cafés",
            name: w.shortCoffee(c.name),
            line: `${Number((c.extra.wholesale / 453.592_37).toFixed(2))} lb for other cafés`,
            color: c.look.color,
            bags: 1,
            product: null,
          },
        ]
      : [],
  );
  return [...extra("Your website", "website"), ...cafes, ...others, ...extra("Your shelf", "shelf")];
}
