import { searchCoffees } from "../../catalog/search";
import { dayToTell, roastToTell } from "../../directory/followers";
import { type News, oneADay } from "../../directory/one-a-day";
import type { OpenRoast } from "../../orders/bag";
import type { Secrets } from "../../ports/secrets";
import { grouped } from "../../shared/grouped";
import { localTime } from "../../shared/local-time";
import { addDays, daysBetween, type PlainDate } from "../../shared/plain-date";
import { shelfNow } from "../../shelf/bag";
import type { PhoneTopic } from "../account/phones";
import { canBeBought, forLists, isLastRoastOf, type MenuCoffee, nextRoastOf } from "../menu";
import { runsOut } from "../running-out";
import type { ShelfRecord } from "../shelf";
import { hearsNews, type NewsRecord, stopCounts } from "../shop/news";
import type { Tx } from "../tx";
import type { MailHealth } from "./came-back";
import { onceADay, type TellingDeps } from "./once-a-day";

// Eight o'clock in the morning: roasts of the roasters somebody follows, a coffee they waited for, a new roaster, and
// one question about a coffee that was new to them. On a phone also what the shelf says: it runs out, or a bag is at its best.
// Everybody hears one thing a day at most (`oneADay`).

/** From eight on, and not anymore when half of the day is over. */
const HOURS = { from: 8, until: 12 };
/** News without a date may wait so long for a morning of its own. After that they are old. */
const FRESH_DAYS = 7;
/** A week with the coffee, then the question. For three more mornings it lets other news go first. */
export const ASK_AFTER_DAYS = 7;
const ASK_UNTIL_DAYS = 10;

export interface Follower {
  readonly email: string;
  readonly shopId: string;
  readonly since: Date;
  readonly roastDays: boolean;
  readonly newCoffee: boolean;
  /** Coffees of this shop that they have bought. */
  readonly bought: readonly string[];
  /** Roasts they have ordered from already. */
  readonly inRoasts: readonly string[];
}
export interface Waiter {
  readonly id: string;
  readonly email: string;
  readonly for: { readonly productId: string } | { readonly words: string };
}
/** A coffee somebody has had for a week, or a problem that was solved a week ago. */
export interface Question {
  readonly email: string;
  /** The line of an order, or the report. */
  readonly id: string;
  /** What is asked about once: a coffee, or a report. One question for each order. */
  readonly about: string;
  readonly orderId: string;
}
export interface Opened {
  readonly shopId: string;
  /** Who heard it already, because they had asked about this shop, follow it or have bought there. */
  readonly known: readonly string[];
}

export interface Heard {
  readonly who: string;
  readonly about: string;
  readonly shopId: string | null;
  readonly on: PlainDate;
}
/** Somebody with a phone that shows our notices, and what they want to see there. */
export interface OnPhone {
  readonly email: string;
  readonly topics: readonly PhoneTopic[];
}
/** Somebody who wants to hear on the phone what their shelf says. */
export interface ShelfOf extends OnPhone {
  readonly userId: string;
  readonly shelf: ShelfRecord;
}
export interface Stop {
  readonly who: string;
  readonly topic: string;
  readonly shopId: string | null;
}

export interface Telling {
  markets(): Promise<{ readonly id: string; readonly timeZone: string }[]>;
  /** Everything that a city sells. */
  menu(marketId: string): Promise<MenuCoffee[]>;
  /** On how many days of its week each shop roasts. */
  roastDays(marketId: string): Promise<ReadonlyMap<string, number>>;
  /** `shopId`: only those of this shop. */
  followers(marketId: string, shopId?: string): Promise<Follower[]>;
  /** Coffees that went on sale since then, and when. */
  newCoffees(marketId: string, since: Date): Promise<ReadonlyMap<string, Date>>;
  waiters(marketId: string): Promise<Waiter[]>;
  /** Shops that opened on one of these days, the first one first. */
  opened(marketId: string, from: PlainDate, until: PlainDate): Promise<Opened[]>;
  /** Everybody who wants to hear about new roasters here. */
  wantOpenings(marketId: string): Promise<string[]>;
  /** What people got in these days and had never had before. Not after a problem, and not from a stopped roast. */
  newToThem(marketId: string, from: PlainDate, until: PlainDate): Promise<Question[]>;
  /** Reports whose new bag or money arrived in these days. */
  solved(marketId: string, from: PlainDate, until: PlainDate): Promise<Question[]>;
  /** By fingerprint: what somebody heard already, and what they do not want to hear. */
  heard(who: readonly string[]): Promise<Heard[]>;
  stops(who: readonly string[]): Promise<Stop[]>;
  /** By email: who has a phone that shows our notices. */
  onPhones(emails: readonly string[]): Promise<OnPhone[]>;
  /** Of everybody who bought here last, or who has never bought anything and we begin in this city. */
  shelves(marketId: string, now: Date): Promise<ShelfOf[]>;
  remember(told: readonly Heard[]): Promise<void>;
  /** An email did not arrive. Whose it was, or null: not one of ours. */
  cameBack(
    ref: string,
    at: Date,
  ): Promise<{ readonly to: string; readonly template: string; readonly orderId: string | null } | null>;
  /** Emails since then, and how many of them did not arrive. */
  howMailGoes(since: Date): Promise<MailHealth>;
  /** They got the one email they had asked for. */
  waitIsOver(ids: readonly string[], at: Date): Promise<void>;
}

/** One message, and what is remembered about it. */
interface Told extends News {
  readonly mail: { readonly email: string; readonly about: Readonly<Record<string, string>> };
  readonly told: readonly { readonly about: string; readonly shopId: string | null }[];
  readonly waits?: readonly string[];
}

export interface MorningDeps extends TellingDeps {
  readonly secrets: Pick<Secrets, "fingerprint">;
}

export function makeTellPeopleInTheMorning(deps: MorningDeps) {
  const hashOf = (email: string): string => deps.secrets.fingerprint(email.toLowerCase());
  return (): Promise<number> =>
    onceADay(deps, "morning", HOURS, async ({ tx, marketId, day, now }) => {
      const words = await tx.shopWords.toTell(marketId, addDays(day, 1 - FRESH_DAYS), day);
      const chosen = oneADay(await everything(tx, { marketId, today: day, now, words }, hashOf), now);
      for (const { mail } of chosen)
        await tx.outbox.add({ kind: "email", email: mail.email, about: mail.about });
      await tx.telling.remember(
        chosen.flatMap((n) => n.told.map((t) => ({ ...t, who: hashOf(n.email), on: day }))),
      );
      await tx.telling.waitIsOver(
        chosen.flatMap((n) => n.waits ?? []),
        now,
      );
      for (const n of words) {
        const people = chosen.filter((c) => c.kind === "shop_words" && c.mail.about.newsId === n.id).length;
        // Also when nobody hears it: it was said, and cannot be taken back anymore.
        await tx.shopWords.wentOut(n.id, people, now);
      }
      return chosen.length;
    });
}

/** What we know about the people of this morning. */
interface Book {
  knows(email: string, about: string): boolean;
  /** The last day on which they heard about a roast of this shop. */
  lastRoast(email: string, shopId: string): PlainDate | null;
  /** By email, or on their phone. "Stop" about one shop counts for both: they had enough of this one. */
  wants(email: string, topic: string, shopId: string | null): boolean;
}

async function bookOf(tx: Tx, emails: readonly string[], hashOf: (email: string) => string): Promise<Book> {
  const who = [...new Set(emails.map(hashOf))];
  const heard = grouped(await tx.telling.heard(who), (h) => h.who);
  const stops = grouped(await tx.telling.stops(who), (s) => s.who);
  const phones = new Map(
    (await tx.telling.onPhones([...new Set(emails.map((e) => e.toLowerCase()))])).map((p) => [
      p.email,
      p.topics,
    ]),
  );
  return {
    knows: (email, about) => (heard.get(hashOf(email)) ?? []).some((h) => h.about === about),
    lastRoast: (email, shopId) =>
      (heard.get(hashOf(email)) ?? [])
        .filter((h) => h.shopId === shopId && h.about.startsWith("roast:"))
        .map((h) => h.on)
        .sort()
        .at(-1) ?? null,
    wants: (email, topic, shopId) => {
      const said = (stops.get(hashOf(email)) ?? []).filter((s) => stopCounts(s, topic, shopId));
      const onPhone = phones.get(email.toLowerCase())?.some((t) => t === topic) ?? false;
      return said.length === 0 || (onPhone && said.every((s) => s.shopId === null));
    },
  };
}

/** All that anybody in this city could hear today. */
async function everything(
  tx: Tx,
  {
    marketId,
    today,
    now,
    words,
  }: {
    readonly marketId: string;
    readonly today: PlainDate;
    readonly now: Date;
    readonly words: readonly NewsRecord[];
  },
  hashOf: (email: string) => string,
): Promise<Told[]> {
  const { telling } = tx;
  const menu = (await telling.menu(marketId)).filter(canBeBought);
  const followers = await telling.followers(marketId);
  const waiters = await telling.waiters(marketId);
  const opened = await telling.opened(marketId, addDays(today, 1 - FRESH_DAYS), today);
  const wantOpenings = opened.length > 0 ? await telling.wantOpenings(marketId) : [];
  const week = [addDays(today, -ASK_UNTIL_DAYS), addDays(today, -ASK_AFTER_DAYS)] as const;
  const newToThem = await telling.newToThem(marketId, ...week);
  const solved = await telling.solved(marketId, ...week);
  const shelves = await telling.shelves(marketId, now);
  const book = await bookOf(
    tx,
    [...[...followers, ...waiters, ...newToThem, ...solved, ...shelves].map((p) => p.email), ...wantOpenings],
    hashOf,
  );
  const how = { now, holidays: shelves.length > 0 ? await tx.shopping.mailHolidays(today) : [] };
  return [
    ...shelfNews({ shelves, menu, how, book }),
    ...roastNews({ menu, followers, roastDays: await telling.roastDays(marketId), today, book }),
    ...shopWords({ words, menu, followers, book }),
    ...coffeeNews({
      menu,
      followers,
      waiters,
      onSaleSince: await telling.newCoffees(marketId, new Date(now.getTime() - FRESH_DAYS * 86_400_000)),
      today,
      book,
    }),
    ...openings({ menu, opened, people: wantOpenings, book }),
    ...questions(solved, "all_right", "was_it_all_right", "reportId", book),
    ...questions(newToThem, "again", "buy_it_again", "itemId", book),
  ];
}

/** Everything about one address, however it is written. */
const byPerson = <T extends { readonly email: string }>(all: readonly T[]): [string, T[]][] =>
  [...grouped(all, (x) => x.email.toLowerCase()).values()].map((g) => [g[0]?.email ?? "", g]);

const earliest = (dates: readonly Date[]): Date | null =>
  dates.length === 0 ? null : new Date(Math.min(...dates.map((d) => d.getTime())));

/** "Blue Door roasts tomorrow. Order by 6:00 pm today" (Web 5.10). Several shops of one morning stand in one email. */
function roastNews(o: {
  readonly menu: readonly MenuCoffee[];
  readonly followers: readonly Follower[];
  readonly roastDays: ReadonlyMap<string, number>;
  readonly today: PlainDate;
  readonly book: Book;
}): Told[] {
  interface Open {
    readonly roast: OpenRoast;
    readonly tellOn: PlainDate;
    readonly coffees: string[];
    isLastOfOne: boolean;
  }
  const openAt = new Map<string, Map<string, Open>>();
  for (const c of o.menu) {
    if (c.saleState !== "on_sale") continue;
    const here = openAt.get(c.shop.id) ?? new Map<string, Open>();
    openAt.set(c.shop.id, here);
    for (const roast of c.roasts) {
      if (roast.room !== null && roast.room <= 0) continue;
      const isLast = isLastRoastOf(c, roast.id, o.today);
      const known = here.get(roast.id);
      if (known) {
        known.coffees.push(c.id);
        known.isLastOfOne ||= isLast;
      } else {
        const closes = localTime(roast.orderBy, c.shop.timeZone);
        const tellOn = dayToTell({ on: closes.day, hour: Math.floor(closes.minutes / 60) });
        here.set(roast.id, { roast, tellOn, coffees: [c.id], isLastOfOne: isLast });
      }
    }
  }
  const wanted = o.followers.filter((f) => f.roastDays && o.book.wants(f.email, "roast_days", f.shopId));
  return byPerson(wanted).flatMap(([email, theirs]): Told[] => {
    const found = theirs.flatMap((f) => {
      const open = [...(openAt.get(f.shopId)?.values() ?? [])];
      const id = roastToTell({
        today: o.today,
        roastDays: o.roastDays.get(f.shopId) ?? 0,
        roasts: open.map((x) => ({ ...x, id: x.roast.id })),
        bought: f.bought,
        lastToldOn: o.book.lastRoast(email, f.shopId),
      });
      const one = open.find((x) => x.roast.id === id);
      return one && !f.inRoasts.includes(one.roast.id) && !o.book.knows(email, `roast:${one.roast.id}`)
        ? [{ shopId: f.shopId, roast: one.roast }]
        : [];
    });
    if (found.length === 0) return [];
    return [
      {
        email,
        kind: "roasts",
        until: earliest(found.map((x) => x.roast.orderBy)),
        mail: {
          email: "roast_day",
          about: { to: email, day: o.today, roasts: found.map((x) => x.roast.id).join(" ") },
        },
        told: found.map((x) => ({ about: `roast:${x.roast.id}`, shopId: x.shopId })),
      },
    ];
  });
}

/** So many days after a bag got good we still say so, if other news was more urgent. */
const BEST_NEWS_DAYS = 2;

/** "Your Pink Bourbon runs out Sunday" and "is at its best from today" (App 0.8). Only on a phone, and only for those who want it. */
function shelfNews(o: {
  readonly shelves: readonly ShelfOf[];
  readonly menu: readonly MenuCoffee[];
  readonly how: { readonly now: Date; readonly holidays: readonly PlainDate[] };
  readonly book: Book;
}): Told[] {
  const menu = o.menu.map((c) => forLists(c, null));
  return o.shelves.flatMap(({ email, userId, topics, shelf }): Told[] => {
    const now = shelfNow({ ...shelf, bags: shelf.had });
    const news: Told[] = [];
    const out = topics.includes("runs_out")
      ? runsOut({ ...shelf, menu, today: shelf.today, how: o.how }, now)
      : null;
    if (out && !o.book.knows(email, `runs_out:${out.last.id}`))
      news.push({
        email,
        kind: "runs_out",
        until: out.roast?.orderBy ?? null,
        mail: { email: "runs_out", about: { to: email, userId, bag: out.last.id } },
        // Tomorrow nobody has to hear about the same roast once more.
        told: [
          { about: `runs_out:${out.last.id}`, shopId: null },
          ...(out.roast ? [{ about: `roast:${out.roast.id}`, shopId: out.next.shop.id }] : []),
        ],
      });
    const good = topics.includes("at_its_best")
      ? shelf.had.find((b) => {
          const at = now.bags.get(b.id);
          if (!at || b.state !== "open" || at.cups <= 0) return false;
          const days = daysBetween(at.best.from, shelf.today);
          return days >= 0 && days <= BEST_NEWS_DAYS && !o.book.knows(email, `at_its_best:${b.id}`);
        })
      : undefined;
    if (good)
      news.push({
        email,
        kind: "at_its_best",
        until: null,
        mail: { email: "at_its_best", about: { to: email, userId, bag: good.id } },
        told: [{ about: `at_its_best:${good.id}`, shopId: null }],
      });
    return news;
  });
}

/** What a shop wrote to its followers (Web 13.2). It says it about its coffee, so we do not say the same again. */
const shopWords = (o: {
  readonly words: readonly NewsRecord[];
  readonly menu: readonly MenuCoffee[];
  readonly followers: readonly Follower[];
  readonly book: Book;
}): Told[] =>
  o.words.flatMap((n) => {
    const coffee = o.menu.find((c) => c.id === n.coffeeId);
    // Sold out since it was written.
    if (n.coffeeId && !coffee) return [];
    return hearsNews(o.followers, n.shopId, (email, topic, shopId) => !o.book.wants(email, topic, shopId))
      .filter((email) => !o.book.knows(email, `news:${n.id}`))
      .map(
        (email): Told => ({
          email,
          kind: "shop_words",
          until: (coffee && nextRoastOf(coffee)?.orderBy) ?? null,
          mail: { email: "shop_words", about: { to: email, newsId: n.id } },
          told: [
            { about: `news:${n.id}`, shopId: n.shopId },
            ...(coffee ? [{ about: `coffee:${coffee.id}`, shopId: n.shopId }] : []),
          ],
        }),
      );
  });

/** A coffee they waited for, one they had searched for, or a new one at a roaster they follow (Web 5.18). */
function coffeeNews(o: {
  readonly menu: readonly MenuCoffee[];
  readonly followers: readonly Follower[];
  readonly waiters: readonly Waiter[];
  readonly onSaleSince: ReadonlyMap<string, Date>;
  readonly today: PlainDate;
  readonly book: Book;
}): Told[] {
  const lists = o.menu.map((c) => forLists(c, null));
  interface Found {
    readonly email: string;
    readonly coffee: MenuCoffee;
    readonly how: "back" | "searched" | "new";
    readonly waitId?: string;
  }
  const found: Found[] = [
    ...o.waiters.flatMap((w): Found[] => {
      const target = w.for;
      const byId = "productId" in target;
      const coffee = byId
        ? lists.find((c) => c.id === target.productId)
        : searchCoffees(target.words, lists)[0];
      return coffee && o.book.wants(w.email, "tell_me_when", coffee.shop.id)
        ? [{ email: w.email, coffee, how: byId ? "back" : "searched", waitId: w.id }]
        : [];
    }),
    ...o.followers.flatMap((f): Found[] =>
      f.newCoffee && o.book.wants(f.email, "new_coffee", f.shopId)
        ? lists
            .filter((c) => {
              const at = o.onSaleSince.get(c.id);
              return (
                c.shop.id === f.shopId &&
                at !== undefined &&
                at > f.since &&
                !o.book.knows(f.email, `coffee:${c.id}`)
              );
            })
            .map((coffee) => ({ email: f.email, coffee, how: "new" as const }))
        : [],
    ),
  ];
  return byPerson(found).map(([email, theirs]): Told => {
    // Somebody may have waited for it and follow the shop too. Then it is the one they waited for.
    const coffees = theirs.filter((x, i) => theirs.findIndex((y) => y.coffee.id === x.coffee.id) === i);
    const waits = theirs.flatMap((x) => x.waitId ?? []);
    return {
      email,
      kind: "coffees",
      until: earliest(coffees.flatMap((x) => nextRoastOf(x.coffee)?.orderBy ?? [])),
      mail: {
        email: "coffee_news",
        about: {
          to: email,
          day: o.today,
          coffees: coffees.map((x) => `${x.how}:${x.coffee.id}`).join(" "),
        },
      },
      told: coffees.map((x) => ({ about: `coffee:${x.coffee.id}`, shopId: x.coffee.shop.id })),
      waits,
    };
  });
}

/** A new roaster near them (Web 5.9), for those who switched it on. */
const openings = (o: {
  readonly menu: readonly MenuCoffee[];
  readonly opened: readonly Opened[];
  readonly people: readonly string[];
  readonly book: Book;
}): Told[] =>
  o.people.flatMap((email): Told[] => {
    const next = o.opened.find(
      (s) => !s.known.includes(email.toLowerCase()) && !o.book.knows(email, `opened:${s.shopId}`),
    );
    if (!next || !o.book.wants(email, "openings", next.shopId)) return [];
    const { shopId } = next;
    const coffees = o.menu.filter((c) => c.shop.id === shopId);
    if (coffees.length === 0) return [];
    return [
      {
        email,
        kind: "opened",
        until: earliest(coffees.flatMap((c) => nextRoastOf(c)?.orderBy ?? [])),
        mail: { email: "roaster_near_you", about: { to: email, roasteryId: shopId } },
        told: [{ about: `opened:${shopId}`, shopId }],
      },
    ];
  });

/** One question, a week later (Web 5.11, 5.67). An order with three new coffees brings one email, not three. */
const questions = (
  all: readonly Question[],
  kind: "again" | "all_right",
  mail: string,
  key: string,
  book: Book,
): Told[] =>
  all
    .filter(
      (q) =>
        book.wants(q.email, "one_question", null) &&
        !book.knows(q.email, q.about) &&
        !book.knows(q.email, `after:${q.orderId}`),
    )
    .map((q) => ({
      email: q.email,
      kind,
      until: null,
      mail: { email: mail, about: { to: q.email, orderId: q.orderId, [key]: q.id } },
      told: [
        { about: q.about, shopId: null },
        { about: `after:${q.orderId}`, shopId: null },
      ],
    }));
