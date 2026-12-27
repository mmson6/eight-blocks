import {
  type ColumnMeans,
  cents,
  type ImportSource,
  type Imports,
  NotFound,
  type OwnStores,
  type StoreDifference,
  type StoreRecord,
  type Who,
} from "@eightblocks/core";
import type { Selectable } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { mustWorkAt } from "./shops";

/** Coffees that come in from a store or a file, and what we remember for the next time. */
export function importStore(trx: Scoped, who: Who, now: () => Date): Imports {
  return {
    async start(shopId, { source, from, fileKey }, by) {
      await mustWorkAt(trx, who, shopId, "manager");
      return asSystem(trx, async () => {
        const row = await trx
          .insertInto("import_job")
          .values({
            roastery_id: shopId,
            kind: "catalog",
            source,
            source_url: from,
            file_key: fileKey,
            created_by: by,
            status: "running",
            created_at: now(),
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      });
    },

    async get(shopId, id) {
      const r = await trx
        .selectFrom("import_job")
        .selectAll()
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .where("kind", "=", "catalog")
        .executeTakeFirst();
      if (!r?.file_key) throw new NotFound("import");
      return {
        id: r.id,
        source: r.source,
        from: r.source_url ?? "",
        at: r.created_at,
        fileKey: r.file_key,
        finished: r.status === "done",
      };
    },

    async finish(shopId, id, { created, skipped, at }) {
      await mustWorkAt(trx, who, shopId, "manager");
      await asSystem(trx, () =>
        trx
          .updateTable("import_job")
          .set({ status: "done", created_count: created, skipped_count: skipped, finished_at: at })
          .where("id", "=", id)
          .execute(),
      );
    },

    async memory(shopId, source) {
      const r = await trx
        .selectFrom("import_memory")
        .select(["columns", "names"])
        .where("roastery_id", "=", shopId)
        .where("kind", "=", "catalog")
        .where("source", "=", source)
        .executeTakeFirst();
      return {
        columns: (r?.columns ?? {}) as unknown as Record<string, ColumnMeans>,
        sizes: (r?.names ?? {}) as unknown as Record<string, number>,
      };
    },

    async remember(shopId, source: ImportSource, { columns, sizes }) {
      const set = { columns: JSON.stringify(columns), names: JSON.stringify(sizes), updated_at: now() };
      await trx
        .insertInto("import_memory")
        .values({ roastery_id: shopId, kind: "catalog", source, ...set })
        .onConflict((c) => c.columns(["roastery_id", "kind", "source"]).doUpdateSet(set))
        .execute();
    },
  };
}

const storeOf = (r: Selectable<DB["store_link"]>): StoreRecord => ({
  shopId: r.roastery_id,
  host: r.url,
  looksEveryNight: r.looks_every_night,
  takePriceUpTo: r.take_price_up_to_cents === null ? null : cents(r.take_price_up_to_cents),
  lastLookedAt: r.last_looked_at,
  silentNights: r.silent_nights,
});

/** The shop's own store on the web, looked at once a night. */
export function ownStoreStore(trx: Scoped, who: Who): OwnStores {
  return {
    async get(shopId) {
      const r = await trx
        .selectFrom("store_link")
        .selectAll()
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      return r ? storeOf(r) : null;
    },

    async save(shopId, host) {
      await trx
        .insertInto("store_link")
        .values({ roastery_id: shopId, url: host })
        .onConflict((c) =>
          c.column("roastery_id").doUpdateSet({
            url: host,
            looks_every_night: true,
            silent_nights: 0,
            last_error: null,
          }),
        )
        .execute();
    },

    async change(shopId, set) {
      await trx
        .updateTable("store_link")
        .set({
          ...(set.looksEveryNight === undefined
            ? {}
            : {
                looks_every_night: set.looksEveryNight,
                ...(set.looksEveryNight ? { silent_nights: 0, last_error: null } : {}),
              }),
          ...(set.takePriceUpTo === undefined ? {} : { take_price_up_to_cents: set.takePriceUpTo }),
        })
        .where("roastery_id", "=", shopId)
        .execute();
    },

    toLookAt: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("store_link as s")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .selectAll("s")
          .where("s.looks_every_night", "=", true)
          .where("r.status", "in", ["onboarding", "active", "paused"])
          .execute();
        return rows.map(storeOf);
      }),

    looked: (shopId, at, error) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("store_link")
          .set((e) => ({
            ...(error === null ? { last_looked_at: at } : {}),
            last_error: error,
            silent_nights: error === null ? 0 : e("silent_nights", "+", 1),
          }))
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    async waiting(shopId) {
      const rows = await trx
        .selectFrom("store_change")
        .select(["id", "there"])
        .where("roastery_id", "=", shopId)
        .where("status", "=", "waiting")
        .execute();
      // Prices first, new coffees last, and always in the same order.
      const place = (d: StoreDifference) =>
        ["price", "sold_out", "back", "gone", "new_coffee"].indexOf(d.kind);
      const nameOf = (d: StoreDifference) => (d.kind === "new_coffee" ? d.coffee.name : d.name);
      return rows
        .map((r) => ({ id: r.id, difference: r.there as unknown as StoreDifference }))
        .sort(
          (a, b) =>
            place(a.difference) - place(b.difference) ||
            nameOf(a.difference).localeCompare(nameOf(b.difference)),
        );
    },

    put: (shopId, found, at) =>
      asSystem(trx, async () => {
        const before = await trx
          .selectFrom("store_change")
          .select(["id", "import_ref", "kind", "there", "status"])
          .where("roastery_id", "=", shopId)
          .where("status", "in", ["waiting", "not_now"])
          .execute();
        const refOf = (d: StoreDifference) => (d.kind === "price" ? `${d.ref}#${d.grams}` : d.ref);
        const same = (d: StoreDifference, r: (typeof before)[number]) =>
          r.import_ref === refOf(d) &&
          r.kind === d.kind &&
          sayTheSame(d, r.there as unknown as StoreDifference);
        // What is not true any more goes away, and a "not now" is asked again only when it says something else.
        const over = before.filter((r) => r.status === "waiting" && !found.some((d) => same(d, r)));
        if (over.length > 0) {
          await trx
            .updateTable("store_change")
            .set({ status: "outdated", decided_at: at })
            .where(
              "id",
              "in",
              over.map((r) => r.id),
            )
            .execute();
        }
        const fresh = found.filter((d) => !before.some((r) => same(d, r)));
        if (fresh.length === 0) return 0;
        await trx
          .insertInto("store_change")
          .values(
            fresh.map((d) => ({
              roastery_id: shopId,
              product_id: d.kind === "new_coffee" ? null : d.coffeeId,
              import_ref: refOf(d),
              kind: d.kind,
              here: d.kind === "price" ? JSON.stringify(d.here) : null,
              there: JSON.stringify(d),
              found_at: at,
            })),
          )
          .execute();
        return fresh.length;
      }),

    async decide(shopId, ids, { take, by, at }) {
      if (ids.length === 0) return;
      await mustWorkAt(trx, who, shopId, "manager");
      await asSystem(trx, () =>
        trx
          .updateTable("store_change")
          .set({ status: take ? "taken" : "not_now", decided_by: by, decided_at: at })
          .where("roastery_id", "=", shopId)
          .where("status", "=", "waiting")
          .where("id", "in", [...ids])
          .execute(),
      );
    },
  };
}

/** Two nights later the same price is no news. */
const sayTheSame = (a: StoreDifference, b: StoreDifference): boolean =>
  a.kind === "price" && b.kind === "price" ? a.there === b.there && a.here === b.here : true;
