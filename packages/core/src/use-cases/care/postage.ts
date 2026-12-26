import { orWithout } from "../../ports/helper-silent";
import type { Address, ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { ESTIMATED_GRAMS, type OwnBox, sizeFor } from "../../pricing/parcel";
import type { Clock } from "../../shared/clock";
import { addDays, type PlainDate, plainDate } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import { allOf, oneByOne } from "../one-by-one";
import type { Tx } from "../tx";

// What a box costs before anybody has typed an address (`shipping_estimate`): once a week for each shop that ships, and
// at once when a shop begins to ship.

export interface PostagePrice {
  readonly upToGrams: number;
  readonly cents: number;
  readonly daysMin: number;
  readonly daysMax: number;
}
export interface ShopThatShips {
  readonly shopId: string;
  readonly from: Address;
  /** The middle of its market. */
  readonly to: Address;
  readonly known: readonly PostagePrice[];
  /** The boxes it has measured. */
  readonly boxes: readonly OwnBox[];
}

export interface PostagePrices {
  /** Shops that ship and whose prices are missing or were asked before this day. */
  toAsk(before: PlainDate): Promise<string[]>;
  shop(shopId: string): Promise<ShopThatShips | null>;
  save(shopId: string, prices: readonly PostagePrice[], on: PlainDate): Promise<void>;
}

export interface PostageDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly labels: Pick<ShippingLabels, "price">;
}

const ASK_AFTER_DAYS = 6;
/** One of us hears about it when a price moved by more than this. */
const WORTH_A_WORD = 100;

const utcToday = (clock: Clock): PlainDate => plainDate(clock.now().toISOString().slice(0, 10));

export function makePostagePrices({ unit, clock, labels }: PostageDeps) {
  /** Returns how much the price moved that moved most. Null: this shop does not ship. */
  const ask = async (shopId: string): Promise<number | null> => {
    const shop = await unit.run(SYSTEM, (tx) => tx.postagePrices.shop(shopId));
    if (!shop) return null;
    const prices: PostagePrice[] = [];
    for (const grams of ESTIMATED_GRAMS) {
      const parcel = { grams, size: sizeFor(shop.boxes, grams) };
      const { price, daysMin, daysMax } = await labels.price({ from: shop.from, to: shop.to, parcel });
      prices.push({ upToGrams: grams, cents: price, daysMin, daysMax });
    }
    await unit.run(SYSTEM, (tx) => tx.postagePrices.save(shopId, prices, utcToday(clock)));
    const moved = prices.map((p) => {
      const before = shop.known.find((k) => p.upToGrams <= k.upToGrams);
      return before ? Math.abs(p.cents - before.cents) : 0;
    });
    return Math.max(0, ...moved);
  };
  return {
    /** The owner switched shipping on, or the shop moved. */
    ofShop: ask,
    /** Every night: the shops whose prices are a week old. */
    async weekly(): Promise<number> {
      const today = utcToday(clock);
      const shops = await unit.run(SYSTEM, (tx) => tx.postagePrices.toAsk(addDays(today, -ASK_AFTER_DAYS)));
      let moved = 0;
      const askAll = () =>
        oneByOne(shops, async (shopId) => {
          // If the service is silent, last week's prices stay, and we ask again tomorrow night.
          const most = await orWithout(() => ask(shopId), null);
          if (most === null) return 0;
          if (most > WORTH_A_WORD) moved += 1;
          return 1;
        });
      const tellUs = async () => {
        if (moved === 0) return;
        await unit.run(SYSTEM, (tx) =>
          tx.outbox.add({
            kind: "alarm",
            about: { what: "postage_moved", shops: String(moved), day: today },
          }),
        );
      };
      return allOf(askAll, tellUs);
    },
  };
}
