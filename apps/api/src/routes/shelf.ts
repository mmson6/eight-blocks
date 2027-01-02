import type { CoffeeOnPage, CoffeeOnShelf } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  addCoffee,
  answerStoreChange,
  type CoffeeLine,
  type CoffeeSheet,
  changeCoffee,
  changeMany,
  deleteCoffee,
  deleteGood,
  deleteRecipe,
  deleteSize,
  done,
  finishImport,
  getImport,
  getShopCoffee,
  getStore,
  importFromFile,
  importFromStore,
  listGoods,
  listShopCoffees,
  lookAtSet,
  type ManyChange,
  type Recipe,
  readLabel,
  type SizeOfCoffee,
  saveGood,
  saveRecipe,
  saveSet,
  saveSize,
  sendShopPicture,
  setCoffeePhotos,
  setCoffeeState,
  setImportColumns,
  setReadyBags,
  setStore,
  sortCoffees,
  whatItKeeps,
  wouldLike,
} from "@eightblocks/contracts";
import {
  bagKeeps,
  type CoffeeInNumbers,
  type CoffeeRecord,
  cents,
  colorOf,
  isOnPage,
  type ManyChange as Many,
  type ManyLine,
  type OpenNumbers,
  plainDate,
  priceLook,
  type RecipeRecord,
  Refused,
  type RhythmRecord,
  type StoreDifference,
  shelfNumbers,
  sizeLabel,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull, lookOf } from "../views";
import { atWork } from "./work";

// The coffees of a shop, for its team (Web 8.1 to 8.5, 8.11 to 8.17, 8.20 to 8.24).

const toFahrenheit = (celsius: number): number => Math.round(celsius * 1.8 + 32);
const toCelsius = (fahrenheit: number): number => Math.round((fahrenheit - 32) / 0.18) / 10;

const sizesOf = ({ coffee }: CoffeeOnShelf, numbers: CoffeeInNumbers | null): SizeOfCoffee[] =>
  coffee.sizes.map((s) => ({
    id: s.id,
    label: s.label,
    grams: s.grams,
    cents: s.price,
    grinds: [...s.grinds],
    available: s.available,
    ready: s.ready,
    keeps: numbers?.keeps.get(s.id) ?? null,
  }));

const dayBrief = (r: RhythmRecord) => ({ id: r.id, weekday: r.weekday, everyWeeks: r.everyWeeks });

const recipeView = (r: RecipeRecord): Recipe => ({
  method: r.method,
  coffeeGrams: r.coffeeGrams,
  waterGrams: r.waterGrams,
  waterF: r.waterC === null ? null : toFahrenheit(r.waterC),
  grind: r.grind,
  steps: r.steps.map((s) => ({ ...s })),
});

/** "$17.00 to $18.00", "Tuesday to Tuesday and Thursday": one line for each coffee that changes. */
function lineInWords(
  l: ManyLine,
  change: ManyChange,
  {
    rhythms: days,
    coffees,
  }: { readonly rhythms: readonly RhythmRecord[]; readonly coffees: readonly CoffeeOnShelf[] },
) {
  const names = (ids: readonly string[]) =>
    w.weekdays(days.filter((d) => ids.includes(d.id)).map((d) => d.weekday)) || "No roast day";
  switch (change.what) {
    case "price":
      return { now: w.usd(l.price?.now ?? 0), after: w.usd(l.price?.after ?? 0) };
    case "days":
      return { now: names(l.before.days), after: names(change.days) };
    case "on_sale": {
      const coffee = coffees.find((c) => c.coffee.id === l.id);
      const now = coffee ? w.standOfCoffee(coffee).words : "";
      // A draft stays one.
      return { now, after: !coffee || !isOnPage(coffee.state) ? now : change.on ? "On sale" : "Sold out" };
    }
    case "grinds": {
      const all = [...new Set(l.before.sizes.flatMap((s) => s.grinds))];
      return { now: all.map(w.grind).join(", "), after: change.grinds.map(w.grind).join(", ") };
    }
  }
}

function changeInWords(d: StoreDifference) {
  switch (d.kind) {
    case "price":
      return {
        name: d.name,
        coffeeId: d.coffeeId,
        size: sizeLabel(d.grams),
        here: w.usd(d.here),
        there: w.usd(d.there),
      };
    case "sold_out":
      return { name: d.name, coffeeId: d.coffeeId, size: null, here: "On sale", there: "Sold out" };
    case "back":
      return { name: d.name, coffeeId: d.coffeeId, size: null, here: "Sold out", there: "On sale" };
    case "gone":
      return { name: d.name, coffeeId: d.coffeeId, size: null, here: "Here", there: "Not there" };
    case "new_coffee": {
      const price = d.coffee.sizes.find((s) => s.cents !== null)?.cents;
      return {
        name: d.coffee.name,
        coffeeId: null,
        size: null,
        here: "Not here",
        there: price ? w.usd(price) : "New",
      };
    }
  }
}

const dayOrNull = (day: string | null) => (day ? plainDate(day) : null);

export const fileIn = (body: unknown, field: string): Uint8Array => {
  if (!Buffer.isBuffer(body)) throw new Refused("invalid_request", { field });
  return new Uint8Array(body);
};

export function shelfRoutes(open: Open, app: App) {
  const { shelf } = app.pages;
  const photo = (p: { readonly key: string; readonly alt: string } | null) =>
    p && { url: `${app.config.filesUrl}/${p.key}`, alt: p.alt };

  /** What the numbers say about each coffee. Null: not theirs to see. */
  const numbersFor = <T>(
    call: Pick<Entered, "me" | "shop" | "who" | "us" | "weType">,
    page: (at: OpenNumbers) => T,
  ): Promise<T> | null => {
    const { at } = atWork(call);
    return !at.can.numbers || call.weType
      ? null
      : app.lookAtNumbers({ who: at.who, shopId: at.shopId }, page);
  };

  const aroundOf = ({ around: { menu, ...rest } }: CoffeeOnShelf) => ({ ...rest, look: lookOf(app, menu) });

  const lineOf = (o: CoffeeOnShelf, numbers: CoffeeInNumbers | null): CoffeeLine => ({
    ...aroundOf(o),
    id: o.coffee.id,
    name: o.coffee.name,
    kind: o.coffee.kind,
    state: o.state,
    photo: photo(o.photo),
    taste: o.coffee.taste,
    notes: [...o.coffee.notes],
    days: [...o.coffee.weekdays],
    sizes: sizesOf(o, numbers),
    missing: [...o.missing],
    warnings: [...o.warnings],
    ordered: o.ordered,
    greenEndsOn: numbers?.greenEndsOn ?? null,
  });

  const sheetOf = (o: CoffeeOnPage, numbers: CoffeeInNumbers | null): CoffeeSheet => {
    const { coffee: c } = o;
    return {
      ...aroundOf(o),
      ...fieldsOf(c),
      id: c.id,
      slug: c.slug,
      kind: c.kind,
      state: o.state,
      organicPaper: c.organicPaper,
      days: [...c.days],
      sizes: sizesOf(o, numbers),
      photos: o.photos.map((p) => ({
        id: p.id,
        url: `${app.config.filesUrl}/${p.key}`,
        alt: p.alt,
        turnedAway: p.turnedAway,
        bagFound: p.bagFound,
      })),
      recipes: o.recipes.map(recipeView),
      madeOf:
        numbers?.lots.map((l) => ({
          lotId: l.id,
          name: l.name,
          lot: l.code,
          shareBps: l.shareBps,
          centsPerLb: l.centsPerLb,
          lbInShop: l.onHandLb,
        })) ?? null,
      lossBps: numbers && numbers.lots.length > 0 ? numbers.lossBps : null,
      set: c.parts.map((p) => ({ coffee: p.coffeeId, name: p.name, grams: p.grams })),
      missing: [...o.missing],
      warnings: [...o.warnings],
      ordered: o.ordered,
      sold: o.sold,
      changedAt: iso(o.changedAt),
      changedBy: o.changedBy,
      allDays: o.rhythms.map(dayBrief),
    };
  };

  open(listShopCoffees, async (call) => {
    const [s, numbers] = await Promise.all([shelf.shelf(atWork(call).at), numbersFor(call, shelfNumbers)]);
    return {
      coffees: s.coffees.map((c) => lineOf(c, numbers?.get(c.coffee.id) ?? null)),
      days: s.rhythms.map(dayBrief),
      storeChanges: s.storeChanges,
      seesNumbers: [...(numbers?.values() ?? [])].some((n) => [...n.keeps.values()].some((k) => k !== null)),
      readsLabels: app.labelReader.works,
    };
  });
  open(getShopCoffee, async (call) => {
    const [page, numbers] = await Promise.all([
      shelf.coffee(atWork(call).at, call.params.id),
      numbersFor(call, shelfNumbers),
    ]);
    return sheetOf(page, numbers?.get(call.params.id) ?? null);
  });

  open(addCoffee, async (call) => {
    const b = call.body;
    return listed(
      await app.addCoffee(atWork(call).member, {
        name: b.name,
        taste: b.taste ?? null,
        notes: b.notes,
        price: b.cents == null ? null : cents(b.cents),
        grams: b.grams,
        days: b.days,
        publish: b.publish,
        copyOf: b.copyOf ?? null,
        origin: b.origin ?? null,
        producer: b.producer ?? null,
        process: b.process ?? null,
        variety: b.variety ?? null,
        roastLevel: b.roastLevel ?? null,
        upload: b.upload ?? null,
      }),
    );
  });
  open(changeCoffee, async (call) => {
    const { days, onSaleFrom, onSaleUntil, ...rest } = call.body;
    const set = {
      ...withoutGaps(rest),
      ...(onSaleFrom === undefined ? {} : { onSaleFrom: dayOrNull(onSaleFrom) }),
      ...(onSaleUntil === undefined ? {} : { onSaleUntil: dayOrNull(onSaleUntil) }),
    };
    return listed(await app.changeCoffee(atWork(call).member, call.params.id, set, days ?? null));
  });
  open(setCoffeeState, async (call) => {
    const { at, member } = atWork(call);
    const { state } = call.body;
    // What is on the page is the owner's to say. Staff says that nothing is left, or that there is some again.
    if (!at.can.manager) {
      const coffee = await shelf.coffee(at, call.params.id);
      if ((state !== "on_sale" && state !== "sold_out") || !isOnPage(coffee.state)) {
        throw new Refused("not_yours", { needs: "manager" });
      }
    }
    return listed(await app.setCoffeeState(member, call.params.id, state));
  });
  open(deleteCoffee, async (call) => {
    await app.deleteCoffee(atWork(call).member, call.params.id);
    return done;
  });
  open(sortCoffees, async (call) => {
    await app.sortCoffees(atWork(call).member, call.body.ids);
    return done;
  });
  open(saveSize, async (call) => {
    const b = call.body;
    return listed(
      await app.saveSize(atWork(call).member, call.params.id, {
        id: b.size ?? null,
        label: b.label ?? null,
        grams: b.grams,
        price: cents(b.cents),
        grinds: b.grinds,
        available: b.available,
      }),
    );
  });
  open(deleteSize, async (call) =>
    listed(await app.deleteSize(atWork(call).member, call.params.id, call.params.size)),
  );
  open(whatItKeeps, async (call) => ({
    keeps: await numbersFor(call, (at) =>
      bagKeeps(at, call.params.id, { grams: call.query.grams, price: cents(call.query.cents) }),
    ),
  }));
  open(saveRecipe, async (call) => {
    const { sameRoastToo, waterF, ...r } = call.body;
    const coffees = await app.saveRecipe(
      atWork(call).member,
      call.params.id,
      { ...r, method: call.params.method, waterC: waterF === null ? null : toCelsius(waterF) },
      sameRoastToo,
    );
    return { coffees };
  });
  open(deleteRecipe, async (call) => {
    await app.deleteRecipe(atWork(call).member, call.params.id, call.params.method);
    return done;
  });
  open(sendShopPicture, async (call) => {
    const { at } = atWork(call);
    const { id, url } = await app.sendPicture(
      call.who,
      call.params.what,
      fileIn(call.request.body, "photo"),
      at.shopId,
    );
    return { id, url };
  });
  open(readLabel, async (call) => {
    const label = await app.readLabel(fileIn(call.request.body, "photo"));
    return { label: label && { ...label, notes: [...label.notes] } };
  });
  open(setCoffeePhotos, async (call) =>
    listed(
      await app.setCoffeePhotos(
        atWork(call).member,
        call.params.id,
        call.body.photos.map((p) => ({ id: p.id ?? null, upload: p.upload ?? null })),
      ),
    ),
  );
  open(setReadyBags, async (call) =>
    app.setReadyBags(atWork(call).member, {
      sizeId: call.body.size,
      bags: call.body.bags,
      ...(call.body.saw === undefined ? {} : { saw: call.body.saw }),
      roastedOn: plainDate(call.body.roastedOn),
    }),
  );

  // ---- Several at once ----------------------------------------------------------------------------------

  open(changeMany, async (call) => {
    const { at, member } = atWork(call);
    const { ids, change, look } = call.body;
    const many: Many = change.what === "price" ? { ...change, amount: cents(change.cents) } : change;
    // Asked before the change, so the numbers of "now" are those of now.
    const [all, before] = [await shelf.shelf(at), await app.changeMany(member, ids, many, true)];
    const lines = before.lines.filter((l) => l.price !== null);
    const prices =
      change.what === "price"
        ? await numbersFor(call, (numbers) =>
            priceLook(
              numbers,
              lines.flatMap((l) => (l.price ? [{ id: l.id, ...l.price }] : [])),
            ),
          )
        : null;
    if (!look) await app.changeMany(member, ids, many, false);
    return {
      lines: before.lines.map((l) => {
        const p = prices?.get(l.id);
        return {
          id: l.id,
          name: l.name,
          ...lineInWords(l, change, all),
          keepsNow: p?.before ?? null,
          keepsThen: p?.then ?? null,
          canLose: p?.canLose ?? null,
          missing: [...l.missing],
        };
      }),
      ordered: before.ordered,
    };
  });

  open(lookAtSet, async (call) => {
    const { items, cents: price } = call.body;
    const parts = items.map((i) => ({ coffeeId: i.coffee, grams: i.grams }));
    const [look, keeps] = await Promise.all([
      shelf.setLook(atWork(call).at, parts),
      price ? numbersFor(call, (at) => bagKeeps(at, parts, { price: cents(price) })) : null,
    ]);
    return { oneByOneCents: look.oneByOne, leavesCents: keeps?.again ?? null, days: look.days };
  });
  open(saveSet, async (call) => {
    const b = call.body;
    return listed(
      await app.saveSet(atWork(call).member, {
        id: b.id ?? null,
        name: b.name,
        items: b.items.map((i) => ({ coffeeId: i.coffee, grams: i.grams })),
        price: cents(b.cents),
        maxPerRoast: b.maxPerRoast ?? null,
        publish: b.publish,
      }),
    );
  });

  // ---- Mugs and other things ----------------------------------------------------------------------------

  open(listGoods, async (call) => {
    const { goods, wouldSell } = await shelf.goods(atWork(call).at);
    return {
      goods: goods.map((g) => ({
        id: g.id,
        name: g.name,
        cents: g.price,
        from: g.from,
        shown: g.shown,
        photo: g.photo && `${app.config.filesUrl}/${g.photo}`,
      })),
      wouldSell,
    };
  });
  open(saveGood, async (call) => {
    const b = call.body;
    const id = await app.saveGood(atWork(call).member, {
      id: b.id ?? null,
      name: b.name,
      price: cents(b.cents),
      from: b.from,
      shown: b.shown,
      upload: b.upload ?? null,
    });
    return { id };
  });
  open(deleteGood, async (call) => {
    await app.deleteGood(atWork(call).member, call.params.id);
    return done;
  });
  open(wouldLike, async (call) => {
    await app.wouldLike(atWork(call).member, call.body.feature, call.body.note ?? null);
    return done;
  });

  // ---- Bringing coffees in --------------------------------------------------------------------------------

  open(importFromStore, async (call) => app.importFromStore(atWork(call).member, call.body.url));
  open(importFromFile, async (call) =>
    app.importFromFile(atWork(call).member, {
      source: call.params.source,
      name: call.query.name ?? "",
      bytes: fileIn(call.request.body, "file"),
    }),
  );
  open(getImport, async (call) => {
    const look = await app.lookAtImport(atWork(call).member, call.params.id);
    return {
      id: look.job.id,
      source: look.job.source,
      from: look.job.from,
      at: iso(look.job.at),
      columns: look.columns?.map((c) => ({ ...c })) ?? null,
      lines: look.found.lines,
      coffeeLines: look.found.coffeeLines,
      coffees: look.coffees.map((c) => ({
        ref: c.ref,
        name: c.name,
        taste: c.taste,
        notes: [...c.notes],
        photo: c.photo,
        sizes: c.sizes.map((s) => ({ label: s.label, grams: s.grams, cents: s.cents })),
        missing: [...c.missing],
        known: c.known,
      })),
      skipped: [...look.found.skipped],
      unclear: [...look.found.unclear],
    };
  });
  open(setImportColumns, async (call) => {
    await app.setImportColumns(atWork(call).member, call.params.id, withoutGaps(call.body));
    return done;
  });
  open(finishImport, async (call) =>
    app.finishImport(
      atWork(call).member,
      call.params.id,
      call.body.coffees.map((c) => ({
        ref: c.ref,
        taste: c.taste ?? null,
        price: c.cents == null ? null : cents(c.cents),
        publish: c.publish,
      })),
    ),
  );

  open(getStore, async (call) => {
    const { link, changes } = await shelf.ownStore(atWork(call).at);
    return {
      link: link && {
        url: link.host,
        looksEveryNight: link.looksEveryNight,
        takePriceUpToCents: link.takePriceUpTo,
        lastLookedAt: isoOrNull(link.lastLookedAt),
        silent: link.silentNights > 0,
      },
      changes: changes.map((c) => ({
        id: c.id,
        kind: c.difference.kind,
        ...changeInWords(c.difference),
      })),
    };
  });
  open(setStore, async (call) => {
    const { looksEveryNight, takePriceUpToCents } = call.body;
    await app.setStore(atWork(call).member, {
      ...(looksEveryNight === undefined ? {} : { looksEveryNight }),
      ...(takePriceUpToCents === undefined
        ? {}
        : { takePriceUpTo: takePriceUpToCents === null ? null : cents(takePriceUpToCents) }),
    });
    return done;
  });
  open(answerStoreChange, async (call) =>
    app.answerStoreChange(atWork(call).member, call.body.ids, call.body.take),
  );
}

/** What a page may see of one coffee's own words. */
const fieldsOf = (c: CoffeeRecord) => ({
  name: c.name,
  taste: c.taste,
  roastLevel: c.roastLevel,
  notes: [...c.notes],
  decaf: c.decaf,
  organic: c.organic,
  flavored: c.flavored,
  ingredients: c.ingredients,
  allergens: c.allergens,
  origin: c.origin,
  producer: c.producer,
  process: c.process,
  variety: c.variety,
  grownAt: c.grownAt,
  harvest: c.harvest,
  description: c.description,
  bestFrom: c.bestFrom,
  bestUntil: c.bestUntil,
  maxBags: c.maxBags,
  onSaleFrom: c.onSaleFrom,
  onSaleUntil: c.onSaleUntil,
  color: c.color,
  colorByTaste: colorOf({ chosen: null, decaf: c.decaf, notes: c.notes, taste: c.taste }),
});

/** Answers hold plain lists, and what the code hands around is read-only. */
const listed = <S extends { readonly missing: readonly unknown[]; readonly warnings: readonly unknown[] }>(
  s: S,
) => ({
  ...s,
  missing: [...s.missing] as S["missing"][number][],
  warnings: [...s.warnings] as S["warnings"][number][],
});

/** Only what was named. */
const withoutGaps = <T extends object>(o: T): { [K in keyof T]?: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as never;
