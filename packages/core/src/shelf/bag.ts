import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";
import { cupsIn, daysPerBag, LOOK_BACK_DAYS, leftAtHome, whenGone } from "./at-home";

// One bag on somebody's shelf (App group 6). What they bought here stands there by itself. What is in it today is worked out when
// somebody looks, from the last time they counted.

/** "Finished it", "I froze it", "Gave it away", "Take it off" (App 6.5). */
export const BAG_STATES = ["open", "frozen", "finished", "given_away", "taken_off"] as const;
export type BagState = (typeof BAG_STATES)[number];

export interface HomeBag {
  readonly id: string;
  /** All bags of one line are one of these. */
  readonly grams: number;
  readonly roastedOn: PlainDate;
  /** Since then it is in the house. */
  readonly since: PlainDate;
  /** What was in it on the morning of this day, when somebody last changed something on the shelf. Null: nobody has yet. */
  readonly counted: { readonly cups: number; readonly on: PlainDate } | null;
  readonly state: BagState;
  readonly frozenOn: PlainDate | null;
  /** Days in the freezer that are over. */
  readonly frozenDays: number;
  /** Days after the roast, as the roastery says. */
  readonly best: { readonly from: number; readonly until: number } | null;
}

/** An empty bag leaves the shelf by itself after so many days. Until then somebody can say how it was. */
const EMPTY_STAYS_DAYS = 7;

/** What a roastery did not say: from one week after the roast to four. */
const USUAL_BEST = { from: 7, until: 28 } as const;

/** Coffee does not get older in the freezer. So we count as if it had been roasted later. */
const freshSince = (b: HomeBag, today: PlainDate): PlainDate =>
  addDays(b.roastedOn, b.frozenDays + (b.frozenOn ? Math.max(0, daysBetween(b.frozenOn, today)) : 0));

export interface BagNow {
  readonly cups: number;
  /** Null: it is in the freezer, or past its best, and nobody knows. */
  readonly runsOutOn: PlainDate | null;
  readonly daysOld: number;
  readonly best: { readonly from: PlainDate; readonly until: PlainDate };
}

export interface ShelfNow {
  readonly bags: ReadonlyMap<string, BagNow>;
  /** From then on there is no coffee in the house. */
  readonly allGoneOn: PlainDate | null;
  /** So many days one 12 oz bag lasts them. */
  readonly perBag: number;
}

/** What is in each bag today, and until when it lasts. */
export function shelfNow(o: {
  /** Also those that are over: how fast somebody drinks is learned from them. */
  readonly bags: readonly HomeBag[];
  /** Their answer to "How long does a bag last you?". */
  readonly answer: number | null;
  /** Cups that were made with the timer, by day. */
  readonly brewed?: ReadonlyMap<PlainDate, number>;
  readonly today: PlainDate;
}): ShelfNow {
  const { today } = o;
  const drunkHere = (b: HomeBag) =>
    (b.state === "open" || b.state === "finished") && b.frozenDays === 0 && b.frozenOn === null;
  const perBag = daysPerBag(
    o.answer,
    o.bags
      .filter((b) => drunkHere(b) && daysBetween(b.since, today) <= LOOK_BACK_DAYS)
      .map((b) => ({ on: b.since, cups: cupsIn(b.grams) })),
  );
  const here = o.bags.filter((b) => b.state === "open" || b.state === "frozen");
  const open = here
    .filter((b) => b.state === "open")
    .map((b) => ({
      id: b.id,
      roastedOn: freshSince(b, today),
      since: b.counted?.on ?? b.since,
      cupsLeft: b.counted?.cups ?? cupsIn(b.grams),
      bestUntilDay: (b.best ?? USUAL_BEST).until,
    }));
  const left = leftAtHome(open, perBag, today, o.brewed);
  const longEmpty = new Set(
    leftAtHome(open, perBag, addDays(today, -EMPTY_STAYS_DAYS), o.brewed).flatMap((b) =>
      b.cupsLeft > 0 ? [] : b.id,
    ),
  );
  const { runsOutOn, allGoneOn } = whenGone(left, perBag, today);
  const bags = new Map(
    here
      .filter((b) => !longEmpty.has(b.id))
      .map((b): [string, BagNow] => {
        const fresh = freshSince(b, today);
        const best = b.best ?? USUAL_BEST;
        return [
          b.id,
          {
            cups:
              b.state === "frozen"
                ? (b.counted?.cups ?? cupsIn(b.grams))
                : (left.find((x) => x.id === b.id)?.cupsLeft ?? 0),
            runsOutOn: runsOutOn.get(b.id) ?? null,
            daysOld: daysBetween(fresh, today),
            best: { from: addDays(fresh, best.from), until: addDays(fresh, best.until) },
          },
        ];
      }),
  );
  return { bags, allGoneOn, perBag };
}

/** So many cups come off a bag for one brew. An espresso is a cup, too. */
export const cupsOfBrew = (coffeeGrams: number): number => Math.max(1, cupsIn(coffeeGrams));
