import type { AnswerOf, getRoastDays, RoastPlan, Today, WeekSoFar, Work } from "@eightblocks/contracts";
import { atLocal, isHeld, plainDate } from "@eightblocks/core/live";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { byPerson } from "../orders/people";
import { batchCount } from "../roast/plan";
import { roastStage } from "../today/matters";

// What the widgets of a team say (roasters 9.4). A widget cannot ask our server, and in a shop much changes in an hour. So each one says from when
// it is, and what it says tonight after midnight is known in advance.

/** From this moment on it says this, until the next one. */
export interface Turn<Says> {
  readonly from: number;
  readonly says: Says;
}
interface Head {
  /** "Blue Door", for whoever has several shops. */
  readonly shop: string;
  /** "8:05", and on the next day "Tue". */
  readonly asOf: string;
  readonly title: string;
  /** The page behind it, and of which shop. */
  readonly opens: string;
}
/** One large number, and a line about it. */
export interface CountSays extends Head {
  readonly big: string;
  readonly unit: string;
  readonly line: string;
  /** An amount never stands on a locked screen. */
  readonly isMoney: boolean;
}
export interface RoastSays extends CountSays {
  /** So many batches are in the bin, of so many. */
  readonly done: number;
  readonly of: number;
  /** "7" and "batches", where only one word has room. */
  readonly few: readonly [string, string];
  readonly coffees: readonly { readonly name: string; readonly color: string; readonly says: string }[];
}
export interface NextSays extends Head {
  readonly roasts: readonly { readonly day: string; readonly date: string; readonly bags: string }[];
  /** In place of them, if there is none. */
  readonly line: string;
}
/** All four of one shop. */
export interface ShopSays {
  readonly roast: RoastSays;
  readonly shelf: CountSays;
  readonly week: CountSays;
  readonly next: NextSays;
}

/** What the app knows about one shop at this moment. */
export interface Facts {
  readonly slug: string;
  readonly work: Pick<Work, "name" | "timeZone">;
  /** null: whoever does the taxes sees numbers, and neither a roast nor a customer. */
  readonly today: Today | null;
  /** The day of the shop when we asked: "2027-04-20". */
  readonly day: string;
  readonly plan: RoastPlan | null;
  /** null: numbers are for whoever leads the shop. "locked": Face ID stands before them, so none stands outside. */
  readonly week: WeekSoFar | "locked" | null;
  /** null: only whoever leads the shop sees more than the next one. */
  readonly days: Pick<AnswerOf<typeof getRoastDays>, "days" | "extras"> | null;
}

const DAY_MS = 86_400_000;
/** So many nights a widget is still worth reading. After that an old number would be worse than none. */
const NIGHTS = 2;
const later = (day: string, n: number): string =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
const bags = (n: number): string => (n === 1 ? "bag" : "bags");
const shortDay = (day: string): string => w.weekdayName(day).slice(0, 3);

const NO_ROAST = { done: 0, of: 0, few: ["", ""], coffees: [], isMoney: false } as const;
const NOT_FOR_YOU = "For whoever works there";

function roastAt(f: Facts, head: Omit<Head, "title" | "opens">, on: string, opens: string): RoastSays {
  const { today: t, plan } = f;
  if (!t) return { ...head, ...NO_ROAST, opens, title: "Roast", big: "–", unit: "", line: NOT_FOR_YOU };
  const roast = t.roast && t.roast.on === on && t.roast.status !== "cancelled" ? t.roast : null;
  if (roast && (plan?.roastedAt || roast.status === "roasted")) {
    const left = (plan?.bagsToPack ?? []).filter((b) => !b.packed).length;
    return {
      ...head,
      ...NO_ROAST,
      opens,
      title: "Roasted",
      big: String(left || roast.bags),
      unit: bags(left || roast.bags),
      line: left > 0 ? "to pack" : "Everything is packed",
      few: [String(left), "to pack"],
    };
  }
  if (roast && roast.grams > 0) {
    const stage = roastStage(roast, plan);
    const { done, of } = plan ? batchCount(plan) : { done: 0, of: roast.batches ?? 0 };
    const [first] = stage.coffees;
    return {
      ...head,
      opens,
      title: "Roast today",
      big: stage.pounds,
      unit: "lb",
      line:
        of > 0
          ? `${done} of ${w.count(of, "batch", "batches")}`
          : first
            ? `${w.shortCoffee(first.name)} first`
            : "",
      done,
      of,
      few: of > 0 ? [String(of - done), of - done === 1 ? "batch" : "batches"] : [stage.pounds, "lb"],
      coffees: stage.coffees.map((c) => ({ name: c.name, color: fieldOf(c.color).field, says: c.says })),
      isMoney: false,
    };
  }
  const { next } = t;
  if (!next || next.on < on)
    return { ...head, ...NO_ROAST, opens, title: "Next roast", big: "–", unit: "", line: "None is planned" };
  const isNow = next.on === on;
  return {
    ...head,
    ...NO_ROAST,
    opens,
    title: isNow ? "Roast today" : `Roast ${w.nearDay(next.on, on)}`,
    big: String(next.bags),
    unit: bags(next.bags),
    line: isNow
      ? "Open the app for the amounts"
      : Date.parse(next.orderBy) > Date.parse(t.now)
        ? `Orders close ${w.deadline(next.orderBy, f.work.timeZone, on)}`
        : "Orders are closed",
    few: [String(next.bags), bags(next.bags)],
  };
}

function weekAt(f: Facts, head: Omit<Head, "title" | "opens">, opens: string): CountSays {
  const says = (big: string, line: string, isMoney = false): CountSays => ({
    ...head,
    opens,
    title: "This week",
    big,
    unit: "",
    line,
    isMoney,
  });
  if (f.week === null) return says("–", "Numbers are for whoever leads the shop");
  if (f.week === "locked") return says("–", "You lock them with your face");
  const last = f.week.lastWeek?.kept;
  return says(
    w.dollars(f.week.cents / 100),
    last === null || last === undefined ? "since Monday" : `${w.dollars(last / 100)} kept last week`,
    true,
  );
}

/** The next roasts that people can still order for, the first three. */
function nextAt(f: Facts, head: Omit<Head, "title" | "opens">, on: string, opens: string): NextSays {
  const known = f.days
    ? [...f.days.days.flatMap((d) => (d.next ? [d.next] : [])), ...f.days.extras]
    : f.today?.next
      ? [f.today.next]
      : [];
  const roasts = known
    .filter((r) => r.on >= on)
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(0, 3)
    .map((r) => ({
      day: shortDay(r.on),
      date: String(Number(r.on.slice(8))),
      bags: r.bags === 0 ? "none yet" : w.count(r.bags, "bag"),
    }));
  const none = f.today ? "None is planned" : NOT_FOR_YOU;
  return { ...head, opens, title: "Next roasts", roasts, line: roasts.length === 0 ? none : "" };
}

const OLD = { asOf: "", big: "–", unit: "", line: "Open the app once", isMoney: false } as const;

/** Everything one shop says from now on, until the day after tomorrow. `opens` makes the address of a page. */
export function shopTurns(
  f: Facts,
  now: Date,
  opens: (page: string, shop: string) => string,
): readonly Turn<ShopSays>[] {
  const { timeZone } = f.work;
  const to = (page: string) => opens(page, f.slug);
  const shop = w.shortShop(f.work.name);
  const says = (on: string, asOf: string): ShopSays => {
    const head = { shop, asOf };
    const waits = f.today && byPerson(f.today.pickups.filter((l) => !isHeld(l.state)));
    return {
      roast: roastAt(f, head, on, to("/roast")),
      shelf: {
        ...head,
        opens: to("/orders"),
        title: "On the shelf",
        big: waits ? String(waits.length) : "–",
        unit: "",
        line: !waits
          ? NOT_FOR_YOU
          : waits.length === 0
            ? "Nobody waits"
            : firstNames(waits.map((l) => l.called)),
        isMoney: false,
      },
      week: weekAt(f, head, to("/week")),
      next: nextAt(f, head, on, to("/roast")),
    };
  };
  const old: ShopSays = {
    roast: { ...NO_ROAST, ...OLD, shop, title: "Roast", opens: to("/roast") },
    shelf: { ...OLD, shop, title: "On the shelf", opens: to("/orders") },
    week: { ...OLD, shop, title: "This week", opens: to("/week") },
    next: { shop, asOf: "", title: "Next roasts", roasts: [], line: OLD.line, opens: to("/roast") },
  };
  const midnight = (n: number) => atLocal(plainDate(later(f.day, n)), 0, timeZone).getTime();
  const hour = w.time(now, timeZone).replace(/\s?[ap]m$/, "");
  return [
    { from: now.getTime(), says: says(f.day, hour) },
    // From when it is, is a day by then, and no hour.
    ...Array.from({ length: NIGHTS }, (_, i) => ({
      from: midnight(i + 1),
      says: says(later(f.day, i + 1), shortDay(f.day)),
    })),
    { from: midnight(NIGHTS + 1), says: old },
  ];
}

/** "Marcus and Nina", "Dana, Elena, and 4 more" */
function firstNames(all: readonly string[]): string {
  const firsts = all.map((name) => w.firstName(name) || name);
  const names = [...new Set(firsts)];
  // Two of them may be called Dana.
  const more = firsts.filter((name) => !names.slice(0, 2).includes(name)).length;
  return more === 0 ? w.list(names) : `${names.slice(0, 2).join(", ")}, and ${more} more`;
}

/** Several shops, each with its own turns: at each of these moments every one of them says something. */
export interface AllSays {
  readonly shops: Readonly<Record<string, ShopSays>>;
  /** The one that was open last, for whoever has chosen none. */
  readonly last: string;
}
export function allTurns(
  shops: Readonly<Record<string, readonly Turn<ShopSays>[]>>,
  last: string,
): readonly Turn<AllSays>[] {
  const moments = [...new Set(Object.values(shops).flatMap((turns) => turns.map((t) => t.from)))].sort(
    (a, b) => a - b,
  );
  return moments.map((from) => ({
    from,
    says: {
      last,
      shops: Object.fromEntries(
        Object.entries(shops).flatMap(([slug, turns]) => {
          const at = turns.filter((t) => t.from <= from).at(-1) ?? turns[0];
          return at ? [[slug, at.says]] : [];
        }),
      ),
    },
  }));
}
