import {
  type ColumnMeans,
  differences,
  type Found,
  type FoundCoffee,
  foundInFeed,
  foundInSheet,
  guessColumns,
  type ImportSource,
  type Sheet,
  type ShopifyProduct,
  type StoreDifference,
} from "../../catalog/import";
import { type FlavorFamily, type Missing, missingToPublish } from "../../catalog/publish";
import { type FileStore, type Pictures, PRIVATE } from "../../ports/files";
import { HelperSilent } from "../../ports/helper-silent";
import type { LabelReader, LabelWords } from "../../ports/label-reader";
import type { Secrets } from "../../ports/secrets";
import type { Sheets } from "../../ports/sheets";
import type { TheirStore } from "../../ports/their-store";
import { LARGEST_SHEET_MB } from "../../shared/limits";
import { type Cents, cents } from "../../shared/money";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import {
  asPerson,
  type CoffeeRecord,
  DEFAULT_GRINDS,
  draftOf,
  type ShopToolDeps,
  sizeLabel,
} from "./coffees";

// Coffees from a shop's own store or from a file (docs/OWNERS.md, part 4). What was sent is kept as it came, and read
// again on every page, so a new meaning of a column changes everything at once and nothing is half brought in.

export interface ImportRecord {
  readonly id: string;
  readonly source: ImportSource;
  /** The address of the store, or the name of the file. */
  readonly from: string;
  readonly at: Date;
  readonly fileKey: string;
  readonly finished: boolean;
}
export interface Memory {
  readonly columns: Readonly<Record<string, ColumnMeans>>;
  /** "lg" weighs 907 grams. */
  readonly sizes: Readonly<Record<string, number>>;
}
export interface Imports {
  start(
    shopId: string,
    o: { readonly source: ImportSource; readonly from: string; readonly fileKey: string },
    by: string,
  ): Promise<string>;
  get(shopId: string, id: string): Promise<ImportRecord>;
  finish(
    shopId: string,
    id: string,
    o: { readonly created: number; readonly skipped: number; readonly at: Date },
  ): Promise<void>;
  memory(shopId: string, source: ImportSource): Promise<Memory>;
  remember(shopId: string, source: ImportSource, memory: Memory): Promise<void>;
}

export interface StoreRecord {
  readonly shopId: string;
  /** "bluedoorroasters.com" */
  readonly host: string;
  readonly looksEveryNight: boolean;
  /** null: always ask. */
  readonly takePriceUpTo: Cents | null;
  readonly lastLookedAt: Date | null;
  readonly silentNights: number;
}
export interface StoreChangeRecord {
  readonly id: string;
  readonly difference: StoreDifference;
}
export interface OwnStores {
  get(shopId: string): Promise<StoreRecord | null>;
  save(shopId: string, host: string): Promise<void>;
  change(
    shopId: string,
    set: { readonly looksEveryNight?: boolean; readonly takePriceUpTo?: Cents | null },
  ): Promise<void>;
  toLookAt(): Promise<readonly StoreRecord[]>;
  looked(shopId: string, at: Date, error: string | null): Promise<void>;
  waiting(shopId: string): Promise<readonly StoreChangeRecord[]>;
  /** What is new stands there, and what is not true anymore goes away. Returns how many are new. */
  put(shopId: string, found: readonly StoreDifference[], at: Date): Promise<number>;
  decide(
    shopId: string,
    ids: readonly string[],
    o: { readonly take: boolean; readonly by: string; readonly at: Date },
  ): Promise<void>;
}

export interface ImportDeps extends ShopToolDeps {
  readonly files: FileStore;
  readonly secrets: Secrets;
  readonly sheets: Sheets;
  readonly theirStore: TheirStore;
}

/** Web 8.23: "up to 20 MB". */
export const LARGEST_SHEET = LARGEST_SHEET_MB * 1024 * 1024;

const keyFor = (secrets: Secrets, ending: string): string =>
  `${PRIVATE}imports/${secrets
    .token()
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase()
    .slice(0, 28)}.${ending}`;

/** "https://www.bluedoorroasters.com/collections/coffee" is "bluedoorroasters.com". */
export function hostOf(address: string): string {
  const text = address.trim().toLowerCase();
  let host = "";
  try {
    host = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    // Not an address at all.
  }
  if (!/^(?=.{4,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) {
    throw new Refused("invalid_request", { field: "url", why: "no_address" });
  }
  return host;
}

/** Each one asks a server that is not ours, or reads a large file. */
const MOST_AN_HOUR = 3;

const notTooOften = ({ unit, clock }: Pick<ImportDeps, "unit" | "clock">, m: Member): Promise<void> =>
  unit.run(asPerson(m), async (tx) => {
    const hour = new Date(Math.floor(clock.now().getTime() / 3_600_000) * 3_600_000);
    if ((await tx.count(`import:${m.shopId}`, hour)) > MOST_AN_HOUR) throw new Refused("too_often");
  });

/** "Find my coffees" (Web 8.4). */
export const makeImportFromStore =
  ({ unit, clock, files, secrets, theirStore }: ImportDeps) =>
  async (m: Member, address: string): Promise<{ readonly id: string }> => {
    const host = hostOf(address);
    await notTooOften({ unit, clock }, m);
    const products = await theirStore.products(host);
    if (products === "no_store" || products === "closed") {
      throw new Refused("invalid_request", { field: "url", why: products });
    }
    const fileKey = keyFor(secrets, "json");
    await files.put({
      key: fileKey,
      bytes: new TextEncoder().encode(JSON.stringify(products)),
      type: "application/json",
    });
    return unit.run(asPerson(m), async (tx) => {
      const id = await tx.imports.start(m.shopId, { source: "shopify_feed", from: host, fileKey }, m.userId);
      return { id };
    });
  };

/** "Choose the file" (Web 8.23). */
export const makeImportFromFile =
  ({ unit, clock, files, secrets, sheets }: ImportDeps) =>
  async (
    m: Member,
    o: { readonly source: ImportSource; readonly name: string; readonly bytes: Uint8Array },
  ): Promise<{ readonly id: string }> => {
    if (o.bytes.length > LARGEST_SHEET)
      throw new Refused("invalid_request", { field: "file", why: "too_large" });
    await notTooOften({ unit, clock }, m);
    const sheet = await sheets.read(o.bytes);
    if (typeof sheet === "string") throw new Refused("invalid_request", { field: "file", why: sheet });
    // Kept as we read it, so an odd file is opened only once.
    const fileKey = keyFor(secrets, "json");
    await files.put({
      key: fileKey,
      bytes: new TextEncoder().encode(JSON.stringify(sheet)),
      type: "application/json",
    });
    return unit.run(asPerson(m), async (tx) => {
      const from = o.name.replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(0, 120) || "your file";
      return { id: await tx.imports.start(m.shopId, { source: o.source, from, fileKey }, m.userId) };
    });
  };

export interface LookedAtImport {
  readonly job: ImportRecord;
  readonly found: Found;
  /** Only for a file: its columns, what they mean, and their first line. */
  readonly columns:
    | readonly {
        readonly name: string;
        readonly means: ColumnMeans;
        readonly first: string;
      }[]
    | null;
  readonly coffees: readonly (FoundCoffee & {
    readonly missing: readonly Missing[];
    readonly known: boolean;
  })[];
}

const wordsIn = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));

/** Without the price that the owner may still type in, and with every roast day of the shop. */
const lacks = (c: FoundCoffee, days: number): Missing[] =>
  missingToPublish({
    name: c.name,
    flavorFamily: c.taste,
    sizes: c.sizes.map((s) => ({ grams: s.grams ?? 0, priceCents: s.cents ?? 0, onSale: true })),
    roastWeekdays: Array.from({ length: days }, (_, i) => i),
    readyBags: 0,
    photos: c.photo ? 1 : 0,
    flavored: false,
    ingredients: "",
    saysOrganic: false,
    hasOrganicCertificate: false,
    words: c.name,
  });

const isKnown = (c: FoundCoffee, here: readonly CoffeeRecord[]): boolean =>
  here.some((h) => h.importRef === c.ref || h.name.trim().toLowerCase() === c.name.trim().toLowerCase());

type Look = Pick<ImportDeps, "unit" | "files">;

async function lookAt({ unit, files }: Look, m: Member, id: string): Promise<LookedAtImport> {
  const { job, memory, here, days } = await unit.look(asPerson(m), async (tx) => {
    const found = await tx.imports.get(m.shopId, id);
    return {
      job: found,
      memory: await tx.imports.memory(m.shopId, found.source),
      here: await tx.catalog.of(m.shopId),
      days: (await tx.days.rhythms(m.shopId)).length,
    };
  });
  const bytes = await files.get(job.fileKey);
  if (!bytes) throw new NotFound("import");
  const content = wordsIn(bytes);
  let found: Found;
  let columns: LookedAtImport["columns"] = null;
  if (job.source === "shopify_feed") {
    found = foundInFeed(content as readonly ShopifyProduct[], memory.sizes);
  } else {
    const sheet = content as Sheet;
    const guess = guessColumns(sheet.columns);
    const means = Object.fromEntries(
      sheet.columns.map((c) => [c, memory.columns[c] ?? guess[c] ?? "leave_out"] as const),
    );
    found = foundInSheet(sheet, means, memory.sizes);
    columns = sheet.columns.map((name, i) => ({
      name,
      means: means[name] ?? "leave_out",
      first: (sheet.rows.find((r) => (r[i] ?? "").trim() !== "")?.[i] ?? "").slice(0, 80),
    }));
  }
  return {
    job,
    found,
    columns,
    coffees: found.coffees.map((c) => ({ ...c, missing: lacks(c, days), known: isKnown(c, here) })),
  };
}

export const makeLookAtImport =
  (deps: Look) =>
  (m: Member, id: string): Promise<LookedAtImport> =>
    lookAt(deps, m, id);

/** What a column means, and that "lg" is two pounds. Remembered for the next file (Web 8.24). */
export const makeSetImportColumns =
  ({ unit }: ShopToolDeps) =>
  (m: Member, id: string, set: Partial<Memory>): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const job = await tx.imports.get(m.shopId, id);
      const memory = await tx.imports.memory(m.shopId, job.source);
      // One column for each meaning: the new one takes it from the old one.
      const taken = new Set<ColumnMeans>(Object.values(set.columns ?? {}));
      taken.delete("leave_out");
      const before = Object.fromEntries(
        Object.entries(memory.columns).map(([c, x]) => [c, taken.has(x) ? "leave_out" : x] as const),
      );
      await tx.imports.remember(m.shopId, job.source, {
        columns: { ...before, ...set.columns },
        sizes: { ...memory.sizes, ...set.sizes },
      });
    });

export interface Chosen {
  readonly ref: string;
  readonly taste: FlavorFamily | null;
  /** For the smallest size, when the store had no price. */
  readonly price: Cents | null;
  readonly publish: boolean;
}

/** Puts one coffee of theirs on the shelf, as a draft. The picture comes a moment later. */
async function bringIn(
  tx: Tx,
  o: {
    readonly shopId: string;
    readonly source: ImportSource;
    readonly coffee: FoundCoffee;
    readonly taste: FlavorFamily | null;
    readonly price: Cents | null;
    readonly days: readonly string[];
    readonly by: string;
  },
): Promise<string> {
  const { coffee } = o;
  const id = await tx.catalog.add(
    o.shopId,
    {
      fields: {
        name: coffee.name,
        taste: o.taste ?? coffee.taste,
        notes: coffee.notes,
        description: coffee.description,
        decaf: /\bdecaf/i.test(coffee.name),
      },
      import: { source: o.source, ref: coffee.ref },
    },
    o.by,
  );
  const sizes = coffee.sizes.filter((s) => s.grams !== null);
  for (const [i, s] of sizes.entries()) {
    const price = s.cents ?? (i === 0 ? o.price : null);
    if (s.grams === null || price === null) continue;
    await tx.catalog.saveSize(id, {
      id: null,
      label: sizeLabel(s.grams),
      grams: s.grams,
      price: cents(price),
      grinds: DEFAULT_GRINDS,
      available: true,
    });
  }
  await tx.catalog.setDays(id, o.days);
  if (coffee.photo) {
    await tx.outbox.add({ kind: "their_picture", about: { coffeeId: id, url: coffee.photo } });
  }
  return id;
}

/** "Publish 9 coffees" (Web 8.5). Whatever still needs something stays a draft. */
export const makeFinishImport =
  (deps: ImportDeps) =>
  async (
    m: Member,
    id: string,
    chosen: readonly Chosen[],
  ): Promise<{ readonly published: number; readonly drafts: number }> => {
    const look = await lookAt(deps, m, id);
    return deps.unit.run(asPerson(m), async (tx) => {
      const now = deps.clock.now();
      const job = await tx.imports.get(m.shopId, id);
      if (job.finished) throw new Refused("changed_meanwhile");
      const days = (await tx.days.rhythms(m.shopId)).map((r) => r.id);
      let published = 0;
      let drafts = 0;
      for (const wish of chosen) {
        const coffee = look.coffees.find((c) => c.ref === wish.ref);
        if (!coffee || coffee.known) continue;
        const made = await bringIn(tx, {
          shopId: m.shopId,
          source: job.source,
          coffee,
          taste: wish.taste,
          price: wish.price,
          days,
          by: m.userId,
        });
        const after = (await tx.catalog.of(m.shopId)).find((c) => c.id === made);
        const ready = after !== undefined && missingToPublish(draftOf(after)).length === 0;
        if (wish.publish && ready) {
          await tx.catalog.change(
            made,
            { status: "published", saleState: "on_sale", publishedAt: now },
            m.userId,
            now,
          );
          published += 1;
        } else drafts += 1;
      }
      await tx.imports.finish(m.shopId, id, {
        created: published + drafts,
        skipped: look.found.skipped.length,
        at: now,
      });
      // From tonight on we look whether something changed there.
      if (job.source === "shopify_feed") await tx.stores.save(m.shopId, job.from);
      return { published, drafts };
    });
  };

/** Theirs is on another server, so it is fetched outside of any request, once. */
export const makeFetchTheirPicture =
  ({
    unit,
    files,
    pictures,
    secrets,
    theirStore,
  }: Pick<ImportDeps, "unit" | "files" | "secrets" | "theirStore"> & {
    readonly pictures: Pictures;
  }) =>
  async (coffeeId: string, url: string): Promise<void> => {
    const bytes = await theirStore.picture(url);
    const picture = bytes && (await pictures.clean(bytes));
    // No picture: the coffee shows a bag in the color of the shop, as before.
    if (!picture) return;
    const key = `coffees/${secrets
      .token()
      .replace(/[^A-Za-z0-9]/g, "")
      .toLowerCase()
      .slice(0, 28)}.jpg`;
    await files.put({ key, bytes: picture.bytes, type: picture.type });
    await unit.run(SYSTEM, (tx) => tx.catalog.addTheirPhoto(coffeeId, key));
  };

// ---- Every night -------------------------------------------------------------------------------------

/** After so many nights without an answer we stop looking, and Web 8.20 says so. */
export const SILENT_NIGHTS = 3;

/** Does this difference go away by itself? Only a small price change, and only when the owner said so. */
const takenByRule = (d: StoreDifference, upTo: Cents | null): boolean =>
  d.kind === "price" && upTo !== null && Math.abs(d.there - d.here) <= upTo;

async function take(tx: Tx, shopId: string, d: StoreDifference, by: string, at: Date): Promise<void> {
  if (d.kind === "new_coffee") {
    const days = (await tx.days.rhythms(shopId)).map((r) => r.id);
    await bringIn(tx, {
      shopId,
      source: "shopify_feed",
      coffee: d.coffee,
      taste: null,
      price: null,
      days,
      by,
    });
    return;
  }
  const c = await tx.catalog.get(shopId, d.coffeeId);
  if (d.kind === "price") {
    const size = c.sizes.find((s) => s.grams === d.grams);
    if (size) await tx.catalog.saveSize(c.id, { ...size, price: cents(d.there) });
  }
  if (d.kind === "sold_out") await tx.catalog.change(c.id, { saleState: "sold_out" }, by, at);
  if (d.kind === "back") await tx.catalog.change(c.id, { saleState: "on_sale" }, by, at);
  if (d.kind === "gone") await tx.catalog.change(c.id, { status: "archived" }, by, at);
}

const hereOf = (c: CoffeeRecord) => ({
  id: c.id,
  ref: c.importRef ?? "",
  name: c.name,
  saleState: c.saleState,
  sizes: c.sizes.filter((s) => s.available).map((s) => ({ grams: s.grams, cents: s.price })),
});

/** "We look at your public product list once a night" (Web 8.20). */
export const makeLookAtStores =
  ({ unit, clock, theirStore }: Pick<ImportDeps, "unit" | "clock" | "theirStore">) =>
  async (): Promise<number> => {
    const stores = await unit.run(SYSTEM, (tx) => tx.stores.toLookAt());
    return oneByOne(stores, async (store) => {
      let answer: Awaited<ReturnType<TheirStore["products"]>>;
      try {
        answer = await theirStore.products(store.host);
      } catch (error) {
        if (!(error instanceof HelperSilent)) throw error;
        answer = "no_store";
      }
      return unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        if (typeof answer === "string") {
          await tx.stores.looked(store.shopId, at, answer);
          if (store.silentNights + 1 >= SILENT_NIGHTS) {
            await tx.stores.change(store.shopId, { looksEveryNight: false });
          }
          return 0;
        }
        const memory = await tx.imports.memory(store.shopId, "shopify_feed");
        const all = await tx.catalog.of(store.shopId);
        const here = all.filter((c) => c.importRef?.startsWith("shopify:") && c.status !== "archived");
        const gone = new Set(all.filter((c) => c.status === "archived").map((c) => c.importRef));
        const found = differences(foundInFeed(answer, memory.sizes).coffees, here.map(hereOf)).filter(
          // What was archived here is gone on purpose.
          (d) => !(d.kind === "new_coffee" && gone.has(d.ref)),
        );
        const small = found.filter((d) => takenByRule(d, store.takePriceUpTo));
        for (const d of small) await take(tx, store.shopId, d, "rule", at);
        await tx.stores.looked(store.shopId, at, null);
        const fresh = await tx.stores.put(
          store.shopId,
          found.filter((d) => !small.includes(d)),
          at,
        );
        if (fresh > 0) {
          await tx.outbox.add({
            kind: "email",
            email: "store_changed",
            about: { roasteryId: store.shopId, at: at.toISOString() },
          });
        }
        return fresh;
      });
    });
  };

/** "Take it", "Take all three", "Not now" (Web 8.20). */
export const makeAnswerStoreChange =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, ids: readonly string[], yes: boolean): Promise<{ readonly taken: number }> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      const mine = (await tx.stores.waiting(m.shopId)).filter((c) => ids.includes(c.id));
      if (yes) for (const c of mine) await take(tx, m.shopId, c.difference, m.userId, at);
      await tx.stores.decide(
        m.shopId,
        mine.map((c) => c.id),
        { take: yes, by: m.userId, at },
      );
      return { taken: yes ? mine.length : 0 };
    });

export const makeSetStore =
  ({ unit }: ShopToolDeps) =>
  (
    m: Member,
    set: { readonly looksEveryNight?: boolean; readonly takePriceUpTo?: Cents | null },
  ): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      if (!(await tx.stores.get(m.shopId))) throw new NotFound("store");
      await tx.stores.change(m.shopId, set);
    });

// ---- A photo of the bag --------------------------------------------------------------------------------

/** "We read name, origin, notes, and size from the label. You check it." (Web 8.12). */
export const makeReadLabel =
  ({ pictures, labelReader }: { readonly pictures: Pictures; readonly labelReader: LabelReader }) =>
  async (bytes: Uint8Array): Promise<LabelWords | null> => {
    if (!labelReader.works) throw new NotFound("label reader");
    const picture = await pictures.clean(bytes);
    if (!picture) throw new Refused("invalid_request", { field: "photo", why: "not_a_picture" });
    return labelReader.read(picture.bytes);
  };
