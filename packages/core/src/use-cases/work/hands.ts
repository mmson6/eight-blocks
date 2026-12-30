import type { OpenRoast } from "../../orders/bag";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { Who } from "../../shared/who";
import type { MenuCoffee } from "../menu";
import { changed } from "../orders/changed";
import { type Member, type TapTime, tappedAt } from "../orders/shop";
import { planNext, skipTurn } from "../regular/plan";
import type { Tx } from "../tx";
import type { WorkDeps } from "./day";

// What several people do at the same time, each with a device of their own (docs/decisions/0040): ticks at the packing table, the order of the
// roast, what is weighed and in the roaster, what the label printer has printed last, and one roast without a coffee.

const asMember = (m: Member): Who => ({ kind: "user", userId: m.userId });

export interface PackedBag {
  readonly itemId: string;
  /** 2 is the second bag of "2 × Marcala". Of a set, every coffee in it has a bag of its own. */
  readonly bag: number;
}
export interface BatchPlace {
  readonly roastId: string;
  /** Of a coffee, or of a blend that only one café gets. That one is no product. */
  readonly productId: string;
  readonly number: number;
}
/** What a page asks once. */
export interface Habits {
  /** Minutes after midnight. null: nobody knows when the mail comes. */
  readonly mailComesAt?: number | null;
  readonly stickerWithAddress?: boolean;
}
export interface Hands {
  /** What does not belong to this shop is left out. */
  tick(
    shopId: string,
    bags: readonly PackedBag[],
    o: { readonly packed: boolean; readonly by: string; readonly at: Date },
  ): Promise<void>;
  sortRoast(shopId: string, productIds: readonly string[]): Promise<void>;
  /** The green coffee of a batch is weighed, or a batch is only ticked off. */
  putIn(
    shopId: string,
    batch: BatchPlace & { readonly greenLb: number | null },
    by: string,
    at: Date,
  ): Promise<void>;
  takeOut(shopId: string, batch: BatchPlace): Promise<void>;
  /** Both weights of a blend for one café. False: it is a coffee of the shop, and belongs into its roast log. */
  weighForCafe(
    shopId: string,
    batch: BatchPlace & { readonly greenLb: number; readonly roastedLb: number },
    by: string,
    at: Date,
  ): Promise<boolean>;
  printed(shopId: string, what: "stickers" | "labels", at: Date): Promise<void>;
  habits(shopId: string, h: Habits): Promise<void>;
  counted(shopId: string, by: string, at: Date): Promise<void>;
  leaveOut(roastId: string, productId: string, by: string, at: Date): Promise<void>;
  /** From this roast, or from all that are still open. False: it was in all of them. */
  putBack(productId: string, roastId: string | null): Promise<boolean>;
  /** Regular orders whose next bag of this coffee comes out of this roast. */
  regularsIn(roastId: string, productId: string): Promise<readonly string[]>;
}

/** The next roast of a coffee, and the one after it. */
const nextTwo = (coffee: MenuCoffee | undefined): readonly [OpenRoast | null, OpenRoast | null] => [
  coffee?.roasts[0] ?? null,
  coffee?.roasts[1] ?? null,
];

export function makeHands({ unit, clock }: WorkDeps) {
  const change = <T>(m: Member, work: (tx: Tx, now: Date) => Promise<T>): Promise<T> =>
    unit.run(asMember(m), (tx) => work(tx, clock.now()));
  const mustHave = async (tx: Tx, m: Member, roastId: string) => {
    const roast = await tx.roasts.get(roastId);
    if (roast.roasteryId !== m.shopId) throw new NotFound("roast");
    return roast;
  };

  return {
    /** One tick, or all bags of a coffee at once (rule 24). */
    tick: (m: Member, bags: readonly PackedBag[], packed: boolean, when: TapTime = {}): Promise<void> =>
      change(m, (tx, now) =>
        tx.hands.tick(m.shopId, bags, { packed, by: m.userId, at: tappedAt(now, when) }),
      ),

    /** It stays for the next roast, too. */
    sortRoast: (m: Member, productIds: readonly string[]): Promise<void> =>
      change(m, (tx) => tx.hands.sortRoast(m.shopId, [...new Set(productIds)])),

    putIn: (
      m: Member,
      batch: BatchPlace & { readonly greenLb: number | null },
      when: TapTime = {},
    ): Promise<void> =>
      change(m, async (tx, now) => {
        const roast = await mustHave(tx, m, batch.roastId);
        // Its last batch was ticked off, and somebody has pressed "Everything is roasted" in the meantime.
        if (roast.status === "cancelled") throw new Refused("changed_meanwhile", { status: roast.status });
        await tx.hands.putIn(m.shopId, batch, m.userId, tappedAt(now, when));
      }),
    takeOut: (m: Member, batch: BatchPlace): Promise<void> =>
      change(m, async (tx) => {
        await mustHave(tx, m, batch.roastId);
        await tx.hands.takeOut(m.shopId, batch);
      }),

    weighForCafe: (
      m: Member,
      batch: BatchPlace & { readonly greenLb: number; readonly roastedLb: number },
      when: TapTime = {},
    ): Promise<boolean> =>
      change(m, async (tx, now) => {
        await mustHave(tx, m, batch.roastId);
        if (batch.roastedLb > batch.greenLb) throw new Refused("invalid_request", { field: "roastedLb" });
        return tx.hands.weighForCafe(m.shopId, batch, m.userId, tappedAt(now, when));
      }),

    habits: (m: Member, h: Habits): Promise<void> => change(m, (tx) => tx.hands.habits(m.shopId, h)),
    /** "That is right": the shelf before closing (roasters 2.9). What was missing has been handed over by the count before. */
    counted: (m: Member): Promise<void> => change(m, (tx, now) => tx.hands.counted(m.shopId, m.userId, now)),

    printed: (m: Member, what: "stickers" | "labels"): Promise<void> =>
      change(m, (tx, now) => tx.hands.printed(m.shopId, what, now)),

    /**
     * "Only for this roast" (roasters 5.3). Nobody can order it for the next roast any more. For the one after that it is there again by
     * itself. Bags that are ordered stay in it. Regular orders skip this turn, and we say why.
     */
    soldOutOnce: (
      m: Member,
      productId: string,
    ): Promise<{ readonly without: PlainDate; readonly backFor: PlainDate | null }> =>
      change(m, async (tx, now) => {
        const c = await tx.catalog.get(m.shopId, productId);
        const [size] = c.sizes;
        const [coffee] = size ? await tx.shopping.menu([size.id]) : [];
        const [roast, after] = nextTwo(coffee);
        if (!roast || c.saleState !== "on_sale")
          throw new Refused("changed_meanwhile", { saleState: c.saleState });
        await tx.hands.leaveOut(roast.id, productId, m.userId, now);
        for (const id of await tx.hands.regularsIn(roast.id, productId)) {
          const r = await tx.regulars.get(id);
          const turn = r && (await tx.regulars.openTurn(id));
          if (!r || turn?.roastId !== roast.id) continue;
          await skipTurn(tx, r, turn, "sold_out", now);
          await planNext(tx, r, now);
        }
        await changed(tx, m, null, "sold_out_once", { coffee: c.name, page: `/coffees/${c.id}` });
        return { without: roast.roastOn, backFor: after?.roastOn ?? null };
      }),
    /** On sale for that roast after all. */
    backForIt: (m: Member, productId: string): Promise<void> =>
      change(m, async (tx) => {
        const c = await tx.catalog.get(m.shopId, productId);
        if (await tx.hands.putBack(productId, null))
          await changed(tx, m, null, "on_sale", { coffee: c.name, page: `/coffees/${c.id}` });
      }),
  };
}
