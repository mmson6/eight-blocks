import type { UnitOfWork } from "../ports/unit-of-work";
import type { Clock } from "../shared/clock";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";
import { NotFound, Refused } from "../shared/refused";
import { cupsIn } from "../shelf/at-home";
import { type BagState, cupsOfBrew, shelfNow } from "../shelf/bag";
import type { BrewWay } from "./account/accounts";
import type { AtHome, HadCoffee } from "./running-out";
import type { Tx } from "./tx";

// The shelf at home (App 6.1 to 6.15). What was bought here is on it by itself (`shelf/bag.ts`). Here somebody counts the cups,
// finishes a bag, freezes it, brews from it, or puts one from somewhere else beside it.

export interface ShelfBag extends HadCoffee {
  /** The line of an order. Null: somebody put it on the shelf by hand. */
  readonly item: string | null;
  /** Only for bags without a line of an order of their own. What somebody thinks of the others stands with the order. */
  readonly note: string | null;
}

export interface ShelfRecord extends AtHome {
  readonly had: readonly ShelfBag[];
  readonly today: PlainDate;
  readonly timeZone: string;
}

/** A bag as it is from today on. */
export interface BagSaved {
  readonly cups: number;
  readonly on: PlainDate;
  readonly state: BagState;
  readonly frozenOn: PlainDate | null;
  readonly frozenDays: number;
  readonly note: string | null;
  readonly again: boolean | null;
  readonly at: Date;
}

export interface NewBag {
  readonly coffeeId: string | null;
  readonly name: string;
  readonly shop: string;
  readonly roastedOn: PlainDate;
  readonly grams: number;
}

export type BrewVerdict = "sour" | "right" | "bitter";
/** An answer to "How do you make coffee?", or one of the recipes a roastery writes. */
export type BrewedAs = BrewWay | "v60" | "chemex" | "aeropress" | "drip";
export interface Brewed {
  readonly bagId: string;
  readonly method: BrewedAs;
  readonly coffeeGrams: number;
  /** Null: they did not say. */
  readonly verdict: BrewVerdict | null;
}

/** `tx.homeShelf`: "shelf" alone is where the bags of a shop stand. */
export interface HomeShelf {
  /** With `lock` nobody else changes it before this is over. */
  load(userId: string, now: Date, lock?: "lock"): Promise<ShelfRecord>;
  /** Returns its row. */
  save(userId: string, bag: ShelfBag, to: BagSaved): Promise<string>;
  add(userId: string, bag: NewBag, to: BagSaved): Promise<void>;
  /** The name of a coffee here, and of its roaster. */
  coffee(id: string): Promise<{ readonly name: string; readonly shop: string } | null>;
  brewed(userId: string, row: string, b: Brewed, at: Date): Promise<void>;
}

/** Nobody has more at home that they bought somewhere else. */
const MOST_BY_HAND = 40;
/** Older than this is a wrong year. */
const OLDEST_DAYS = 400;

export interface HomeShelfDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** Into another state, and how long it was in the freezer until now. */
function into(b: ShelfBag, state: BagState, today: PlainDate) {
  if (state === b.state) return { state, frozenOn: b.frozenOn, frozenDays: b.frozenDays };
  const frozen = b.frozenOn ? Math.max(0, daysBetween(b.frozenOn, today)) : 0;
  return { state, frozenOn: state === "frozen" ? today : null, frozenDays: b.frozenDays + frozen };
}

export function makeHomeShelf({ unit, clock }: HomeShelfDeps) {
  interface Open {
    readonly tx: Tx;
    readonly shelf: ShelfRecord;
    readonly at: Date;
    find(id: string): { readonly bag: ShelfBag; readonly now: BagSaved };
  }
  /**
   * First every open bag is written down as it is today. The daily cups come off the oldest roast, so a tap on one bag would otherwise
   * change what was drunk from the others in the last weeks.
   */
  const change = (userId: string, work: (o: Open) => Promise<void>): Promise<void> =>
    unit.run({ kind: "user", userId }, async (tx) => {
      const at = clock.now();
      const shelf = await tx.homeShelf.load(userId, at, "lock");
      const { today } = shelf;
      const { bags } = shelfNow({ ...shelf, bags: shelf.had });
      const asItIs = (b: ShelfBag): BagSaved => ({
        cups: bags.get(b.id)?.cups ?? b.counted?.cups ?? cupsIn(b.grams),
        on: today,
        ...into(b, b.state, today),
        note: b.note,
        again: b.item === null ? b.again : null,
        at,
      });
      for (const b of shelf.had)
        if (b.state === "open" && bags.has(b.id)) await tx.homeShelf.save(userId, b, asItIs(b));
      await work({
        tx,
        shelf,
        at,
        find(id) {
          const bag = shelf.had.find((b) => b.id === id);
          if (!bag) throw new NotFound("bag");
          return { bag, now: asItIs(bag) };
        },
      });
    });

  return {
    /** "Put it on my shelf": any roaster works, also one that is not here (App 6.7, 6.8). */
    add: (userId: string, b: NewBag & { readonly cups: number | null }): Promise<void> =>
      change(userId, async ({ tx, shelf, at }) => {
        const { today } = shelf;
        // Somebody may stand in another time zone than their shops.
        if (b.roastedOn > addDays(today, 1) || daysBetween(b.roastedOn, today) > OLDEST_DAYS)
          throw new Refused("invalid_request", { field: "roastedOn" });
        if (shelf.had.filter((x) => x.item === null && x.state !== "taken_off").length >= MOST_BY_HAND)
          throw new Refused("too_often", { most: MOST_BY_HAND });
        const known = b.coffeeId ? await tx.homeShelf.coffee(b.coffeeId) : null;
        if (b.coffeeId && !known) throw new NotFound("coffee");
        const full = cupsIn(b.grams);
        await tx.homeShelf.add(
          userId,
          { ...b, ...known },
          {
            cups: Math.min(b.cups ?? full, full),
            on: today,
            state: "open",
            frozenOn: null,
            frozenDays: 0,
            note: null,
            again: null,
            at,
          },
        );
      }),

    /** Cups, what happens to it, and for a bag from somewhere else what they think of it (App 6.3, 6.5, 6.17). */
    change: (
      userId: string,
      id: string,
      to: {
        readonly cups?: number | undefined;
        readonly state?: BagState | undefined;
        readonly note?: string | undefined;
        readonly again?: boolean | undefined;
      },
    ): Promise<void> =>
      change(userId, async ({ tx, shelf, find }) => {
        const { bag, now } = find(id);
        if (to.again !== undefined && bag.item !== null)
          throw new Refused("invalid_request", { field: "again" });
        await tx.homeShelf.save(userId, bag, {
          ...now,
          ...into(bag, to.state ?? bag.state, shelf.today),
          cups: to.cups === undefined ? now.cups : Math.min(to.cups, cupsIn(bag.grams)),
          note: to.note === undefined ? now.note : to.note.trim() || null,
          again: to.again ?? now.again,
        });
      }),

    /** After the timer (App 6.13): the cups come off this very bag, and how it was says how to grind next time. */
    brew: (userId: string, b: Brewed): Promise<void> =>
      change(userId, async ({ tx, shelf, at, find }) => {
        const { bag, now } = find(b.bagId);
        const row = await tx.homeShelf.save(userId, bag, {
          ...now,
          // Nobody grinds it frozen and puts it back.
          ...into(bag, bag.state === "frozen" ? "open" : bag.state, shelf.today),
          cups: Math.max(0, now.cups - cupsOfBrew(b.coffeeGrams)),
        });
        await tx.homeShelf.brewed(userId, row, b, at);
      }),
  };
}
