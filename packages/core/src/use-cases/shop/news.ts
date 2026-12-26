import {
  mayWriteAgainAt,
  morningAfter,
  NEWS_IN_30_DAYS,
  type NewsAbout,
  newsProblem,
} from "../../directory/shop-news";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { canBeBought, type MenuCoffee } from "../menu";
import type { Member } from "../orders/shop";
import type { Follower, Stop } from "../telling/morning";
import type { Tx } from "../tx";

// "Write to your followers" (Web 13.2). Whoever may do it has come through the door for managers. It waits for eight in the
// morning, where everybody hears one thing a day at most (`telling/morning`), and until then it can be taken back.

export interface NewsRecord {
  readonly id: string;
  readonly shopId: string;
  readonly about: NewsAbout;
  readonly coffeeId: string | null;
  readonly body: string;
  readonly writtenAt: Date;
  readonly goesOutOn: PlainDate;
  /** Null: nobody has it yet. */
  readonly wentOutAt: Date | null;
  readonly people: number;
}
export interface NewsWish {
  readonly about: NewsAbout;
  readonly coffeeId: string | null;
  readonly body: string;
}

export interface ShopWords {
  /** The last one first. */
  ofShop(shopId: string): Promise<NewsRecord[]>;
  /** False: two in thirty days are the most. */
  add(
    news: Omit<NewsRecord, "id" | "wentOutAt" | "people"> & { readonly writtenBy: string },
  ): Promise<boolean>;
  /** Only what nobody has read. */
  takeBack(shopId: string, id: string): Promise<boolean>;
  /** News of a city that went out on one of these days, or go out today. */
  toTell(marketId: string, from: PlainDate, until: PlainDate): Promise<NewsRecord[]>;
  wentOut(id: string, people: number, at: Date): Promise<void>;
}

export interface NewsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Pick<Secrets, "fingerprint">;
}

/** Whoever switched news on for this shop and has not stopped them. */
export const hearsNews = (
  followers: readonly Follower[],
  shopId: string,
  stopped: (email: string, topic: string, shopId: string) => boolean,
): string[] => [
  ...new Set(
    followers
      .filter((f) => f.shopId === shopId && f.newCoffee && !stopped(f.email, "new_coffee", shopId))
      .map((f) => f.email.toLowerCase()),
  ),
];

export function makeShopWords({ unit, clock, secrets }: NewsDeps) {
  const coffeesOf = async (tx: Tx, shopId: string): Promise<MenuCoffee[]> =>
    (await tx.shopping.menuOf(shopId)).filter(canBeBought);
  async function readersOf(tx: Tx, shopId: string, marketId: string): Promise<number> {
    const followers = (await tx.telling.followers(marketId)).filter((f) => f.shopId === shopId);
    const hashOf = (email: string) => secrets.fingerprint(email.toLowerCase());
    const stops = await tx.telling.stops([...new Set(followers.map((f) => hashOf(f.email)))]);
    const isStopped = (email: string, topic: string) =>
      stops.some((s: Stop) => s.who === hashOf(email) && stopCounts(s, topic, shopId));
    return hearsNews(followers, shopId, isStopped).length;
  }
  const check = (wish: NewsWish, coffees: readonly MenuCoffee[]): void => {
    const coffee = coffees.find((c) => c.id === wish.coffeeId);
    if (wish.coffeeId && !coffee) throw new Refused("invalid_request", { why: "no_coffee" });
    const why = newsProblem({ about: wish.about, hasCoffee: coffee !== undefined, body: wish.body });
    if (why) throw new Refused("invalid_request", { why });
  };
  const shopOf = async (tx: Tx, shopId: string) => {
    const [shop] = await tx.shopping.shops([shopId]);
    if (!shop) throw new NotFound("roastery");
    return shop;
  };

  return {
    /** Everything on 13.2. */
    page: (shopId: string) =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const shop = await shopOf(tx, shopId);
        const all = await tx.shopWords.ofShop(shopId);
        const here = localTime(now, shop.timeZone);
        return {
          shop,
          today: here.day,
          readers: await readersOf(tx, shopId, shop.market.id),
          coffees: await coffeesOf(tx, shopId),
          goesOutOn: morningAfter(here),
          mayWriteAt: mayWriteAgainAt(
            all.map((n) => n.writtenAt),
            now,
          ),
          most: NEWS_IN_30_DAYS,
          news: all,
        };
      }),

    write: (m: Member, wish: NewsWish): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const shop = await shopOf(tx, m.shopId);
        if (!shop.takesOrders) throw new Refused("shop_paused");
        check(wish, await coffeesOf(tx, m.shopId));
        const done = await tx.shopWords.add({
          shopId: m.shopId,
          about: wish.about,
          coffeeId: wish.coffeeId,
          body: wish.body.trim(),
          writtenAt: now,
          goesOutOn: morningAfter(localTime(now, shop.timeZone)),
          writtenBy: m.userId,
        });
        if (!done) throw new Refused("too_often", { why: "two_a_month" });
      }),

    /** "Send me a test": the same email, now, only to whoever writes it. */
    test: (m: Member, wish: NewsWish, email: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        check(wish, await coffeesOf(tx, m.shopId));
        const at = clock.now();
        await tx.outbox.add({
          kind: "email",
          email: "shop_words",
          about: {
            to: email,
            roasteryId: m.shopId,
            about: wish.about,
            coffeeId: wish.coffeeId ?? "",
            body: wish.body.trim(),
            test: at.toISOString(),
          },
        });
      }),

    takeBack: (shopId: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.shopWords.takeBack(shopId, id))) throw new Refused("too_late", { why: "went_out" });
      }),
  };
}
export type ShopWordsUseCases = ReturnType<typeof makeShopWords>;

export const stopCounts = (s: Stop, topic: string, shopId: string | null): boolean =>
  s.topic === "everything" || (s.topic === topic && (s.shopId === null || s.shopId === shopId));
