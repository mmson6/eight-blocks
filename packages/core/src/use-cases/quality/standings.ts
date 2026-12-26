import type { UnitOfWork } from "../../ports/unit-of-work";
import {
  FIRST_SHOPS,
  nextStanding,
  periodsBefore,
  type Score,
  type ShopRecord,
  type Standing,
  type Stands,
  scoreOf,
  standingOf,
  standsAt,
} from "../../quality/scorecard";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { MenuShop } from "../menu";
import { oneByOne } from "../one-by-one";
import { promiseOf } from "../orders/clock";
import type { OrderRecord, Tx } from "../tx";

// The scorecard of a shop (Web 13.3), and what follows from it: every night we count the last ninety days anew.

/** An order that a customer waited for. Those that the customer cancelled are not in here. */
export interface OrderToScore
  extends Pick<OrderRecord, "number" | "fulfillment" | "pickupFrom" | "leavesOn" | "boxesLeaveAt"> {
  readonly placedAt: Date;
  /** On the shelf, handed over, or scanned by the mail for the first time. */
  readonly doneAt: Date | null;
  readonly cancelledByShop: boolean;
}
export interface SavedStanding {
  readonly standing: Standing;
  readonly since: PlainDate;
  readonly stands: Stands;
}
export type ExcusedBecause = "storm" | "outage";
export interface ExcusedDay {
  readonly day: PlainDate;
  readonly why: ExcusedBecause;
}

export interface Standings {
  /** Those that take orders, or only pause. */
  shops(): Promise<string[]>;
  /** With every day off of the last months, so nobody is late for a day on which the door was closed. */
  shop(id: string, since: PlainDate): Promise<MenuShop | null>;
  /** How many have ever opened in this city. */
  openedIn(marketId: string, now: Date): Promise<number>;
  orders(shopId: string, since: Date): Promise<OrderToScore[]>;
  /** Problems that count as the shop's mistake. */
  mistakes(
    shopId: string,
    since: Date,
  ): Promise<{ readonly number: string; readonly kind: string; readonly at: Date }[]>;
  /** What we asked the shop about a problem. */
  questions(
    shopId: string,
    since: Date,
  ): Promise<
    {
      readonly number: string;
      readonly askedAt: Date;
      readonly answerBy: Date;
      readonly answeredAt: Date | null;
    }[]
  >;
  saved(shopId: string): Promise<SavedStanding | null>;
  save(shopId: string, s: SavedStanding & { readonly countedOn: PlainDate }): Promise<void>;
  /** Days that count for nobody, the last one first. */
  excused(marketId: string): Promise<ExcusedDay[]>;
  excuse(marketId: string, day: ExcusedDay & { readonly by: string; readonly at: Date }): Promise<void>;
  countAgain(marketId: string, day: PlainDate): Promise<void>;
}

export interface Scorecard {
  readonly today: PlainDate;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly score: Score;
  readonly standing: Standing;
  readonly stands: Stands;
  /** So long the shop has to answer about a problem. */
  readonly withinHours: number;
  /** It is one of the first shops of its city: we call, and nothing happens by itself. */
  readonly isEarly: boolean;
}

/** Orders for the first day of the oldest period may have been placed so many days before. */
const PLACED_BEFORE_DAYS = 45;

/** The scorecard of a shop as of yesterday evening, and what was saved last night. */
export async function scorecardOf(
  tx: Tx,
  shopId: string,
  now: Date,
): Promise<{ readonly saved: SavedStanding | null; readonly card: Scorecard }> {
  const long = localTime(new Date(now.getTime() - 100 * 86_400_000), "UTC").day;
  const shop = await tx.standings.shop(shopId, long);
  if (!shop) throw new NotFound("roastery");
  const dayOf = (at: Date): PlainDate => localTime(at, shop.timeZone).day;
  const today = dayOf(now);
  const periods = periodsBefore(today);
  const since = new Date(now.getTime() - (90 + PLACED_BEFORE_DAYS) * 86_400_000);
  const record: ShopRecord = {
    orders: (await tx.standings.orders(shopId, since)).flatMap((o) => {
      const promised = promiseOf(o, shop, now);
      if (!promised) return [];
      return [
        {
          number: o.number,
          promisedOn: dayOf(promised),
          doneOn: o.doneAt && dayOf(o.doneAt),
          cancelledByShop: o.cancelledByShop,
        },
      ];
    }),
    mistakes: (await tx.standings.mistakes(shopId, since)).map((m) => ({
      number: m.number,
      kind: m.kind,
      on: dayOf(m.at),
    })),
    questions: (await tx.standings.questions(shopId, since)).flatMap((q) =>
      // It still has time.
      q.answeredAt === null && q.answerBy > now
        ? []
        : [
            {
              number: q.number,
              on: dayOf(q.askedAt),
              minutes: q.answeredAt
                ? Math.round((q.answeredAt.getTime() - q.askedAt.getTime()) / 60_000)
                : null,
              inTime: q.answeredAt !== null && q.answeredAt <= q.answerBy,
            },
          ],
    ),
  };
  const excused = new Set((await tx.standings.excused(shop.market.id)).map((d) => d.day));
  const [now30, before, earlier] = periods;
  const score = scoreOf(record, now30, excused);
  const counted = standingOf([score, scoreOf(record, before, excused), scoreOf(record, earlier, excused)]);
  const saved = await tx.standings.saved(shopId);
  const standing = nextStanding(saved?.standing ?? null, counted);
  const shopsHere = await tx.standings.openedIn(shop.market.id, now);
  return {
    saved,
    card: {
      today,
      ...now30,
      score,
      standing,
      stands: standsAt(standing, shopsHere),
      withinHours: shop.market.shopAnswerHours,
      isEarly: shopsHere <= FIRST_SHOPS,
    },
  };
}

export function makeStandings({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  /** Whoever stands somewhere else than yesterday hears it. In the first shops of a city we hear it, and call. */
  async function standAnew(tx: Tx, shopId: string): Promise<boolean> {
    const { saved, card } = await scorecardOf(tx, shopId, clock.now());
    const { standing, stands, today, isEarly } = card;
    const isOther = saved?.standing !== standing;
    if (!isOther && saved?.stands === stands) {
      await tx.standings.save(shopId, { ...saved, countedOn: today });
      return false;
    }
    await tx.standings.save(shopId, {
      standing,
      since: isOther ? today : (saved?.since ?? today),
      stands,
      countedOn: today,
    });
    const write = (what: "warned" | "behind" | "hidden" | "back") =>
      tx.outbox.add({
        kind: "email",
        email: "scorecard",
        about: { roasteryId: shopId, what, day: today },
      });
    if (stands !== "with_others" && stands !== saved?.stands) await write(stands);
    else if (stands === "with_others" && saved && saved.stands !== "with_others") await write("back");
    else if (isEarly && isOther && (standing === "behind" || standing === "hidden"))
      await tx.outbox.add({
        kind: "alarm",
        about: { what: "call_the_shop", roasteryId: shopId, standing },
      });
    else if (standing === "warned" && isOther) await write("warned");
    return true;
  }

  return {
    /** Every night. Returns how many shops stand somewhere else now. */
    async nightly(): Promise<number> {
      const shops = await unit.run(SYSTEM, (tx) => tx.standings.shops());
      return oneByOne(shops, async (id) => ((await unit.run(SYSTEM, (tx) => standAnew(tx, id))) ? 1 : 0));
    },
    /** The page of the shop, as of yesterday evening. */
    scorecard: (shopId: string): Promise<Scorecard> =>
      unit.look(SYSTEM, async (tx) => (await scorecardOf(tx, shopId, clock.now())).card),
  };
}
export type StandingsUseCases = ReturnType<typeof makeStandings>;

/** The oldest day that still counts for anybody. An older one needs no excuse. */
export const oldestExcuse = (today: PlainDate): PlainDate => addDays(today, -90);
