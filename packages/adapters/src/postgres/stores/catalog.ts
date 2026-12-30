import {
  type Catalog,
  type CoffeeColor,
  type CoffeeFields,
  type CoffeeRecord,
  cents,
  type Grind,
  NotFound,
  type OldBags,
  type RecipeRecord,
  type SizeRecord,
} from "@eightblocks/core";
import { type Selectable, sql, type Updateable } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { slugOf } from "../slug";

/** Its web address. It stays when the name changes, once customers have seen it. */
async function freeSlug(trx: Scoped, shopId: string, name: string, id: string | null): Promise<string> {
  const wish = slugOf(name, "coffee");
  const rows = await trx
    .selectFrom("product")
    .select(["id", "slug"])
    .where("roastery_id", "=", shopId)
    .where((e) => e.or([e("slug", "=", wish), e("slug", "like", `${wish}-%`)]))
    .execute();
  const taken = new Set(rows.filter((r) => r.id !== id).map((r) => r.slug));
  if (!taken.has(wish)) return wish;
  for (let n = 2; ; n++) if (!taken.has(`${wish}-${n}`)) return `${wish}-${n}`;
}

type Columns = Updateable<DB["product"]>;

function columnsOf(f: Partial<CoffeeFields>): Columns {
  const set: Columns = {};
  if (f.name !== undefined) set.name = f.name.trim();
  if (f.taste !== undefined) set.flavor_family = f.taste;
  if (f.roastLevel !== undefined) set.roast_level = f.roastLevel;
  if (f.notes !== undefined) set.tasting_notes = f.notes.map((n) => n.trim()).filter(Boolean);
  if (f.decaf !== undefined) set.is_decaf = f.decaf;
  if (f.organic !== undefined) set.is_organic = f.organic;
  if (f.flavored !== undefined) set.is_flavored = f.flavored;
  if (f.ingredients !== undefined) set.ingredients = f.ingredients || null;
  if (f.allergens !== undefined) set.allergens = f.allergens || null;
  if (f.origin !== undefined) set.origin = f.origin || null;
  if (f.producer !== undefined) set.producer = f.producer || null;
  if (f.process !== undefined) set.process = f.process || null;
  if (f.variety !== undefined) set.variety = f.variety || null;
  if (f.grownAt !== undefined) set.grown_at = f.grownAt || null;
  if (f.harvest !== undefined) set.harvest = f.harvest || null;
  if (f.description !== undefined) set.description = f.description || null;
  if (f.bestFrom !== undefined) set.best_from_day = f.bestFrom;
  if (f.bestUntil !== undefined) set.best_until_day = f.bestUntil;
  if (f.maxBags !== undefined) set.max_bags_per_roast = f.maxBags;
  if (f.onSaleFrom !== undefined) set.on_sale_from = f.onSaleFrom;
  if (f.onSaleUntil !== undefined) set.on_sale_until = f.onSaleUntil;
  if (f.color !== undefined) set.color = f.color;
  return set;
}

/** `[{at_s, pour_to_g, text}]`, as the database keeps the steps of a recipe. */
export const stepsFrom = (json: unknown): RecipeRecord["steps"] =>
  (Array.isArray(json) ? (json as { at_s?: number; pour_to_g?: number | null; text?: string }[]) : []).map(
    (s) => ({ at: s.at_s ?? 0, toGrams: s.pour_to_g ?? null, text: s.text ?? "" }),
  );

/** The certificate that lets a coffee say "organic", if we accepted one and it has not run out. */
export async function organicPaperOf(trx: Scoped, shopId: string): Promise<string | null> {
  const r = await asSystem(trx, () =>
    trx
      .selectFrom("roastery_license")
      .select("id")
      .where("roastery_id", "=", shopId)
      .where("kind", "=", "organic")
      .where("status", "=", "approved")
      .orderBy(sql`valid_until desc nulls first`)
      .limit(1)
      .executeTakeFirst(),
  );
  return r?.id ?? null;
}

/** Coffees of one shop as their owner changes them, in the order of the shop. */
export async function loadCoffees(trx: Scoped, shopId: string, id?: string): Promise<CoffeeRecord[]> {
  let query = trx.selectFrom("product").selectAll().where("roastery_id", "=", shopId);
  if (id !== undefined) query = query.where("id", "=", id);
  const rows = await query.orderBy("sort_order").orderBy("created_at").execute();
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const sizes = await trx
    .selectFrom("product_variant")
    .selectAll()
    .where("product_id", "in", ids)
    .orderBy("sort_order")
    .orderBy("price_cents")
    .execute();
  const days = await trx
    .selectFrom("product_roast_day as d")
    .innerJoin("roast_schedule as s", "s.id", "d.roast_schedule_id")
    .select(["d.product_id", "s.id", "s.weekday"])
    .where("d.product_id", "in", ids)
    .orderBy("s.weekday")
    .execute();
  const photos = await trx
    .selectFrom("product_photo")
    .select(["product_id", (e) => e.fn.countAll<string>().as("n")])
    .where("product_id", "in", ids)
    .where("status", "=", "ready")
    .groupBy("product_id")
    .execute();
  const parts = await trx
    .selectFrom("product_set_item as i")
    .innerJoin("product as p", "p.id", "i.product_id")
    .select(["i.set_id", "p.id", "p.name", "i.grams"])
    .where("i.set_id", "in", ids)
    .orderBy("i.sort_order")
    .execute();
  const paper = (await organicPaperOf(trx, shopId)) !== null;
  return rows.map((r) => ({
    ...fieldsOf(r),
    id: r.id,
    slug: r.slug,
    kind: r.kind,
    status: r.status,
    saleState: r.sale_state,
    days: days.filter((d) => d.product_id === r.id).map((d) => d.id),
    weekdays: days.filter((d) => d.product_id === r.id).map((d) => d.weekday),
    sizes: sizes.filter((s) => s.product_id === r.id).map(sizeOf),
    photos: Number(photos.find((p) => p.product_id === r.id)?.n ?? 0),
    organicPaper: paper,
    importRef: r.import_ref,
    parts: parts
      .filter((p) => p.set_id === r.id)
      .map((p) => ({ coffeeId: p.id, name: p.name, grams: p.grams })),
  }));
}

const fieldsOf = (r: Selectable<DB["product"]>): CoffeeFields => ({
  name: r.name,
  taste: r.flavor_family,
  roastLevel: r.roast_level,
  notes: r.tasting_notes,
  decaf: r.is_decaf,
  organic: r.is_organic,
  flavored: r.is_flavored,
  ingredients: r.ingredients,
  allergens: r.allergens,
  origin: r.origin,
  producer: r.producer,
  process: r.process,
  variety: r.variety,
  grownAt: r.grown_at,
  harvest: r.harvest,
  description: r.description,
  bestFrom: r.best_from_day,
  bestUntil: r.best_until_day,
  maxBags: r.max_bags_per_roast,
  onSaleFrom: r.on_sale_from,
  onSaleUntil: r.on_sale_until,
  color: r.color as CoffeeColor | null,
});

const sizeOf = (s: Selectable<DB["product_variant"]>): SizeRecord => ({
  id: s.id,
  label: s.size_label,
  // A size without a weight cannot be made here any more. An old one counts as a usual bag.
  grams: s.grams ?? 340,
  price: cents(s.price_cents),
  grinds: s.grinds as Grind[],
  available: s.available,
  ready:
    s.ready_quantity > 0 && s.ready_roasted_on !== null
      ? { bags: s.ready_quantity, roastedOn: s.ready_roasted_on }
      : null,
});

export function catalogStore(trx: Scoped): Catalog {
  return {
    of: (shopId) => loadCoffees(trx, shopId),

    async get(shopId, id) {
      const [c] = await loadCoffees(trx, shopId, id);
      if (!c) throw new NotFound("coffee");
      return c;
    },

    async add(shopId, c) {
      const last = await trx
        .selectFrom("product")
        .select((e) => e.fn.max("sort_order").as("n"))
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      const { name = "A new coffee", ...fields } = columnsOf(c.fields);
      const row = await trx
        .insertInto("product")
        .values({
          ...fields,
          roastery_id: shopId,
          name,
          slug: await freeSlug(trx, shopId, name, null),
          kind: c.kind ?? "coffee",
          status: "draft",
          organic_paper_id: c.fields.organic ? await organicPaperOf(trx, shopId) : null,
          sort_order: Number(last?.n ?? 0) + 1,
          import_source: (c.import?.source ?? null) as Selectable<DB["product"]>["import_source"],
          import_ref: c.import?.ref ?? null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    async change(id, { status, saleState, publishedAt, ...fields }, _by, at) {
      const set = columnsOf(fields);
      if (status !== undefined) set.status = status;
      if (saleState !== undefined) set.sale_state = saleState;
      if (publishedAt !== undefined) set.published_at = publishedAt;
      const before = await trx
        .selectFrom("product")
        .select(["roastery_id", "published_at", "is_organic"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!before) throw new NotFound("coffee");
      if (set.name !== undefined && before.published_at === null) {
        set.slug = await freeSlug(trx, before.roastery_id, set.name, id);
      }
      if (fields.organic ?? before.is_organic) {
        set.organic_paper_id = await organicPaperOf(trx, before.roastery_id);
      }
      const done = await trx
        .updateTable("product")
        .set({ ...set, updated_at: at })
        .where("id", "=", id)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new NotFound("coffee");
    },

    async setDays(id, days) {
      await trx.deleteFrom("product_roast_day").where("product_id", "=", id).execute();
      if (days.length === 0) return;
      // Only days of the same shop.
      await trx
        .insertInto("product_roast_day")
        .columns(["product_id", "roast_schedule_id"])
        .expression((e) =>
          e
            .selectFrom("roast_schedule as s")
            .innerJoin("product as p", "p.roastery_id", "s.roastery_id")
            .select(["p.id", "s.id as schedule"])
            .where("p.id", "=", id)
            .where("s.id", "in", [...days]),
        )
        .execute();
    },

    async saveSize(coffeeId, s) {
      const set = {
        size_label: s.label,
        grams: s.grams,
        price_cents: s.price,
        available: s.available,
        grinds: [...s.grinds],
      };
      let { id } = s;
      if (id) {
        const done = await trx
          .updateTable("product_variant")
          .set(set)
          .where("id", "=", id)
          .where("product_id", "=", coffeeId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("size");
      } else {
        const row = await trx
          .insertInto("product_variant")
          .values({ product_id: coffeeId, ...set })
          .returning("id")
          .executeTakeFirstOrThrow();
        id = row.id;
      }
      // The small bag stands first, whatever was added last.
      await sql`
        update product_variant v set sort_order = x.n
        from (select id, (row_number() over (order by grams, price_cents, id))::int as n
              from product_variant where product_id = ${coffeeId}) x
        where v.id = x.id and v.sort_order is distinct from x.n`.execute(trx);
      return id;
    },

    async deleteSize(id) {
      const used = await asSystem(trx, () =>
        trx
          .selectFrom("order_item")
          .select("id")
          .where("product_variant_id", "=", id)
          .limit(1)
          .executeTakeFirst(),
      );
      if (used) return false;
      await trx.deleteFrom("product_variant").where("id", "=", id).execute();
      return true;
    },

    async setReady(sizeId, ready) {
      const done = await trx
        .updateTable("product_variant")
        .set({ ready_quantity: ready?.bags ?? 0, ready_roasted_on: ready?.roastedOn ?? null })
        .where("id", "=", sizeId)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new NotFound("size");
    },

    async tooOld(now) {
      const { rows } = await sql<OldBags>`
        select p.roastery_id as "shopId", p.id as "coffeeId", p.name as coffee, m.ready_sale_days as days,
               array_agg(v.id::text) as sizes
        from product_variant v
        join product p on p.id = v.product_id
        join roastery r on r.id = p.roastery_id
        join market m on m.id = r.market_id
        where v.ready_quantity > 0
          and v.ready_roasted_on + m.ready_sale_days < (${now}::timestamptz at time zone r.timezone)::date
        group by p.id, m.id
        order by p.roastery_id, p.name`.execute(trx);
      return rows;
    },

    neededBy: (id) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ history: boolean; a_set: boolean }>`
          select
            exists (select 1 from order_item i join product_variant v on v.id = i.product_variant_id
                    where v.product_id = ${id})
            or exists (select 1 from problem_report where product_id = ${id})
            or exists (select 1 from batch_stop where product_id = ${id})
            or exists (select 1 from roast_extra_line where product_id = ${id})
            or exists (select 1 from wholesale_order_line where product_id = ${id})
            or exists (select 1 from wholesale_regular_line l join wholesale_coffee w on w.id = l.coffee_id
                       where w.product_id = ${id})
            or exists (select 1 from shelf_bag where product_id = ${id})
            or exists (select 1 from subscription s join product_variant v on v.id = s.product_variant_id
                       where v.product_id = ${id}) as history,
            exists (select 1 from product_set_item where product_id = ${id}) as a_set`.execute(trx);
        return rows[0]?.history ? "history" : rows[0]?.a_set ? "a_set" : null;
      }),

    async delete(id) {
      await trx.deleteFrom("product").where("id", "=", id).execute();
    },

    async sort(shopId, ids) {
      if (ids.length === 0) return;
      await sql`
        update product p set sort_order = x.n
        from unnest(${[...ids]}::uuid[]) with ordinality as x (id, n)
        where p.id = x.id and p.roastery_id = ${shopId} and p.sort_order is distinct from x.n`.execute(trx);
    },

    async recipes(id) {
      const rows = await trx
        .selectFrom("brew_recipe")
        .selectAll()
        .where("product_id", "=", id)
        .orderBy("updated_at")
        .execute();
      return rows.map(
        (r): RecipeRecord => ({
          method: r.method,
          coffeeGrams: Number(r.coffee_g),
          waterGrams: r.water_g,
          waterC: r.water_c === null ? null : Number(r.water_c),
          grind: r.grind,
          steps: stepsFrom(r.steps),
        }),
      );
    },

    async saveRecipe(id, r) {
      const set = {
        coffee_g: r.coffeeGrams,
        water_g: r.waterGrams,
        water_c: r.waterC,
        grind: r.grind,
        steps: JSON.stringify(r.steps.map((s) => ({ at_s: s.at, pour_to_g: s.toGrams, text: s.text }))),
      };
      await trx
        .insertInto("brew_recipe")
        .values({ product_id: id, method: r.method, ...set })
        .onConflict((c) => c.columns(["product_id", "method"]).doUpdateSet(set))
        .execute();
    },

    async deleteRecipe(id, method) {
      await trx.deleteFrom("brew_recipe").where("product_id", "=", id).where("method", "=", method).execute();
    },

    async setPhotos(id, photos, alt) {
      const before = await trx
        .selectFrom("product_photo")
        .select(["id", "file_key", "cut_key"])
        .where("product_id", "=", id)
        .execute();
      const kept = new Set(photos.flatMap((p) => ("id" in p ? [p.id] : [])));
      for (const keep of kept) if (!before.some((b) => b.id === keep)) throw new NotFound("picture");
      const gone = before.filter((b) => !kept.has(b.id));
      if (gone.length > 0) {
        await trx
          .deleteFrom("product_photo")
          .where(
            "id",
            "in",
            gone.map((g) => g.id),
          )
          .execute();
      }
      for (const [i, p] of photos.entries()) {
        if ("id" in p) {
          await trx.updateTable("product_photo").set({ sort_order: i }).where("id", "=", p.id).execute();
        } else {
          await trx
            .insertInto("product_photo")
            .values({ product_id: id, file_key: p.key, alt, sort_order: i, source: "roastery" })
            .execute();
        }
      }
      return gone.flatMap((g) => (g.cut_key ? [g.file_key, g.cut_key] : [g.file_key]));
    },

    picturesToCut: (most) =>
      trx
        .selectFrom("product_photo")
        .select(["id", "file_key as key"])
        .where("cut_tried", "=", false)
        .where("status", "=", "ready")
        .orderBy("id")
        .limit(most)
        .execute(),

    async triedToCut(id, key) {
      await trx
        .updateTable("product_photo")
        .set({ cut_tried: true, cut_key: key })
        .where("id", "=", id)
        .execute();
    },

    async addTheirPhoto(id, key) {
      const c = await trx.selectFrom("product").select("name").where("id", "=", id).executeTakeFirst();
      // Deleted in the meantime.
      if (!c) return;
      const last = await trx
        .selectFrom("product_photo")
        .select((e) => e.fn.max("sort_order").as("n"))
        .where("product_id", "=", id)
        .executeTakeFirst();
      await trx
        .insertInto("product_photo")
        .values({
          product_id: id,
          file_key: key,
          alt: `Bag of ${c.name}`,
          sort_order: last?.n == null ? 0 : Number(last.n) + 1,
          source: "import",
        })
        .execute();
    },

    async setParts(id, parts) {
      await trx.deleteFrom("product_set_item").where("set_id", "=", id).execute();
      if (parts.length === 0) return;
      await trx
        .insertInto("product_set_item")
        .values(parts.map((p, i) => ({ set_id: id, product_id: p.coffeeId, grams: p.grams, sort_order: i })))
        .execute();
    },

    ordered: (ids) => bagsOrdered(trx, ids),
  };
}

/** Paid bags in roasts that are not done, for each coffee. `roastIds`: only in these. */
export function bagsOrdered(
  trx: Scoped,
  ids: readonly string[],
  roastIds?: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  return asSystem(trx, async () => {
    if (ids.length === 0 || roastIds?.length === 0) return new Map();
    const rows = await trx
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
      .select(["v.product_id", (e) => e.fn.sum<string>("i.quantity").as("n")])
      .where("v.product_id", "in", [...ids])
      .where("o.status", "in", ["placed", "scheduled"])
      .where("o.is_test", "=", false)
      .$if(roastIds !== undefined, (q) => q.where("i.roast_id", "in", [...(roastIds ?? [])]))
      .groupBy("v.product_id")
      .execute();
    return new Map(rows.map((r) => [r.product_id, Number(r.n)]));
  });
}
