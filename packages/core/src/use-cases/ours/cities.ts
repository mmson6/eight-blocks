import type { UnitOfWork } from "../../ports/unit-of-work";
import { type TaxRate, taxRateOn } from "../../pricing/tax-rate";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { OUR_TIME_ZONE, TIME_ZONES } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { OurAct, Us } from "./log";

// The cities with their rules, the sales tax of each town, and the days without mail (Web 10.16). A new number counts at once,
// for what comes next. What somebody has been promised already stays: an order keeps the rules of its day.

/** The numbers of a city. `least` and `most` are where a number stops being a decision and starts being a mistake in typing. */
export const CITY_RULES = {
  nearbyMiles: { least: 5, most: 200 },
  readySaleDays: { least: 1, most: 21 },
  holdDays: { least: 1, most: 30, inTerms: "less" },
  closedExtraDays: { least: 0, most: 14, inTerms: "less" },
  parcelLateDays: { least: 1, most: 14, inTerms: "more" },
  reportDays: { least: 1, most: 90, inTerms: "less" },
  autoApproveCents: { least: 0, most: 10_000 },
  personFromReports: { least: 2, most: 20 },
  answerHours: { least: 1, most: 40, inTerms: "more" },
  noticeFrom: { least: 5, most: 12 },
  noticeUntil: { least: 15, most: 23 },
  partnerPlaces: { least: 0, most: 200 },
  partnerMonths: { least: 1, most: 36 },
  claimOwnerDays: { least: 1, most: 30 },
  claimProtectedDays: { least: 1, most: 60 },
  bankDays: { least: 1, most: 60 },
  shopAnswerHours: { least: 4, most: 168 },
  batchFromReports: { least: 2, most: 20 },
  // Of cafés and offices that found the shop here (docs/WHOLESALE.md). An open account keeps what it opened with.
  wholesaleFirstBps: { least: 0, most: 3000 },
  wholesaleLaterBps: { least: 0, most: 3000 },
  wholesaleFirstMonths: { least: 0, most: 60 },
} as const satisfies Record<
  string,
  { readonly least: number; readonly most: number; readonly inTerms?: "less" | "more" }
>;
export type CityRule = keyof typeof CITY_RULES;
export type CityRules = Readonly<Record<CityRule, number>>;

/** It stands in our terms, and with this number a customer would get less than before. */
export function isWorse(rule: CityRule, before: number, after: number): boolean {
  const { inTerms } = CITY_RULES[rule] as { readonly inTerms?: "less" | "more" };
  return inTerms === "less" ? after < before : inTerms === "more" ? after > before : false;
}

export interface CityCenter {
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
export interface City {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly status: "planned" | "live" | "paused";
  /** Everybody reads "Opening soon", and can ask to hear when (Web 12.11). */
  readonly isAnnounced: boolean;
  readonly timeZone: string;
  readonly center: CityCenter | null;
  readonly shipsTo: readonly string[];
  readonly taxFiledBy: "roastery" | "eightblocks";
  readonly rules: CityRules;
}
export interface MailHoliday {
  readonly on: PlainDate;
  readonly name: string;
}

export interface OurCities {
  /** Locks it. */
  get(slug: string): Promise<City | null>;
  taken(slug: string): Promise<boolean>;
  add(o: {
    readonly slug: string;
    readonly name: string;
    readonly timeZone: string;
    readonly center: CityCenter;
    readonly at: { readonly lat: number; readonly lng: number };
    readonly by: string;
  }): Promise<void>;
  change(
    id: string,
    o: {
      readonly name?: string;
      readonly center?: CityCenter;
      readonly at?: { readonly lat: number; readonly lng: number };
      readonly shipsTo?: readonly string[];
      readonly taxFiledBy?: "roastery" | "eightblocks";
      readonly status?: "live";
      readonly announcedAt?: Date | null;
    },
  ): Promise<void>;
  setRule(id: string, rule: CityRule, value: number): Promise<void>;
  /** Cities of one time zone share the hours of their notices. */
  sameTimeZone(timeZone: string): Promise<readonly string[]>;
  /** The middle of a ZIP code. null: we do not know it. */
  pointOf(postalCode: string): Promise<{ readonly lat: number; readonly lng: number } | null>;
  /** The rules of this state for the sales tax are typed in, with a source. */
  knowsState(region: string): Promise<boolean>;
  listed(id: string): Promise<number>;
  shipping(id: string): Promise<readonly string[]>;
  /** People who asked to hear when we open where they are. Each is told once. */
  waitingNear(id: string, at: Date): Promise<readonly string[]>;
  rates(): Promise<readonly TaxRate[]>;
  addRate(o: TaxRate & { readonly source: string }): Promise<void>;
  /** For both kinds. */
  dropRate(o: Pick<TaxRate, "region" | "town" | "validFrom">): Promise<void>;
  checked(o: { readonly region: string; readonly town: string; readonly on: PlainDate }): Promise<void>;
  addHoliday(o: MailHoliday): Promise<void>;
  removeHoliday(on: PlainDate): Promise<boolean>;
}

/** What a new city still needs before anybody can order there. */
export type CityLacks = "tax_rules" | "middle" | "listings" | "holidays";

export interface OurCitiesDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

const REGION = /^[A-Z]{2}$/;
const ZIP = /^\d{5}$/;
/** So long after its first day a letter about our terms still explains why a number changed. */
const LETTER_COUNTS_DAYS = 60;

const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export function makeOurCities({ unit, clock }: OurCitiesDeps) {
  const today = () => localTime(clock.now(), OUR_TIME_ZONE).day;
  const known = async (tx: Tx, slug: string): Promise<City> => {
    const city = await tx.ourCities.get(slug);
    if (!city) throw new NotFound("city");
    return city;
  };
  const write = (
    tx: Tx,
    us: Us,
    what: OurAct,
    about: { readonly kind: "market" | "tax_rate"; readonly id: string },
    more: { readonly before?: object | null; readonly after?: object | null },
  ) =>
    tx.ourLog.write({
      by: us.email,
      what,
      about,
      before: more.before ? { ...more.before } : null,
      after: more.after ? { ...more.after } : null,
      at: clock.now(),
    });
  /** The middle of a city: its postage is priced from there, so the ZIP code has to be a real one. */
  async function middle(tx: Tx, center: CityCenter) {
    const c = {
      city: center.city.trim(),
      region: center.region.trim().toUpperCase(),
      postalCode: center.postalCode.trim(),
    };
    if (c.city.length < 2) throw new Refused("invalid_request", { field: "city" });
    if (!REGION.test(c.region)) throw new Refused("invalid_request", { field: "region" });
    const at = ZIP.test(c.postalCode) ? await tx.ourCities.pointOf(c.postalCode) : null;
    if (!at) throw new Refused("invalid_request", { field: "postalCode" });
    return { center: c, at };
  }
  const missing = async (tx: Tx, city: City): Promise<readonly CityLacks[]> => {
    const lacks: CityLacks[] = [];
    if (!city.center) lacks.push("middle");
    else if (!(await tx.ourCities.knowsState(city.center.region))) lacks.push("tax_rules");
    if ((await tx.ourCities.listed(city.id)) === 0) lacks.push("listings");
    const last = await tx.reminders.lastHoliday();
    if (last === null || last < today()) lacks.push("holidays");
    return lacks;
  };

  return {
    /** Planned at first: nobody sees it, and we can type listings into it. */
    add: (
      us: Us,
      o: { readonly name: string; readonly timeZone: string; readonly center: CityCenter },
    ): Promise<{ readonly slug: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const name = o.name.trim();
        const slug = slugOf(name);
        if (name.length < 2 || slug.length < 2) throw new Refused("invalid_request", { field: "name" });
        if (!TIME_ZONES.some((z) => z.id === o.timeZone))
          throw new Refused("invalid_request", { field: "timeZone" });
        if (await tx.ourCities.taken(slug)) throw new Refused("changed_meanwhile", { why: "name" });
        await tx.ourCities.add({
          slug,
          name,
          timeZone: o.timeZone,
          ...(await middle(tx, o.center)),
          by: us.email,
        });
        await write(tx, us, "city_added", { kind: "market", id: slug }, { after: { name, ...o.center } });
        return { slug };
      }),

    /** Its name, its middle, where its shops ship, and who sends the sales tax to the state. */
    change: (
      us: Us,
      slug: string,
      o: {
        readonly name: string;
        readonly center: CityCenter;
        readonly shipsTo: readonly string[];
        readonly taxFiledBy: "roastery" | "eightblocks";
      },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const city = await known(tx, slug);
        const name = o.name.trim();
        if (name.length < 2) throw new Refused("invalid_request", { field: "name" });
        const shipsTo = [...new Set(o.shipsTo.map((r) => r.trim().toUpperCase()))].sort();
        if (shipsTo.some((r) => !REGION.test(r))) throw new Refused("invalid_request", { field: "shipsTo" });
        // Another name is no reason to look for its middle again.
        const isThere = (["city", "region", "postalCode"] as const).every(
          (k) => city.center?.[k] === o.center[k].trim(),
        );
        const moved = isThere ? null : await middle(tx, o.center);
        const before = {
          name: city.name,
          ...city.center,
          shipsTo: city.shipsTo,
          taxFiledBy: city.taxFiledBy,
        };
        const after = { name, ...(moved?.center ?? city.center), shipsTo, taxFiledBy: o.taxFiledBy };
        const changed = (Object.keys(after) as (keyof typeof after)[]).filter(
          (k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]),
        );
        if (changed.length === 0) return;
        await tx.ourCities.change(city.id, {
          name,
          ...moved,
          shipsTo,
          taxFiledBy: o.taxFiledBy,
        });
        // A box is priced to the middle, so every shop that ships asks again.
        if (changed.some((k) => k === "city" || k === "region" || k === "postalCode")) {
          for (const shopId of await tx.ourCities.shipping(city.id)) {
            await tx.outbox.add({ kind: "postage", about: { shopId } });
          }
        }
        const only = (of: Readonly<Record<string, unknown>>) =>
          Object.fromEntries(changed.map((k) => [k, of[k]]));
        await write(
          tx,
          us,
          "city_changed",
          { kind: "market", id: slug },
          { before: only(before), after: only(after) },
        );
      }),

    /** One number of a city. It counts for everything that begins from now on. */
    setRule: (us: Us, slug: string, rule: CityRule, value: number): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const city = await known(tx, slug);
        const { least, most } = CITY_RULES[rule];
        if (!Number.isInteger(value) || value < least || value > most) {
          throw new Refused("invalid_request", { field: "value", least, most });
        }
        const was = city.rules[rule];
        if (was === value) return;
        // It stands in the terms. Whoever gets less than before hears it 30 days earlier (docs/FLOWS.md, part 7).
        if (city.status !== "planned" && isWorse(rule, was, value)) {
          const letter = await tx.ourTerms.lastBegun(today());
          if (letter === null || addDays(letter, LETTER_COUNTS_DAYS) < today()) {
            throw new Refused("invalid_request", { field: "value", why: "terms" });
          }
        }
        const isNotice = rule === "noticeFrom" || rule === "noticeUntil";
        for (const id of isNotice ? await tx.ourCities.sameTimeZone(city.timeZone) : [city.id]) {
          await tx.ourCities.setRule(id, rule, value);
        }
        await write(
          tx,
          us,
          "city_changed",
          { kind: "market", id: slug },
          { before: { rule, value: was }, after: { rule, value } },
        );
      }),

    /** "Milwaukee, opening soon" (Web 12.11). Nothing of it can be opened yet, and it can be taken back. */
    announce: (us: Us, slug: string, on: boolean): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const city = await known(tx, slug);
        if (city.status !== "planned") throw new Refused("changed_meanwhile");
        if (on && !city.center) throw new Refused("invalid_request", { why: "lacks", lacks: ["middle"] });
        if (city.isAnnounced === on) return;
        await tx.ourCities.change(city.id, { announcedAt: on ? clock.now() : null });
        await write(tx, us, "city_announced", { kind: "market", id: slug }, { after: { on } });
      }),

    /** Everybody can see it from now on, and whoever waited for it hears so. */
    open: (us: Us, slug: string): Promise<{ readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const city = await known(tx, slug);
        if (city.status === "live") throw new Refused("changed_meanwhile");
        const lacks = await missing(tx, city);
        if (lacks.length > 0) throw new Refused("invalid_request", { why: "lacks", lacks: [...lacks] });
        await tx.ourCities.change(city.id, { status: "live" });
        const waiting = await tx.ourCities.waitingNear(city.id, clock.now());
        for (const waitId of waiting) {
          await tx.outbox.add({ kind: "email", email: "city_opens", about: { waitId, market: city.id } });
        }
        await write(tx, us, "city_opened", { kind: "market", id: slug }, { after: { told: waiting.length } });
        return { told: waiting.length };
      }),

    /**
     * One of us has looked a town up at its state. The same rates: only the day of the look is new. Others: a new row from
     * its first day on, and every page counts with it from then.
     */
    lookedUp: (
      us: Us,
      o: {
        readonly region: string;
        readonly town: string;
        readonly groceries: number;
        readonly general: number;
        readonly from: PlainDate;
        readonly source: string;
      },
    ): Promise<{ readonly isNew: boolean }> =>
      unit.run(SYSTEM, async (tx) => {
        const on = today();
        const region = o.region.trim().toUpperCase();
        const town = o.town.trim().replace(/\s+/g, " ");
        if (!REGION.test(region)) throw new Refused("invalid_request", { field: "region" });
        if (town.length < 2) throw new Refused("invalid_request", { field: "town" });
        for (const field of ["groceries", "general"] as const) {
          if (!Number.isInteger(o[field]) || o[field] < 0 || o[field] > 2000) {
            throw new Refused("invalid_request", { field });
          }
        }
        if (!/^https:\/\/\S+$/.test(o.source)) throw new Refused("invalid_request", { field: "source" });
        const rates = await tx.ourCities.rates();
        const place = { region, town };
        const mine = rates.filter((r) => r.region === region && r.town.toLowerCase() === town.toLowerCase());
        // As the first one of us has written it.
        const written = mine[0]?.town ?? town;
        const days = [...new Set(mine.map((r) => r.validFrom))].sort();
        const last = days.at(-1) ?? null;
        const same = (["groceries", "general"] as const).every(
          (kind) => taxRateOn(rates, place, kind, last && last > on ? last : on) === o[kind],
        );
        // One that begins today or later can still be put right: another rate for its day, or another day for its rate. An order keeps the tax that
        // it was sold with.
        const isWrong = last !== null && last >= on && (same ? o.from !== last : o.from === last);
        const id = `${region}/${written}`;
        if (same && !isWrong) {
          await tx.ourCities.checked({ region, town: written, on });
          await write(tx, us, "tax_rate", { kind: "tax_rate", id }, { after: { checked: true } });
          return { isNew: false };
        }
        // Between two days nobody could say which one counts. And behind one that has not begun another one would hide a mistake in it.
        const before = (isWrong ? days.at(-2) : last) ?? null;
        if (before !== null && (o.from <= before || before > on))
          throw new Refused("invalid_request", { field: "from", after: before, hasBegun: before <= on });
        if (isWrong) await tx.ourCities.dropRate({ region, town: written, validFrom: last });
        for (const kind of ["groceries", "general"] as const) {
          await tx.ourCities.addRate({
            region,
            town: written,
            kind,
            rateBps: o[kind],
            validFrom: o.from,
            checkedOn: on,
            source: o.source,
          });
        }
        await write(
          tx,
          us,
          "tax_rate",
          { kind: "tax_rate", id },
          { after: { groceries: o.groceries, general: o.general, validFrom: o.from } },
        );
        return { isNew: true };
      }),

    /** Days without mail. No page promises a box for one of them. */
    addHolidays: (us: Us, days: readonly MailHoliday[]): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (days.length === 0) return;
        for (const d of days) {
          const name = d.name.trim();
          if (name.length < 2) throw new Refused("invalid_request", { field: "name" });
          await tx.ourCities.addHoliday({ on: d.on, name });
        }
        await write(
          tx,
          us,
          "holidays",
          { kind: "market", id: "mail" },
          { after: { days: days.map((d) => d.on) } },
        );
      }),
    removeHoliday: (us: Us, on: PlainDate): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.ourCities.removeHoliday(on))) throw new NotFound("holiday");
        await write(tx, us, "holidays", { kind: "market", id: "mail" }, { after: { removed: on } });
      }),
  };
}
