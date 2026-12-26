import {
  type BankMemory,
  type BankRow,
  type BroughtOrder,
  type Connection,
  type ConnectionBook,
  type ConnectionSource,
  cents,
  type FileOrder,
  NotFound,
  type PlainDate,
  sortPayments,
  type Who,
} from "@hereabouts/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { mustWorkAt } from "./shops";
import { cutOutTyped } from "./typed-days";

const SYSTEMS: Readonly<Record<ConnectionSource, string>> = {
  shopify: "Shopify",
  square: "Square",
  bank: "Bank",
};

const connectionOf = (r: Selectable<DB["connection"]>): Connection => ({
  id: r.id,
  shopId: r.roastery_id,
  source: r.source,
  externalId: r.external_id,
  name: r.name,
  places: r.places as Connection["places"],
  takesPeople: r.takes_people,
  startsOn: r.starts_on,
  pulledUntil: r.pulled_until,
  readingFrom: r.reading_from,
  trouble: r.trouble && r.trouble_since ? { why: r.trouble, since: r.trouble_since } : null,
  by: r.connected_by,
});
const paymentOf = (r: Selectable<DB["bank_line"]>): BankRow => ({
  id: r.id,
  connectionId: r.connection_id,
  on: r.left_on,
  amount: cents(r.amount_cents),
  description: r.description,
  status: r.status,
});

function* inParts<T>(list: readonly T[], size: number): Generator<readonly T[]> {
  for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size);
}

/**
 * Connected shop systems, registers and banks. Like the other numbers of an owner, everything is read and written as the person who
 * asks. Only the keys are ours to hold: they say nothing about money.
 */
export function connectionStore(trx: Scoped, who: Who): ConnectionBook {
  const running = () => trx.selectFrom("connection").selectAll().where("ended_at", "is", null);
  return {
    ofShop: async (shopId) =>
      (await running().where("roastery_id", "=", shopId).orderBy("connected_at").execute()).map(connectionOf),
    get: async (id) => {
      const row = await running().where("id", "=", id).executeTakeFirst();
      return row ? connectionOf(row) : null;
    },
    known: async (id) => {
      const row = await trx.selectFrom("connection").selectAll().where("id", "=", id).executeTakeFirst();
      if (!row) throw new NotFound("connection");
      return connectionOf(row);
    },
    async open(c, at) {
      await mustWorkAt(trx, who, c.shopId, "manager");
      const set = {
        name: c.name,
        places: [...c.places],
        takes_people: c.takesPeople,
        connected_by: c.by,
        trouble: null,
        trouble_since: null,
      };
      if (c.source === "bank") {
        // The owner has signed in at the bank again, and the bank gives the same account another number.
        const same = await running()
          .where("roastery_id", "=", c.shopId)
          .where("source", "=", "bank")
          .where("name", "=", c.name)
          .where("external_id", "!=", c.externalId)
          .where("trouble", "is not", null)
          .executeTakeFirst();
        if (same) {
          await trx
            .updateTable("connection")
            .set({ ...set, external_id: c.externalId, pulled_at: null })
            .where("id", "=", same.id)
            .execute();
          return same.id;
        }
      }
      const row = await trx
        .insertInto("connection")
        .values({
          roastery_id: c.shopId,
          source: c.source,
          external_id: c.externalId,
          starts_on: c.startsOn,
          connected_at: at,
          ...set,
        })
        .onConflict((o) =>
          o
            .columns(["roastery_id", "source", "external_id"])
            .where("ended_at", "is", null)
            .doUpdateSet({ ...set, pulled_at: null }),
        )
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },
    async due(before) {
      const rows = await trx
        .selectFrom("connection as c")
        .innerJoin("roastery as r", "r.id", "c.roastery_id")
        .select(["c.id", "c.roastery_id", "c.source", "c.connected_by", "r.status"])
        .where("c.ended_at", "is", null)
        .where((e) => e.or([e("c.pulled_at", "is", null), e("c.pulled_at", "<=", before)]))
        .orderBy("c.pulled_at", (o) => o.asc().nullsFirst())
        .execute();
      return rows.map((r) => ({
        id: r.id,
        shopId: r.roastery_id,
        source: r.source,
        by: r.connected_by,
        shopLeft: r.status === "offboarded",
      }));
    },
    async begin(id, at, before) {
      const done = await trx
        .updateTable("connection")
        .set({ pulled_at: at })
        .where("id", "=", id)
        .where("ended_at", "is", null)
        .where((e) => e.or([e("pulled_at", "is", null), e("pulled_at", "<=", before)]))
        .executeTakeFirst();
      return done.numUpdatedRows === 1n;
    },
    async answered(id, until, more) {
      await trx
        .updateTable("connection")
        .set({
          trouble: null,
          trouble_since: null,
          ...(more ? { reading_from: until, pulled_at: null } : { reading_from: null, pulled_until: until }),
        })
        .where("id", "=", id)
        .execute();
    },
    async balance(c, amount) {
      await trx.updateTable("connection").set({ balance_cents: amount }).where("id", "=", c.id).execute();
      const all = await running().where("roastery_id", "=", c.shopId).where("source", "=", "bank").execute();
      // One that does not answer would make it too little.
      const said = all.map((a) => (a.trouble !== null && a.id !== c.id ? null : a.balance_cents));
      return said.some((a) => a === null) ? null : cents(said.reduce<number>((n, a) => n + (a ?? 0), 0));
    },
    async inTrouble(id, why, at) {
      const done = await trx
        .updateTable("connection")
        .set({ trouble: why, trouble_since: at })
        .where("id", "=", id)
        .where("ended_at", "is", null)
        .where((e) => e.or([e("trouble", "is", null), e("trouble", "!=", why)]))
        .executeTakeFirst();
      return done.numUpdatedRows === 1n;
    },
    async end(id, at) {
      await trx.updateTable("connection").set({ ended_at: at }).where("id", "=", id).execute();
      await trx
        .deleteFrom("business_file")
        .where("connection_id", "=", id)
        .where("done_at", "is", null)
        .execute();
      // The nightly job, for a shop that has left, has no right to look at a bank.
      if (who.kind !== "numbers")
        await trx
          .deleteFrom("bank_line")
          .where("connection_id", "=", id)
          .where("status", "=", "waits")
          .execute();
    },

    ofStore: async (source, externalId) =>
      (
        await trx
          .selectFrom("connection")
          .select(["id", "roastery_id", "ended_at"])
          .where("source", "=", source)
          .where("external_id", "=", externalId)
          .orderBy("connected_at")
          .execute()
      ).map((r) => ({ id: r.id, shopId: r.roastery_id, isOpen: r.ended_at === null })),
    async person(shopId, email, timeZone) {
      const { rows } = await sql<{
        name: string | null;
        email: string;
        first_on: PlainDate | null;
        last_on: PlainDate | null;
        orders: number;
        cents: number;
        bought: string[] | null;
      }>`
        select c.name, c.email::text, min((o.sold_at at time zone ${timeZone})::date) as first_on,
               max((o.sold_at at time zone ${timeZone})::date) as last_on, count(o.id)::int as orders,
               coalesce(sum(o.amount_cents), 0)::int as cents,
               (select array_agg(distinct l.name order by l.name) from imported_order_line l
                  join imported_order x on x.id = l.imported_order_id where x.own_customer_id = c.id) as bought
        from own_customer c left join imported_order o on o.own_customer_id = c.id
        where c.roastery_id = ${shopId} and c.email = ${email}
        group by c.id`.execute(trx);
      const [r] = rows;
      return r
        ? {
            name: r.name,
            email: r.email,
            firstOn: r.first_on,
            lastOn: r.last_on,
            orders: r.orders,
            cents: cents(r.cents),
            bought: r.bought ?? [],
          }
        : null;
    },
    async forgetPerson(shopId, email) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .deleteFrom("own_customer")
        .where("roastery_id", "=", shopId)
        .where("email", "=", email)
        .execute();
      // Their orders can still wait for a word about a coffee, name and all.
      const waiting = await trx
        .selectFrom("business_file")
        .select(["id", "sheet"])
        .where("roastery_id", "=", shopId)
        .where("connection_id", "is not", null)
        .where("done_at", "is", null)
        .execute();
      for (const w of waiting) {
        const { orders = [] } = (w.sheet ?? {}) as unknown as { orders?: FileOrder[] };
        const without = orders.map((o) =>
          o.email === email.toLowerCase() ? { ...o, email: null, person: null, mayWrite: false } : o,
        );
        await trx
          .updateTable("business_file")
          .set({ sheet: JSON.stringify({ orders: without }) })
          .where("id", "=", w.id)
          .execute();
      }
    },
    async forgetPeopleOf(c) {
      await mustWorkAt(trx, who, c.shopId, "manager");
      const from = (is: "=" | "is distinct from") => sql<boolean>`exists (
        select 1 from imported_order o left join business_file f on f.id = o.business_file_id
        where o.own_customer_id = own_customer.id and f.connection_id ${sql.raw(is)} ${c.id})`;
      await trx
        .deleteFrom("own_customer")
        .where("roastery_id", "=", c.shopId)
        .where(from("="))
        .where((e) => e.not(from("is distinct from")))
        .execute();
    },

    keepKeys: (id, sealed, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("connection_key")
          .values({ connection_id: id, sealed, saved_at: at })
          .onConflict((c) => c.column("connection_id").doUpdateSet({ sealed, saved_at: at }))
          .execute();
      }),
    keys: (id) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("connection_key")
          .select("sealed")
          .where("connection_id", "=", id)
          .executeTakeFirst();
        return row?.sealed ?? null;
      }),
    dropKeys: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("connection_key").where("connection_id", "=", id).execute();
      }),

    async speaker(c, place, from, at) {
      await trx
        .insertInto("business_file")
        .values({
          roastery_id: c.shopId,
          kind: "sales",
          place,
          source: c.source === "square" ? "square" : "shopify",
          name: `${SYSTEMS[c.source]}, by itself`,
          covers_from: from,
          sent_by: c.by,
          sent_at: at,
          done_at: at,
          connection_id: c.id,
        })
        .onConflict((o) => o.columns(["connection_id", "place"]).where("done_at", "is not", null).doNothing())
        .execute();
      const row = await trx
        .selectFrom("business_file")
        .select(["id", "covers_from", "covers_until", "brought"])
        .where("connection_id", "=", c.id)
        .where("place", "=", place)
        .where("done_at", "is not", null)
        .executeTakeFirstOrThrow();
      return {
        fileId: row.id,
        from: row.covers_from ?? from,
        until: row.covers_until,
        brought: row.brought,
      };
    },
    async speaks(c, place, s, o) {
      await trx
        .updateTable("business_file")
        .set({ covers_until: o.until, brought: s.brought + o.brought })
        .where("id", "=", s.fileId)
        .execute();
      if (o.until === null) return;
      for (const what of o.about) await cutOutTyped(trx, c.shopId, place, what, s.from, o.until);
    },
    isKnown: async (shopId, source, place) =>
      (await trx
        .selectFrom("business_file")
        .select("id")
        .where("roastery_id", "=", shopId)
        .where("kind", "=", "sales")
        .where("source", "=", source)
        .where("place", "=", place)
        .where("done_at", "is not", null)
        .executeTakeFirst()) !== undefined,
    async waiting(shopId) {
      const rows = await trx
        .selectFrom("business_file")
        .select(["id", "connection_id", "place", "sheet"])
        .where("roastery_id", "=", shopId)
        .where("connection_id", "is not", null)
        .where("done_at", "is", null)
        .execute();
      return rows.flatMap((r) =>
        r.connection_id && (r.place === "counter" || r.place === "website")
          ? [
              {
                fileId: r.id,
                connectionId: r.connection_id,
                place: r.place,
                orders: (r.sheet as unknown as { orders?: FileOrder[] } | null)?.orders ?? [],
              },
            ]
          : [],
      );
    },
    waitingFiles: async (shopId) =>
      (
        await trx
          .selectFrom("business_file")
          .select(["id", "place"])
          .where("roastery_id", "=", shopId)
          .where("connection_id", "is not", null)
          .where("done_at", "is", null)
          .execute()
      ).flatMap((r) =>
        r.place === "counter" || r.place === "website" ? [{ fileId: r.id, place: r.place }] : [],
      ),
    async keepWaiting(c, place, orders, at) {
      if (orders.length === 0) {
        await trx
          .deleteFrom("business_file")
          .where("connection_id", "=", c.id)
          .where("place", "=", place)
          .where("done_at", "is", null)
          .execute();
        return;
      }
      const sheet = JSON.stringify({ orders });
      await trx
        .insertInto("business_file")
        .values({
          roastery_id: c.shopId,
          kind: "sales",
          place,
          source: c.source === "square" ? "square" : "shopify",
          name: c.name,
          sheet,
          sent_by: c.by,
          sent_at: at,
          connection_id: c.id,
        })
        .onConflict((o) =>
          o
            .columns(["connection_id", "place"])
            .where("done_at", "is", null)
            .doUpdateSet({ sheet, sent_at: at }),
        )
        .execute();
    },

    async take(shopId, place, fileId, orders, gone, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const people = await customersOf(trx, shopId, orders, at);
      const all = () =>
        trx
          .selectFrom("imported_order")
          .select(["id", "external_id", "amount_cents", "business_file_id"])
          .where("roastery_id", "=", shopId)
          .where("place", "=", place);
      const here = new Map<string, { id: string; amount: number; isOurs: boolean }>();
      for (const some of inParts([...orders.map((o) => o.id), ...gone], 2000)) {
        for (const r of await all()
          .where("external_id", "in", [...some])
          .execute())
          here.set(r.external_id, {
            id: r.id,
            amount: r.amount_cents,
            isOurs: r.business_file_id === fileId,
          });
      }
      // What a file has brought stays as the owner has seen it.
      const over = [
        ...gone,
        ...orders.filter((o) => here.get(o.id)?.amount !== o.cents).map((o) => o.id),
      ].flatMap((id) => {
        const before = here.get(id);
        return before?.isOurs ? [before.id] : [];
      });
      for (const some of inParts(over, 2000))
        await trx
          .deleteFrom("imported_order")
          .where("id", "in", [...some])
          .execute();
      const changed = new Set(over);
      const fresh = orders.filter((o) => {
        const before = here.get(o.id);
        return !before || changed.has(before.id);
      });
      for (const some of inParts(fresh, 1000)) {
        const rows = await trx
          .insertInto("imported_order")
          .values(
            some.map((o) => ({
              roastery_id: shopId,
              place,
              external_id: o.id,
              sold_at: o.at,
              amount_cents: o.cents,
              own_customer_id: o.person ? (people.get(o.person.email) ?? null) : null,
              mailed: o.mailed,
              free_postage: o.freePostage,
              business_file_id: fileId,
              created_at: at,
            })),
          )
          .onConflict((c) => c.columns(["roastery_id", "place", "external_id"]).doNothing())
          .returning(["id", "external_id"])
          .execute();
        const ids = new Map(rows.map((r) => [r.external_id, r.id]));
        const lines = some.flatMap((o) => {
          const id = ids.get(o.id);
          return id
            ? o.lines.map((l) => ({
                imported_order_id: id,
                roastery_id: shopId,
                product_id: l.coffeeId,
                name: l.name.slice(0, 300),
                what: l.what,
                grams: l.grams,
                quantity: l.quantity,
                amount_cents: l.cents,
              }))
            : [];
        });
        for (const part of inParts(lines, 2000))
          await trx
            .insertInto("imported_order_line")
            .values([...part])
            .execute();
      }
      return fresh.filter((o) => !here.has(o.id)).length;
    },

    async addPayments(c, all, at) {
      const rows: BankRow[] = [];
      const told = all.map((p) => ({ ...p, description: p.description.slice(0, 500) }));
      const [first] = told.map((p) => p.on).sort();
      if (!first) return [];
      const here = await trx
        .selectFrom("bank_line")
        .selectAll()
        .where("connection_id", "=", c.id)
        .where("left_on", ">=", first)
        .execute();
      const { fresh, renamed } = sortPayments(
        here.map((r) => ({ ...paymentOf(r), id: r.external_id, is: r.id })),
        told,
      );
      for (const r of renamed)
        await trx.updateTable("bank_line").set({ external_id: r.id }).where("id", "=", r.is).execute();
      for (const some of inParts(fresh, 1000)) {
        const added = await trx
          .insertInto("bank_line")
          .values(
            some.map((p) => ({
              roastery_id: c.shopId,
              connection_id: c.id,
              external_id: p.id,
              left_on: p.on,
              amount_cents: p.amount,
              description: p.description,
              created_at: at,
            })),
          )
          .onConflict((o) => o.columns(["connection_id", "external_id"]).doNothing())
          .returningAll()
          .execute();
        rows.push(...added.map(paymentOf));
      }
      return rows.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
    },
    payments: async (shopId, status) =>
      (
        await trx
          .selectFrom("bank_line")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("status", "=", status)
          .orderBy("left_on", "desc")
          .orderBy("id")
          .limit(500)
          .execute()
      ).map(paymentOf),
    async settle(id, status, expenseId) {
      const done = await trx
        .updateTable("bank_line")
        .set({ status, expense_id: expenseId })
        .where("id", "=", id)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new NotFound("payment");
    },
    payees: async (shopId) => {
      const row = await trx
        .selectFrom("import_memory")
        .select("names")
        .where("roastery_id", "=", shopId)
        .where("kind", "=", "bank")
        .executeTakeFirst();
      return (row?.names ?? {}) as BankMemory;
    },
    async rememberPayee(shopId, key, as, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const names = JSON.stringify({ [key]: as });
      await trx
        .insertInto("import_memory")
        .values({ roastery_id: shopId, kind: "bank", source: "bank", names, updated_at: at })
        .onConflict((c) =>
          c.columns(["roastery_id", "kind", "source"]).doUpdateSet({
            names: sql`import_memory.names || excluded.names`,
            updated_at: at,
          }),
        )
        .execute();
    },
    taken: async (shopId) =>
      new Set(
        (
          await trx
            .selectFrom("bank_line")
            .select("expense_id")
            .where("roastery_id", "=", shopId)
            .where("expense_id", "is not", null)
            .execute()
        ).flatMap((r) => (r.expense_id ? [r.expense_id] : [])),
      ),
  };
}

/** The customers of a shop's own store, by their address, for "who comes back". */
export async function customersOf(
  trx: Scoped,
  shopId: string,
  orders: readonly Pick<BroughtOrder, "person">[],
  at: Date,
): Promise<ReadonlyMap<string, string>> {
  const people = new Map<string, string>();
  const persons = new Map(orders.flatMap((o) => (o.person ? [[o.person.email, o.person] as const] : [])));
  for (const some of inParts([...persons.values()], 1000)) {
    const rows = await trx
      .insertInto("own_customer")
      .values(
        some.map((p) => ({
          roastery_id: shopId,
          email: p.email,
          name: p.name,
          may_write: p.mayWrite,
          created_at: at,
        })),
      )
      .onConflict((c) =>
        c.columns(["roastery_id", "email"]).doUpdateSet((e) => ({
          name: sql`coalesce(${e.ref("excluded.name")}, own_customer.name)`,
          // What the newest answer says about them counts, also when they said no.
          may_write: e.ref("excluded.may_write"),
        })),
      )
      .returning(["id", "email"])
      .execute();
    for (const r of rows) people.set(r.email.toLowerCase(), r.id);
  }
  return people;
}
