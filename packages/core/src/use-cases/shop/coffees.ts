import type { CoffeeColor } from "../../catalog/color";
import {
  type CoffeeDraft,
  type FlavorFamily,
  type Missing,
  missingToPublish,
  type Warning,
  warningsFor,
} from "../../catalog/publish";
import type { RoastLevel } from "../../catalog/taste";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { Who } from "../../shared/who";
import { changed } from "../orders/changed";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import { freshBags } from "./ready-bags";
import type { OldBags } from "./what-ends";

// The shelf of a shop, as its owner changes it (docs/OWNERS.md, part 4). Everything is written as the person themselves,
// so the database asks once more who may: an owner or a manager, and staff only for "sold out" and ready bags.

export type SaleState = "on_sale" | "sold_out" | "season_over";
export type Grind = "whole_bean" | "drip" | "espresso" | "french_press";
export type BrewMethod = "v60" | "chemex" | "french_press" | "aeropress" | "espresso" | "drip" | "cold_brew";

export interface CoffeeFields {
  readonly name: string;
  readonly taste: FlavorFamily | null;
  readonly roastLevel: RoastLevel | null;
  readonly notes: readonly string[];
  readonly decaf: boolean;
  readonly organic: boolean;
  readonly flavored: boolean;
  readonly ingredients: string | null;
  readonly allergens: string | null;
  readonly origin: string | null;
  readonly producer: string | null;
  readonly process: string | null;
  readonly variety: string | null;
  readonly grownAt: string | null;
  readonly harvest: string | null;
  readonly description: string | null;
  readonly bestFrom: number | null;
  readonly bestUntil: number | null;
  readonly maxBags: number | null;
  readonly onSaleFrom: PlainDate | null;
  readonly onSaleUntil: PlainDate | null;
  /** The field it stands on in the app. Null: what follows from its taste (`colorOf`). */
  readonly color: CoffeeColor | null;
}
export interface SizeRecord {
  readonly id: string;
  readonly label: string;
  readonly grams: number;
  readonly price: Cents;
  readonly grinds: readonly Grind[];
  readonly available: boolean;
  readonly ready: { readonly bags: number; readonly roastedOn: PlainDate } | null;
}
export interface CoffeeRecord extends CoffeeFields {
  readonly id: string;
  readonly slug: string;
  readonly kind: "coffee" | "set";
  readonly status: "draft" | "published" | "archived";
  readonly saleState: SaleState;
  /** Ids of its roast days, and their weekdays. */
  readonly days: readonly string[];
  readonly weekdays: readonly number[];
  readonly sizes: readonly SizeRecord[];
  readonly photos: number;
  /** An accepted organic certificate of the shop. */
  readonly organicPaper: boolean;
  readonly importRef: string | null;
  readonly parts: readonly { readonly coffeeId: string; readonly name: string; readonly grams: number }[];
}
export interface RecipeRecord {
  readonly method: BrewMethod;
  readonly coffeeGrams: number;
  readonly waterGrams: number;
  readonly waterC: number | null;
  readonly grind: "fine" | "medium_fine" | "medium" | "coarse" | null;
  readonly steps: readonly { readonly at: number; readonly toGrams: number | null; readonly text: string }[];
}
export interface NewCoffee {
  readonly fields: Partial<CoffeeFields> & { readonly name: string };
  readonly kind?: "coffee" | "set";
  readonly import?: { readonly source: string; readonly ref: string };
}
export interface NewSize {
  readonly id: string | null;
  readonly label: string;
  readonly grams: number;
  readonly price: Cents;
  readonly grinds: readonly Grind[];
  readonly available: boolean;
}
/** A picture that is there (`id`), or the file of a new one (`key`). */
export type PictureInOrder = { readonly id: string } | { readonly key: string };

export interface Catalog {
  of(shopId: string): Promise<readonly CoffeeRecord[]>;
  get(shopId: string, id: string): Promise<CoffeeRecord>;
  add(shopId: string, c: NewCoffee, by: string): Promise<string>;
  change(
    id: string,
    set: Partial<CoffeeFields> & {
      readonly status?: CoffeeRecord["status"];
      readonly saleState?: SaleState;
      readonly publishedAt?: Date;
    },
    by: string,
    at: Date,
  ): Promise<void>;
  setDays(id: string, days: readonly string[]): Promise<void>;
  saveSize(coffeeId: string, size: NewSize): Promise<string>;
  /** false: it was sold once, so it stays in the books and is only switched off. */
  deleteSize(id: string): Promise<boolean>;
  setReady(
    sizeId: string,
    ready: { readonly bags: number; readonly roastedOn: PlainDate } | null,
  ): Promise<void>;
  /** Coffees of all shops with ready bags that are older than their city allows. */
  tooOld(now: Date): Promise<readonly OldBags[]>;
  /** Why it cannot go for good: somebody bought or roasted it, or it is part of a set. */
  neededBy(id: string): Promise<"history" | "a_set" | null>;
  delete(id: string): Promise<void>;
  sort(shopId: string, ids: readonly string[]): Promise<void>;
  recipes(id: string): Promise<readonly RecipeRecord[]>;
  saveRecipe(id: string, recipe: RecipeRecord): Promise<void>;
  deleteRecipe(id: string, method: BrewMethod): Promise<void>;
  /** Returns the keys of pictures that nobody shows anymore. */
  setPhotos(id: string, photos: readonly PictureInOrder[], alt: string): Promise<readonly string[]>;
  /** Pictures of coffees that nobody has tried to cut out yet. */
  picturesToCut(most: number): Promise<readonly { readonly id: string; readonly key: string }[]>;
  /** null: it cannot be cut out. */
  triedToCut(id: string, key: string | null): Promise<void>;
  /** One that came from their own store. It goes behind those that are there. */
  addTheirPhoto(id: string, key: string): Promise<void>;
  setParts(
    id: string,
    parts: readonly { readonly coffeeId: string; readonly grams: number }[],
  ): Promise<void>;
  /** Paid bags in roasts that are not done. */
  ordered(ids: readonly string[]): Promise<ReadonlyMap<string, number>>;
}

export interface ShopToolDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
export interface CoffeeState {
  readonly id: string;
  /** Customers see it. */
  readonly isOnPage: boolean;
  readonly missing: readonly Missing[];
  readonly warnings: readonly Warning[];
}

export const asPerson = (m: Member): Who => ({ kind: "user", userId: m.userId });

export const draftOf = (c: CoffeeRecord): CoffeeDraft => ({
  name: c.name,
  flavorFamily: c.taste,
  sizes: c.sizes.map((s) => ({ grams: s.grams, priceCents: s.price, onSale: s.available })),
  roastWeekdays: c.weekdays,
  readyBags: c.sizes.reduce((n, s) => n + (s.ready?.bags ?? 0), 0),
  photos: c.photos,
  flavored: c.flavored,
  ingredients: c.ingredients ?? "",
  saysOrganic: c.organic,
  hasOrganicCertificate: c.organicPaper,
  words: [c.name, c.description, ...c.notes, c.origin, c.producer].filter(Boolean).join(" "),
});

/** What it lacks, and what looks odd beside the others. */
export function lookAtCoffee(
  c: CoffeeRecord,
  all: readonly CoffeeRecord[],
): { readonly missing: readonly Missing[]; readonly warnings: readonly Warning[] } {
  const draft = draftOf(c);
  const others = all
    .filter((x) => x.id !== c.id && x.status === "published" && x.kind === "coffee")
    .flatMap((x) => x.sizes.filter((s) => s.available).map((s) => s.price / s.grams));
  return { missing: missingToPublish(draft), warnings: warningsFor(draft, others) };
}

/** After every change: a coffee on the page that lost something it needs is a draft again. */
async function settle(tx: Tx, m: Member, id: string, at: Date): Promise<CoffeeState> {
  const all = await tx.catalog.of(m.shopId);
  const c = all.find((x) => x.id === id);
  if (!c) throw new NotFound("coffee");
  const look = lookAtCoffee(c, all);
  const isComplete = look.missing.length === 0;
  const isOnPage = c.status === "published" && isComplete;
  if (c.status === "published" && !isComplete) await tx.catalog.change(id, { status: "draft" }, m.userId, at);
  return { id, isOnPage, ...look };
}

export const DEFAULT_GRINDS: readonly Grind[] = ["whole_bean", "drip", "espresso", "french_press"];
const OUNCE = 28.349523125;

/** "12 oz", "2 lb", "250 g": how a weight stands on a bag. */
export function sizeLabel(grams: number): string {
  const ounces = grams / OUNCE;
  const pounds = ounces / 16;
  if (Math.abs(pounds - Math.round(pounds)) < 0.02 && pounds >= 0.98) return `${Math.round(pounds)} lb`;
  if (Math.abs(ounces - Math.round(ounces)) < 0.06) return `${Math.round(ounces)} oz`;
  return grams >= 1000 && grams % 500 === 0 ? `${grams / 1000} kg` : `${grams} g`;
}

export interface AddCoffee {
  readonly name: string;
  readonly taste: FlavorFamily | null;
  readonly notes: readonly string[];
  readonly price: Cents | null;
  readonly grams: number;
  readonly days: readonly string[];
  readonly publish: boolean;
  readonly copyOf: string | null;
  /** What a photo of the label said, and the photo itself. */
  readonly origin: string | null;
  readonly producer: string | null;
  readonly process: string | null;
  readonly variety: string | null;
  readonly roastLevel: RoastLevel | null;
  readonly upload: string | null;
}

/** "Put it on sale" or "Save as a draft" (Web 8.12), and "Copy" (8.2). */
export const makeAddCoffee =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, o: AddCoffee): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      if (o.copyOf) {
        const from = await tx.catalog.get(m.shopId, o.copyOf);
        const id = await tx.catalog.add(
          m.shopId,
          { fields: { ...from, name: o.name || `${from.name}, copy` } },
          m.userId,
        );
        for (const s of from.sizes) {
          await tx.catalog.saveSize(id, { ...s, id: null });
        }
        for (const r of await tx.catalog.recipes(from.id)) await tx.catalog.saveRecipe(id, r);
        await tx.catalog.setDays(id, from.days);
        return settle(tx, m, id, now);
      }
      const id = await tx.catalog.add(
        m.shopId,
        {
          fields: {
            name: o.name.trim() || "A new coffee",
            taste: o.taste,
            notes: o.notes,
            origin: o.origin,
            producer: o.producer,
            process: o.process,
            variety: o.variety,
            roastLevel: o.roastLevel,
            decaf: /\bdecaf/i.test(o.name),
          },
        },
        m.userId,
      );
      if (o.upload) {
        const list = await picturesOf(tx, [{ id: null, upload: o.upload }], "coffee", now);
        await tx.catalog.setPhotos(id, list, `Bag of ${o.name.trim()}`);
      }
      if (o.price !== null && o.price > 0) {
        await tx.catalog.saveSize(id, {
          id: null,
          label: sizeLabel(o.grams),
          grams: o.grams,
          price: o.price,
          grinds: DEFAULT_GRINDS,
          available: true,
        });
      }
      await tx.catalog.setDays(id, o.days);
      return o.publish ? publish(tx, m, id, now) : settle(tx, m, id, now);
    });

/** On sale, if nothing is missing. */
export async function publish(tx: Tx, m: Member, id: string, at: Date): Promise<CoffeeState> {
  const state = await settle(tx, m, id, at);
  // Not refused: it is saved as a draft, and the page says what is still needed.
  if (state.missing.length > 0) return state;
  await tx.catalog.change(
    id,
    {
      status: "published",
      saleState: "on_sale",
      ...(state.isOnPage ? {} : { publishedAt: at }),
    },
    m.userId,
    at,
  );
  return { ...state, isOnPage: true };
}

/** "Save" (Web 8.2). */
export const makeChangeCoffee =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, id: string, set: Partial<CoffeeFields>, days: readonly string[] | null): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const c = await tx.catalog.get(m.shopId, id);
      const from = set.bestFrom === undefined ? c.bestFrom : set.bestFrom;
      const until = set.bestUntil === undefined ? c.bestUntil : set.bestUntil;
      if ((from === null) !== (until === null) || (from !== null && until !== null && from >= until)) {
        throw new Refused("invalid_request", { field: "bestUntil" });
      }
      if (set.onSaleFrom && set.onSaleUntil && set.onSaleFrom > set.onSaleUntil) {
        throw new Refused("invalid_request", { field: "onSaleUntil" });
      }
      const next = { ...c, ...set, ...(days ? { weekdays: days.map(() => 0) } : {}) };
      // In the same step, because the database never shows a coffee that lacks something the law wants.
      const off = c.status === "published" && lookAtCoffee(next, []).missing.length > 0;
      await tx.catalog.change(id, off ? { ...set, status: "draft" } : set, m.userId, now);
      if (days) await tx.catalog.setDays(id, days);
      return settle(tx, m, id, now);
    });

/** On sale, sold out, done for the season, off the page, archived (Web 8.11, 8.17). Bags already ordered stay. */
export const makeSetCoffeeState =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, id: string, state: SaleState | "draft" | "archived"): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const c = await tx.catalog.get(m.shopId, id);
      if (state === "draft" || state === "archived") {
        await tx.catalog.change(id, { status: state }, m.userId, now);
      } else if (state === "on_sale") {
        // Whoever asked for it hears at eight in the morning that it is back.
        if (c.status !== "published") return publish(tx, m, id, now);
        await tx.catalog.change(id, { saleState: "on_sale" }, m.userId, now);
        // "Only for this roast" is over, too.
        const wasOut = await tx.hands.putBack(id, null);
        if (wasOut || c.saleState !== "on_sale")
          await changed(tx, m, null, "on_sale", { coffee: c.name, page: `/coffees/${id}` });
      } else {
        await tx.catalog.change(id, { saleState: state }, m.userId, now);
        if (state === "sold_out" && c.saleState !== "sold_out")
          await changed(tx, m, null, "sold_out", { coffee: c.name, page: `/coffees/${id}` });
      }
      return settle(tx, m, id, now);
    });

/** Only possible for a coffee nobody ever bought. */
export const makeDeleteCoffee =
  ({ unit }: ShopToolDeps) =>
  (m: Member, id: string): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      await tx.catalog.get(m.shopId, id);
      const why = await tx.catalog.neededBy(id);
      if (why) throw new Refused("too_late", { why });
      await tx.catalog.delete(id);
    });

export const makeSortCoffees =
  ({ unit }: ShopToolDeps) =>
  (m: Member, ids: readonly string[]): Promise<void> =>
    unit.run(asPerson(m), (tx) => tx.catalog.sort(m.shopId, ids));

/** "A size and its price" (Web 8.14). An order keeps the price it was made with. */
export const makeSaveSize =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    id: string,
    size: Omit<NewSize, "label"> & { readonly label: string | null },
  ): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const c = await tx.catalog.get(m.shopId, id);
      if (size.id && !c.sizes.some((s) => s.id === size.id)) throw new NotFound("size");
      const label = size.label?.trim() || sizeLabel(size.grams);
      if (c.sizes.some((s) => s.id !== size.id && s.label.toLowerCase() === label.toLowerCase())) {
        throw new Refused("invalid_request", { field: "grams", why: "there_already" });
      }
      await tx.catalog.saveSize(id, { ...size, label });
      return settle(tx, m, id, clock.now());
    });

export const makeDeleteSize =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, id: string, sizeId: string): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const c = await tx.catalog.get(m.shopId, id);
      const size = c.sizes.find((s) => s.id === sizeId);
      if (!size) throw new NotFound("size");
      if (!(await tx.catalog.deleteSize(sizeId))) {
        await tx.catalog.saveSize(id, { ...size, available: false });
      }
      return settle(tx, m, id, clock.now());
    });

/** "Put 6 bags on sale" (Web 8.3). Returns the last day on which they stand on the page. */
export const makeSetReadyBags =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    o: {
      readonly sizeId: string;
      readonly bags: number;
      readonly roastedOn: PlainDate;
      /** What the page had shown. If somebody has bought one since then, it stays sold (rule 73). */
      readonly saw?: number;
    },
  ): Promise<{ readonly until: PlainDate; readonly bags: number }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const c = (await tx.catalog.of(m.shopId)).find((x) => x.sizes.some((s) => s.id === o.sizeId));
      if (!c) throw new NotFound("size");
      const [shop] = await tx.shopping.shops([m.shopId]);
      if (!shop) throw new NotFound("roastery");
      const today = localTime(now, shop.timeZone).day;
      const days = shop.market.readySaleDays;
      const there = freshBags(c.sizes.find((s) => s.id === o.sizeId)?.ready ?? null, days, today);
      const bags = o.saw === undefined ? o.bags : Math.max(0, (there?.bags ?? 0) + o.bags - o.saw);
      // Bags of two roasts stand on the shelf at the same time, and the page keeps one date for each size. It takes the older one, so nobody
      // gets an older bag than the page has promised.
      const isAdded = o.saw !== undefined && there !== null && o.bags > o.saw;
      const roastedOn = isAdded && there.roastedOn < o.roastedOn ? there.roastedOn : o.roastedOn;
      const until = addDays(roastedOn, days);
      if (bags > 0 && (o.roastedOn > today || until < today)) {
        throw new Refused("invalid_request", {
          field: "roastedOn",
          why: o.roastedOn > today ? "not_yet" : "too_old",
        });
      }
      if (bags > 0 && (await tx.stops.isStopped(c.id, o.roastedOn)))
        throw new Refused("invalid_request", { field: "roastedOn", why: "stopped" });
      await tx.catalog.setReady(o.sizeId, bags > 0 ? { bags, roastedOn } : null);
      if (bags !== (there?.bags ?? 0))
        await changed(tx, m, null, "ready_bags", {
          coffee: c.name,
          n: String(bags),
          page: `/coffees/${c.id}`,
        });
      return { until, bags };
    });

/** "How you brew Guji" (Web 8.15). Returns how many coffees have it now. */
export const makeSaveRecipe =
  ({ unit }: ShopToolDeps) =>
  (m: Member, id: string, recipe: RecipeRecord, sameRoastToo: boolean): Promise<number> =>
    unit.run(asPerson(m), async (tx) => {
      const c = await tx.catalog.get(m.shopId, id);
      const ordered = [...recipe.steps].sort((a, b) => a.at - b.at);
      const clean = { ...recipe, steps: ordered };
      const others = sameRoastToo
        ? (await tx.catalog.of(m.shopId)).filter(
            (x) =>
              x.id !== id && x.kind === "coffee" && x.status !== "archived" && x.roastLevel === c.roastLevel,
          )
        : [];
      for (const x of [c, ...others]) await tx.catalog.saveRecipe(x.id, clean);
      return 1 + others.length;
    });

export const makeDeleteRecipe =
  ({ unit }: ShopToolDeps) =>
  (m: Member, id: string, method: BrewMethod): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      await tx.catalog.get(m.shopId, id);
      await tx.catalog.deleteRecipe(id, method);
    });

/** All pictures in their order (Web 8.13). New ones were sent before, one by one. */
export const makeSetCoffeePhotos =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    id: string,
    photos: readonly { readonly id: string | null; readonly upload: string | null }[],
  ): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const c = await tx.catalog.get(m.shopId, id);
      const list = await picturesOf(tx, photos, "coffee", now);
      await throwAway(tx, await tx.catalog.setPhotos(id, list, `Bag of ${c.name}`));
      return settle(tx, m, id, now);
    });

/** Turns uploads into files, and leaves what is there as it is. */
export async function picturesOf(
  tx: Tx,
  photos: readonly { readonly id: string | null; readonly upload: string | null }[],
  kind: "coffee" | "shop",
  now: Date,
): Promise<PictureInOrder[]> {
  const list: PictureInOrder[] = [];
  for (const p of photos) {
    if (p.id) list.push({ id: p.id });
    else if (p.upload) {
      const [key] = await tx.uploads.use([p.upload], kind, now);
      if (key) list.push({ key });
    }
  }
  return list;
}

/** The files of pictures that nobody shows anymore go a moment later. */
export async function throwAway(tx: Tx, keys: readonly string[]): Promise<void> {
  if (keys.length > 0) await tx.outbox.add({ kind: "remove_files", about: { keys: keys.join(" ") } });
}

export type ManyChange =
  | {
      readonly what: "price";
      readonly how: "add" | "take_off" | "set";
      readonly amount: Cents;
      readonly grams: number;
    }
  | { readonly what: "days"; readonly days: readonly string[] }
  | { readonly what: "on_sale"; readonly on: boolean }
  | { readonly what: "grinds"; readonly grinds: readonly Grind[] };

export interface ManyLine {
  readonly id: string;
  readonly name: string;
  /** Only for a price: the size it is about, and both prices. */
  readonly price: { readonly grams: number; readonly now: Cents; readonly after: Cents } | null;
  readonly before: CoffeeRecord;
  readonly missing: readonly Missing[];
}

const MIN_PRICE = 100;

/** What it costs afterwards. null: it has no such size. */
function newPrice(c: CoffeeRecord, change: Extract<ManyChange, { what: "price" }>): ManyLine["price"] {
  const size = c.sizes.find((s) => s.grams === change.grams);
  if (!size) return null;
  const after = {
    set: change.amount,
    add: cents(size.price + change.amount),
    take_off: cents(size.price - change.amount),
  }[change.how];
  if (after < MIN_PRICE) throw new Refused("invalid_request", { field: "cents", why: "too_low" });
  return { grams: size.grams, now: size.price, after };
}
async function changeOne(tx: Tx, m: Member, c: CoffeeRecord, change: ManyChange, now: Date): Promise<void> {
  switch (change.what) {
    case "price": {
      const price = newPrice(c, change);
      const size = c.sizes.find((s) => s.grams === change.grams);
      if (size && price) await tx.catalog.saveSize(c.id, { ...size, price: price.after });
      return;
    }
    case "days":
      return tx.catalog.setDays(c.id, change.days);
    case "on_sale":
      await tx.catalog.change(c.id, { saleState: change.on ? "on_sale" : "sold_out" }, m.userId, now);
      // "Only for this roast" is over, too.
      if (change.on) await tx.hands.putBack(c.id, null);
      return;
    case "grinds":
      for (const s of c.sizes) await tx.catalog.saveSize(c.id, { ...s, grinds: change.grinds });
  }
}

/** "Change 4 prices" (Web 8.16). Looking and doing go the same way, so the page never promises something else. */
export const makeChangeMany =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    ids: readonly string[],
    change: ManyChange,
    look: boolean,
  ): Promise<{ readonly lines: readonly ManyLine[]; readonly ordered: number }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const all = await tx.catalog.of(m.shopId);
      const chosen = ids.flatMap((id) => all.filter((c) => c.id === id && c.status !== "archived"));
      const lines = chosen.flatMap((c): ManyLine[] => {
        const price = change.what === "price" ? newPrice(c, change) : null;
        if (change.what === "price" && !price) return [];
        const after: CoffeeRecord =
          change.what === "days" ? { ...c, days: change.days, weekdays: change.days.map(() => 1) } : c;
        return [{ id: c.id, name: c.name, price, before: c, missing: missingToPublish(draftOf(after)) }];
      });
      if (!look)
        for (const { before } of lines) {
          await changeOne(tx, m, before, change, now);
          await settle(tx, m, before.id, now);
        }
      const ordered = await tx.catalog.ordered(chosen.map((c) => c.id));
      return { lines, ordered: [...ordered.values()].reduce((n, x) => n + x, 0) };
    });

export interface SetWish {
  readonly id: string | null;
  readonly name: string;
  readonly items: readonly { readonly coffeeId: string; readonly grams: number }[];
  readonly price: Cents;
  readonly maxPerRoast: number | null;
  readonly publish: boolean;
}

/** Roast days on which every coffee of a set is roasted: one date, and nobody waits for the third bag. */
export function sharedDays(coffees: readonly Pick<CoffeeRecord, "days">[]): string[] {
  const [first, ...rest] = coffees;
  return first ? first.days.filter((d) => rest.every((c) => c.days.includes(d))) : [];
}

const contents = (parts: readonly { readonly coffeeId: string; readonly grams: number }[]): string =>
  parts
    .map((p) => `${p.coffeeId} ${p.grams}`)
    .sort()
    .join();

/** "The Tuesday Three" (Web 8.21): one price, one roast, one box. */
export const makeSaveSet =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, o: SetWish): Promise<CoffeeState> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const all = await tx.catalog.of(m.shopId);
      const parts = o.items.map((i) => {
        const c = all.find((x) => x.id === i.coffeeId && x.kind === "coffee");
        if (!c) throw new NotFound("coffee");
        return { c, grams: i.grams };
      });
      if (new Set(o.items.map((i) => i.coffeeId)).size !== o.items.length) {
        throw new Refused("invalid_request", { field: "items", why: "twice" });
      }
      const taste = parts.every((p) => p.c.taste === parts[0]?.c.taste) ? (parts[0]?.c.taste ?? null) : null;
      const fields = {
        name: o.name,
        maxBags: o.maxPerRoast,
        // A set of different tastes stands with the one that comes first in it.
        taste: taste ?? parts[0]?.c.taste ?? null,
        decaf: parts.every((p) => p.c.decaf),
        organic: parts.every((p) => p.c.organic),
        flavored: parts.some((p) => p.c.flavored),
        ingredients: parts.flatMap((p) => (p.c.ingredients ? [p.c.ingredients] : [])).join("; ") || null,
        allergens: parts.flatMap((p) => (p.c.allergens ? [p.c.allergens] : [])).join("; ") || null,
      };
      let id = o.id;
      if (id) {
        const before = await tx.catalog.get(m.shopId, id);
        if (before.kind !== "set") throw new NotFound("set");
        await tx.catalog.change(id, fields, m.userId, now);
        // What is packed holds the coffees as they were. Nobody buys it as something else, and a stopped roast finds all of its bags.
        if (contents(before.parts) !== contents(o.items))
          for (const s of before.sizes) if (s.ready) await tx.catalog.setReady(s.id, null);
      } else {
        id = await tx.catalog.add(m.shopId, { fields, kind: "set" }, m.userId);
      }
      const size = (await tx.catalog.get(m.shopId, id)).sizes[0];
      const grinds = DEFAULT_GRINDS.filter((g) =>
        parts.every((p) => p.c.sizes.some((s) => s.grinds.includes(g))),
      );
      await tx.catalog.saveSize(id, {
        id: size?.id ?? null,
        label: `${parts.length} × ${sizeLabel(parts[0]?.grams ?? 0)}`,
        grams: parts.reduce((n, p) => n + p.grams, 0),
        price: o.price,
        grinds: grinds.length > 0 ? grinds : ["whole_bean"],
        available: true,
      });
      await tx.catalog.setParts(
        id,
        parts.map((p) => ({ coffeeId: p.c.id, grams: p.grams })),
      );
      await tx.catalog.setDays(id, sharedDays(parts.map((p) => p.c)));
      return o.publish ? publish(tx, m, id, now) : settle(tx, m, id, now);
    });
