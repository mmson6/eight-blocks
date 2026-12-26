import { salesOf } from "../../business/connected";
import type { OwnPlace } from "../../business/facts";
import { guessRoastColumns, NEEDED_OF_A_ROAST, ROAST_COLUMNS, readRoasts } from "../../business/roast-file";
import {
  guessSalesColumns,
  guessSource,
  type KnownCoffee,
  meansOf,
  missingSalesColumns,
  type NameMeans,
  nameKey,
  namesOf,
  readSales,
  SALES_COLUMNS,
  type UnknownName,
} from "../../business/sales-file";
import { HelperSilent } from "../../ports/helper-silent";
import type { Secrets } from "../../ports/secrets";
import type { Sheets } from "../../ports/sheets";
import { cents } from "../../shared/money";
import { addDays, mondayOf, type PlainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import type { Sheet } from "../../shared/sheet";
import { VISITOR } from "../../shared/who";
import type { Member } from "../orders/shop";
import { asPerson } from "../shop/coffees";
import { LARGEST_SHEET } from "../shop/imports";
import { aheadPage } from "./ahead";
import { bringPulled, broughtOrder } from "./brought";
import type { ConnectedPlace, StoreKind } from "./connection-book";
import type { BroughtOrder, BusinessFile } from "./desk";
import { batchAt, learnLosses } from "./green-coffee";
import { type NumbersDeps, type OpenNumbers, openNumbers } from "./open";
import { changing, looking } from "./typing";

// Files that come in (Web 18.7, 16.9), and what goes out: one message to a regular (15.8), "look at this" to somebody
// who may read it anyway, and the dates for a calendar.

/** The note to a regular, put into an email by the server. It leaves at once, or not at all. */
export interface RegularNote {
  readonly to: { readonly email: string; readonly name: string | null };
  readonly shopId: string;
  readonly shop: { readonly name: string; readonly slug: string; readonly address: string | null };
  readonly from: string;
  readonly body: string;
  /** What they usually buy, for the button. */
  readonly usual: {
    readonly coffeeId: string;
    readonly grams: number | null;
    readonly quantity: number;
    readonly name: string;
  } | null;
}
export interface SendingDeps extends NumbersDeps {
  readonly sheets: Sheets;
  readonly secrets: Secrets;
  readonly sendRegularNote: (note: RegularNote, key: string) => Promise<void>;
}

const MOST_LINES = 60_000;
type Columns = Readonly<Record<string, number>>;

/** Which column stands for what: as the shop said last time, else as the titles say. */
function columnsOf(file: BusinessFile, sheet: Sheet, said: Readonly<Record<string, string>>): Columns {
  const guess = (
    file.kind === "sales" ? guessSalesColumns(sheet.columns) : guessRoastColumns(sheet.columns)
  ) as Record<string, number | undefined>;
  const columns: Record<string, number> = {};
  for (const [means, at] of Object.entries(guess)) if (at !== undefined) columns[means] = at;
  for (const [means, title] of Object.entries(said)) {
    const at = title === "" ? -1 : sheet.columns.indexOf(title);
    if (title !== "" && at < 0) continue;
    for (const [other, taken] of Object.entries(columns)) if (taken === at) delete columns[other];
    if (at < 0) delete columns[means];
    else columns[means] = at;
  }
  return columns;
}
const knownCoffees = (at: OpenNumbers): KnownCoffee[] =>
  at.book.facts.coffees.map((c) => ({
    id: c.id,
    name: c.name,
    sizes: c.sizes.map((s) => ({ grams: s.grams, price: s.price })),
  }));

export function makeNumbersSending(deps: SendingDeps) {
  const change = changing(deps);
  const look = looking(deps);

  /** Reads a file again with everything that is known by now. Nothing of it is saved half. */
  const readFile = async (at: OpenNumbers, id: string) => {
    const file = await at.tx.numbers.openFile(at.shop.id, id);
    if (!file.sheet) return { file, sheet: null } as const;
    const { sheet } = file;
    const memory = await at.tx.numbers.fileMemory(at.shop.id, file.kind, file.source);
    const coffees = knownCoffees(at);
    if (file.pulled) {
      const sales = salesOf(file.pulled.orders);
      const names = namesOf(sales, coffees, memory.names);
      return { file, sheet, memory, columns: {} as Columns, coffees, sales, names } as const;
    }
    const columns = columnsOf(file, sheet, memory.columns);
    if (file.kind === "sales") {
      const sales = readSales(sheet, columns, { timeZone: at.shop.timeZone, sentOn: file.on });
      return {
        file,
        sheet,
        memory,
        columns,
        coffees,
        sales,
        names: namesOf(sales, coffees, memory.names),
      } as const;
    }
    const { batches, skipped } = readRoasts(sheet, columns, at.shop.timeZone);
    const known = new Map<string, NameMeans>();
    const open = new Map<string, UnknownName>();
    for (const b of batches) {
      const key = nameKey(b.coffee);
      if (known.has(key)) continue;
      const means = memory.names[key] ?? meansOf({ name: b.coffee, grams: null, category: "" }, coffees);
      if (means && (means.as !== "coffee" || means.coffeeId !== null)) known.set(key, means);
      else
        open.set(key, {
          key,
          name: b.coffee,
          times: (open.get(key)?.times ?? 0) + 1,
          cents: cents(0),
          grams: null,
        });
    }
    return {
      file,
      sheet,
      memory,
      columns,
      coffees,
      batches,
      skipped,
      names: { known, open: [...open.values()] },
    } as const;
  };

  return {
    /** A file from a store, a register or a roasting program. It waits until somebody has looked at it. */
    sendFile: async (
      m: Member,
      f: {
        readonly kind: BusinessFile["kind"];
        readonly place: OwnPlace | null;
        readonly name: string;
        readonly bytes: Uint8Array;
      },
    ): Promise<{ readonly id: string }> => {
      if (f.bytes.length === 0 || f.bytes.length > LARGEST_SHEET)
        throw new Refused("invalid_request", { field: "file", why: "too_large" });
      if ((f.kind === "sales") !== (f.place !== null))
        throw new Refused("invalid_request", { field: "place" });
      const sheet = await deps.sheets.read(f.bytes);
      if (typeof sheet === "string") throw new Refused("invalid_request", { field: "file", why: sheet });
      if (sheet.rows.length > MOST_LINES)
        throw new Refused("invalid_request", { field: "file", why: "too_large" });
      return change(m, async ({ tx, now }) => {
        await tx.numbers.start(m.shopId, now);
        const source = f.kind === "sales" ? guessSource(sheet.columns) : "csv";
        const id = await tx.numbers.keepFile(
          m.shopId,
          { kind: f.kind, place: f.place, source, name: f.name.trim().slice(0, 200) || "file", sheet },
          m.userId,
          now,
        );
        return { id };
      });
    },

    /** What is in it, before anything counts (Web 18.7). */
    lookAtFile: (m: Member, id: string) =>
      look(m, async (at) => {
        const read = await readFile(at, id);
        const { file } = read;
        const base = {
          id: file.id,
          kind: file.kind,
          place: file.place,
          source: file.source,
          name: file.name,
          on: file.on,
          done: read.sheet === null,
          brought: file.brought,
          /** It came from a connected store, by itself. `isFirst`: then the owner looks once at how we read it. */
          connected: file.pulled
            ? {
                isFirst: !(await at.tx.connections.isKnown(
                  m.shopId,
                  file.source as StoreKind,
                  file.place as ConnectedPlace,
                )),
              }
            : null,
        };
        if (read.sheet === null) return { ...base, look: null };
        const { sheet, columns, names, coffees } = read;
        const meanings = Object.keys(file.kind === "sales" ? SALES_COLUMNS : ROAST_COLUMNS);
        const example = (i: number) =>
          sheet.rows
            .find((r) => (r[i] ?? "").trim() !== "")
            ?.[i]?.trim()
            .slice(0, 60) ?? "";
        const used = Object.entries(columns)
          .sort((a, b) => a[1] - b[1])
          .map(([means, i]) => ({ title: sheet.columns[i] ?? "", means, example: example(i) }));
        const ids = "sales" in read ? read.sales.orders.map((o) => o.id) : read.batches.map((b) => b.id);
        const here = await at.tx.numbers.hereAlready(
          m.shopId,
          file.kind === "sales" ? { place: file.place as OwnPlace } : "batches",
          ids,
        );
        const fresh = "sales" in read ? read.sales.orders.filter((o) => !here.has(o.id)) : [];
        const from = "sales" in read ? read.sales.from : (read.batches[0]?.on ?? null);
        const until = "sales" in read ? read.sales.until : (read.batches.at(-1)?.on ?? null);
        const written = new Map(
          ("sales" in read
            ? read.sales.orders.flatMap((o) => o.lines.map((l) => l.name))
            : read.batches.map((b) => b.coffee)
          ).map((name) => [nameKey(name), name] as const),
        );
        const isTyped =
          file.kind === "sales" && from !== null && until !== null
            ? at.desk.typed.some(
                (t) => t.place === file.place && t.from <= until && t.until >= from && t.amount > 0,
              )
            : false;
        return {
          ...base,
          look: {
            columns: used,
            titles: [...sheet.columns],
            meanings,
            missing: [
              ...(file.pulled
                ? []
                : file.kind === "sales"
                  ? missingSalesColumns(columns)
                  : NEEDED_OF_A_ROAST.filter((n) => columns[n] === undefined)),
            ] as string[],
            found: ids.length,
            fresh: ids.filter((x) => !here.has(x)).length,
            skipped: "sales" in read ? read.sales.skipped : read.skipped,
            unread: "sales" in read ? [...read.sales.unread] : [],
            from,
            until,
            cents: cents(fresh.reduce((n, o) => n + o.lines.reduce((a, l) => a + l.cents, 0), 0)),
            open: names.open.map((n) => ({ ...n })),
            /** What we took each name for. An owner sees a wrong one at once. */
            names: [...names.known].map(([key, means]) => ({ key, name: written.get(key) ?? key, means })),
            coffees: coffees.map((c) => ({
              id: c.id,
              name: c.name,
              sizes: (at.book.coffee(c.id)?.sizes ?? []).map((s) => ({ grams: s.grams, label: s.label })),
            })),
            // For a connected store that was said when it was connected.
            hasPeople: !file.pulled && "sales" in read && read.sales.orders.some((o) => o.email !== null),
            hasTimes: "sales" in read && read.sales.orders.some((o) => o.minutes !== null),
            replacesTyped: isTyped,
          },
        };
      }),

    /** "Created at" is the date. An empty title: this file has no such column. */
    setFileColumns: (m: Member, id: string, columns: Readonly<Record<string, string>>): Promise<void> =>
      change(m, async (at) => {
        const file = await at.tx.numbers.openFile(m.shopId, id);
        if (!file.sheet) throw new ChangedMeanwhile("file");
        const allowed = Object.keys(file.kind === "sales" ? SALES_COLUMNS : ROAST_COLUMNS);
        const memory = await at.tx.numbers.fileMemory(m.shopId, file.kind, file.source);
        const next: Record<string, string> = { ...memory.columns };
        for (const [means, title] of Object.entries(columns)) {
          if (!allowed.includes(means) || (title !== "" && !file.sheet.columns.includes(title)))
            throw new Refused("invalid_request", { field: means });
          // One column means one thing.
          for (const [other, taken] of Object.entries(next))
            if (title !== "" && taken === title) delete next[other];
          next[means] = title;
        }
        await at.tx.numbers.rememberFile(
          m.shopId,
          file.kind,
          file.source,
          { ...memory, columns: next },
          at.now,
        );
      }),

    /** Everything in it that is not here yet. Its lines leave us with the same step. */
    bringFile: (
      m: Member,
      id: string,
      o: { readonly names: Readonly<Record<string, NameMeans>>; readonly people: boolean },
    ): Promise<{ readonly brought: number; readonly week: PlainDate | null }> =>
      change(m, async (at) => {
        const { tx, now, shop, today } = at;
        const read = await readFile(at, id);
        if (read.sheet === null) throw new ChangedMeanwhile("file");
        const { file, names, memory } = read;
        const alive = new Set(read.coffees.map((c) => c.id));
        const means = new Map(names.known);
        for (const [key, said] of Object.entries(o.names)) {
          if (said.as === "coffee" && said.coffeeId !== null && !alive.has(said.coffeeId))
            throw new NotFound("coffee");
          means.set(key, said);
        }
        const open = names.open.filter((n) => !means.has(n.key));
        if (open.length > 0)
          throw new Refused("invalid_request", { field: "names", open: open.map((n) => n.key) });
        await tx.numbers.rememberFile(
          m.shopId,
          file.kind,
          file.source,
          { columns: memory.columns, names: { ...memory.names, ...o.names } },
          now,
        );

        if ("batches" in read) {
          let brought = 0;
          for (const b of read.batches) {
            const what = means.get(nameKey(b.coffee));
            if (what?.as !== "coffee" || !what.coffeeId || b.on > today) continue;
            const added = await tx.numbers.addBatch(
              m.shopId,
              {
                coffeeId: what.coffeeId,
                roastId: null,
                number: 1,
                at: batchAt(b.on, b.minutes, shop.timeZone),
                greenLb: b.greenLb,
                roastedLb: b.roastedLb,
                note: b.note,
                externalId: b.id,
              },
              m.userId,
              now,
            );
            if (added) brought++;
          }
          await tx.numbers.finishFile(m.shopId, id, { brought, from: null, until: null, about: [] }, now);
          // The new batches count at once.
          await learnLosses(await openNumbers(tx, m.shopId, now));
          return { brought, week: null };
        }

        const { sales } = read;
        const { timeZone } = shop;
        const c = file.pulled ? await tx.connections.known(file.pulled.connectionId) : null;
        const people = c ? c.takesPeople : o.people;
        const orders: BroughtOrder[] = sales.orders.flatMap(
          (order) => broughtOrder(order, means, { timeZone, today, people }) ?? [],
        );
        if (c) {
          // Now that every name means something, the store goes on by itself.
          await tx.numbers.dropFile(m.shopId, id);
          const done = await bringPulled(at, c, file.place as ConnectedPlace, orders, {
            more: c.pulledUntil === null || c.readingFrom !== null,
          });
          return { brought: done, week: at.book.lastWeek };
        }
        const brought = await tx.numbers.bringOrders(m.shopId, id, file.place as OwnPlace, orders, now);
        const inFile = new Set(orders.flatMap((x) => x.lines.map((l) => l.what)));
        await tx.numbers.finishFile(
          m.shopId,
          id,
          {
            brought,
            from: sales.from,
            until: sales.until,
            about: ["coffee", ...(["drinks_and_food", "goods"] as const).filter((x) => inFile.has(x))],
          },
          now,
        );
        // Nobody has to tell us twice that the shop also pours.
        if (inFile.has("drinks_and_food") && !at.desk.setting.sellsDrinks) {
          await tx.numbers.setting(m.shopId, { sellsDrinks: true }, now);
        }
        // The page opens the newest week that the file knows, and only weeks that are over.
        const newest = sales.until === null ? at.book.lastWeek : mondayOf(sales.until);
        return { brought, week: newest < at.book.lastWeek ? newest : at.book.lastWeek };
      }),
    dropFile: (m: Member, id: string): Promise<void> =>
      change(m, async ({ tx }) => {
        const { pulled } = await tx.numbers.openFile(m.shopId, id);
        // They come from a connected store and would never come again.
        if (pulled) throw new Refused("not_yours", { why: "connected" });
        await tx.numbers.dropFile(m.shopId, id);
      }),

    // ---- one message to a regular who went quiet

    lookAtRegular: (m: Member, person: string) =>
      look(m, async (at) => {
        const q = (await at.people()).quiet.find((x) => x.person === person);
        if (!q?.name) throw new NotFound("regular");
        const me = (await at.tx.numbers.readers(m.shopId)).find((r) => r.userId === m.userId);
        const roasts = q.usual.coffeeId
          ? await at.tx.numbers.roastsAhead(m.shopId, addDays(at.today, 1))
          : [];
        const next = roasts.find((r) => r.coffees.some((c) => c.coffeeId === q.usual.coffeeId))?.on ?? null;
        return {
          person: q.person,
          name: q.name,
          mayWrite: q.mayWrite,
          everyWeeks: Math.max(1, Math.round(q.everyDays / 7)),
          lastOn: q.lastOn,
          coffee: q.usual.coffeeId ? at.coffeeWord(q.usual.coffeeId) : null,
          quantity: q.usual.quantity,
          nextRoast: next,
          me: me?.name.split(" ")[0] ?? "",
          /** A button that puts the usual order in the bag needs a coffee that we sell. */
          canOrder: at.shop.page.some((p) => p.id === q.usual.coffeeId),
        };
      }),
    writeToRegular: async (
      m: Member,
      person: string,
      o: { readonly body: string; readonly withUsual: boolean },
    ): Promise<void> => {
      const body = o.body.trim();
      if (body === "") throw new Refused("invalid_request", { field: "body" });
      await change(m, async (at) => {
        const { tx, shop, now } = at;
        const q = (await at.people()).quiet.find((x) => x.person === person);
        const to = q ? await tx.numbers.regular(m.shopId, person) : null;
        if (!q || !to) throw new Refused("not_yours", { why: "never_asked" });
        const me = (await tx.numbers.readers(m.shopId)).find((r) => r.userId === m.userId);
        const emailHash = deps.secrets.fingerprint(to.email.toLowerCase());
        // The row allows it: a yes from this person, no "stop", nothing in the last 90 days. If the mail service is
        // silent the row goes back, too, and the page says so.
        const id = await tx.numbers.writeToRegular(
          m.shopId,
          { ...to, emailHash },
          { body, withUsual: o.withUsual },
          m.userId,
          now,
        );
        const { coffeeId, grams, quantity } = q.usual;
        try {
          await deps.sendRegularNote(
            {
              to: { email: to.email, name: to.name },
              shopId: m.shopId,
              shop: { name: shop.name, slug: shop.slug, address: shop.address },
              from: me?.name.split(" ")[0] ?? shop.name,
              body,
              usual:
                o.withUsual && coffeeId && shop.page.some((p) => p.id === coffeeId)
                  ? { coffeeId, grams, quantity, name: at.coffeeWord(coffeeId) }
                  : null,
            },
            `regular ${id}`,
          );
        } catch (error) {
          throw new HelperSilent("mail", { cause: error });
        }
      });
    },

    /** The shop's own list, to take away. */
    ownCustomers: (m: Member) => look(m, ({ tx, shop }) => tx.numbers.ownCustomers(m.shopId, shop.timeZone)),

    // ---- to somebody who may read it anyway

    /** "Send to Joel", "Send to your accountant": a link, and no amount. */
    share: (
      m: Member,
      o: { readonly what: "week" | "month" | "year"; readonly key: string; readonly to: string },
    ): Promise<void> =>
      change(m, async (at) => {
        const reader = (await at.tx.numbers.readers(m.shopId)).find((r) => r.userId === o.to);
        if (!reader || reader.userId === m.userId) throw new NotFound("person");
        await at.tx.outbox.add({
          kind: "email",
          email: "look_at_this",
          about: { shopId: m.shopId, to: o.to, by: m.userId, what: o.what, key: o.key },
        });
      }),
    /** Who can be sent something: everybody else who reads the numbers. */
    shareWith: (m: Member) =>
      look(m, async (at) =>
        (await at.tx.numbers.readers(m.shopId))
          .filter((r) => r.userId !== m.userId && r.role !== "staff")
          .map((r) => ({ id: r.userId, name: r.name, role: r.role })),
      ),

    /** An address for a calendar program: dates and names, never an amount (Web 16.1). */
    calendar: async (m: Member): Promise<{ readonly token: string }> => {
      const token = deps.secrets.token();
      await deps.unit.run(asPerson(m), (tx) =>
        tx.numbers.calendar(m.shopId, m.userId, deps.secrets.fingerprint(token), deps.clock.now()),
      );
      return { token };
    },
    /** What a calendar program reads. It looks with the rights of the person who asked for the address. */
    calendarDays: async (token: string) => {
      const found = await deps.unit.look(VISITOR, (tx) =>
        tx.numbers.calendarOf(deps.secrets.fingerprint(token)),
      );
      if (!found) throw new NotFound("calendar");
      return deps.unit.look({ kind: "user", userId: found.userId }, async (tx) => {
        const at = await openNumbers(tx, found.shopId, deps.clock.now());
        const page = await aheadPage(at);
        const seen = new Set<string>();
        const days = [...page.agenda, ...page.fixed].flatMap((d) => {
          const key = `${d.on} ${d.what} ${d.name}`;
          // The lowest day of the bank says too much about money, also without an amount.
          if (seen.has(key) || d.what === "lowest") return [];
          seen.add(key);
          return [{ on: d.on, what: d.what, name: d.name }];
        });
        return { shop: at.shop.name, slug: at.shop.slug, days, at: deps.clock.now() };
      });
    },
  };
}
export type NumbersSending = ReturnType<typeof makeNumbersSending>;
