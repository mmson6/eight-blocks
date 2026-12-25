import type { Cents } from "../../shared/money";
import { NotFound } from "../../shared/refused";
import type { Member } from "../orders/shop";
import { asPerson, type ShopToolDeps } from "./coffees";

// Mugs, filters, gift cards: shown on the page and in the "ready" email, paid at the counter of the shop (Web 8.22).

export interface GoodRecord {
  readonly id: string | null;
  readonly name: string;
  readonly price: Cents;
  /** "From $10" */
  readonly from: boolean;
  readonly shown: boolean;
  /** undefined: the picture stays as it is. */
  readonly photo?: string;
}
export type WishedFor = "shopify" | "square" | "bank" | "sell_goods";

export interface Goods {
  save(shopId: string, good: GoodRecord): Promise<string>;
  delete(shopId: string, id: string): Promise<boolean>;
  /** "I would": how many shops ask for a thing that we do not have. */
  wish(shopId: string, feature: WishedFor, note: string | null, by: string): Promise<void>;
}

export const makeSaveGood =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, good: Omit<GoodRecord, "photo"> & { readonly upload: string | null }): Promise<string> =>
    unit.run(asPerson(m), async (tx) => {
      const { upload, ...rest } = good;
      const [photo] = upload ? await tx.uploads.use([upload], "shop", clock.now()) : [];
      return tx.goods.save(m.shopId, photo ? { ...rest, photo } : rest);
    });

export const makeDeleteGood =
  ({ unit }: ShopToolDeps) =>
  (m: Member, id: string): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      if (!(await tx.goods.delete(m.shopId, id))) throw new NotFound("good");
    });

export const makeWouldLike =
  ({ unit }: ShopToolDeps) =>
  (m: Member, feature: WishedFor, note: string | null): Promise<void> =>
    unit.run(asPerson(m), (tx) => tx.goods.wish(m.shopId, feature, note, m.userId));
