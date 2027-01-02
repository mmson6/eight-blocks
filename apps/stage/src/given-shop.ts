import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeBooks, writeCosts, writePastOrders } from "@eightblocks/backend/testing";
import type { BoxMeasured, BoxNews, CostKind, Member, ProblemKind, ShopReason } from "@eightblocks/core";
import { cents, plainDate } from "@eightblocks/core";
import { roastList, shopifyOrders, squareItems } from "@eightblocks/core/testing";
import { sql } from "kysely";
import { Given } from "./given";

/** What happened to a box, and the word the mail has for it. It says neither "late" nor "it is back". */
const THEIR_WORD = {
  scanned: "moving",
  moving: "moving",
  late: "moving",
  delivered: "delivered",
  returning: "returning",
  returned: "delivered",
  other: "other",
} as const satisfies Record<string, BoxNews["kind"]>;

/** What shops, the mail and we ourselves did before a test begins. The same use cases as behind the buttons. */
export class GivenShop extends Given {
  /** The owner of a shop, or somebody else of its team. */
  protected async member(shop: string, role = "owner"): Promise<Member> {
    const m = await this.deps.world.db
      .selectFrom("roastery_member as m")
      .innerJoin("roastery as r", "r.id", "m.roastery_id")
      .select(["m.user_id", "r.id"])
      .where("r.slug", "=", shop)
      .where("m.role", "=", role as "owner")
      .executeTakeFirstOrThrow();
    return { userId: m.user_id, shopId: m.id };
  }

  private async orderAt(number: string) {
    return this.deps.world.db
      .selectFrom("orders as o")
      .innerJoin("roastery as r", "r.id", "o.roastery_id")
      .select(["o.id", "o.status", "o.fulfillment", "o.roast_id", "r.slug", "r.timezone"])
      .where("o.number", "=", number)
      .executeTakeFirstOrThrow();
  }

  private async roastOn(shop: string, on: string) {
    const r = await this.deps.world.db
      .selectFrom("roast as x")
      .innerJoin("roastery as r", "r.id", "x.roastery_id")
      .select("x.id")
      .where("r.slug", "=", shop)
      .where("x.roast_on", "=", plainDate(on))
      .executeTakeFirstOrThrow();
    return r.id;
  }

  /** Coffees and sizes of a shop, by the key of the sample. */
  protected async shelfOf(shopId: string) {
    const rows = await this.deps.world.db
      .selectFrom("product as p")
      .innerJoin("product_variant as v", "v.product_id", "p.id")
      .innerJoin("product_photo as f", "f.product_id", "p.id")
      .select(["p.id", "v.id as size", "v.size_label", "f.file_key"])
      .where("p.roastery_id", "=", shopId)
      .execute();
    const coffees: Record<string, { id: string; sizes: Record<string, string> }> = {};
    for (const r of rows) {
      const key = r.file_key.replace(/^demo\/|\.jpg$/g, "");
      coffees[key] ??= { id: r.id, sizes: {} };
      coffees[key].sizes[r.size_label] = r.size;
    }
    return coffees;
  }

  /** What a shop pays for green, bags and cards, so its pages can say what a bag leaves. */
  async costs({ shop = "blue-door" }: { shop?: string } = {}) {
    const { userId, shopId } = await this.member(shop);
    await writeCosts(this.deps.world.db, { id: shopId, coffees: await this.shelfOf(shopId) }, userId);
    return {};
  }

  /** Everything Blue Door typed, sent and counted since January 2026, and what it sold here since February. */
  async business() {
    const { db } = this.deps.world;
    const { userId, shopId } = await this.member("blue-door");
    const shop = { id: shopId, slug: "blue-door", coffees: await this.shelfOf(shopId) };
    await writeCosts(db, shop, userId);
    await writeBooks(db, shop, userId);
    await writePastOrders(db, shop);
    await this.receipt({
      paidTo: "Roaster Parts Co.",
      paidOn: "2027-03-23",
      cents: 14_860,
      category: "repairs",
    });
    return {};
  }

  /** A file as somebody exports it from a store, a register, or their roasting software. */
  async file(o: {
    kind: "shopify" | "square" | "roasts";
    from: string;
    until: string;
    /** Names that no coffee of ours has, with their price. */
    also?: readonly (readonly [string, number])[];
  }) {
    const text =
      o.kind === "shopify"
        ? shopifyOrders(o.from, o.until, o.also)
        : o.kind === "square"
          ? squareItems(o.from, o.until)
          : roastList(o.from, o.until);
    return { text };
  }

  /** What a computer reads from the next receipt, whatever is on the picture. Nothing: it cannot read it. */
  async receipt(
    o: {
      paidTo?: string;
      paidOn?: string;
      cents?: number;
      category?: CostKind;
      isReceipt?: boolean;
      /** "EUR". Nothing: dollars. */
      currency?: string;
      green?: readonly { name: string; pounds: number; centsPerLb: number }[];
    } = {},
  ) {
    this.deps.outside.receiptReader.words = {
      paidTo: o.paidTo ?? null,
      paidOn: o.paidOn ? plainDate(o.paidOn) : null,
      amount: o.cents === undefined ? null : cents(o.cents),
      orAmount: null,
      category: o.category ?? null,
      currency: o.currency ?? null,
      isReceipt: o.isReceipt ?? true,
      green: (o.green ?? []).map((g) => ({ ...g, centsPerLb: cents(g.centsPerLb) })),
    };
    return {};
  }

  /**
   * Somebody writes to a shop's address for invoices. `papers`: "receipt" is the picture that every sample receipt has,
   * "logo" a tiny one inside the text, "sheet" something that is no receipt at all.
   */
  async letter({
    to = "blue-door",
    from = "Midwest Green Importers <orders@midwest.example>",
    papers = ["receipt"],
    id = `letter_${this.deps.outside.letterBox.letters.size + 1}`,
  }: {
    to?: string;
    from?: string;
    papers?: readonly ("receipt" | "logo" | "sheet" | "pdf")[];
    id?: string;
  } = {}) {
    const { letterBox, config } = this.deps.outside;
    const picture = await readFile(path.resolve(import.meta.dirname, "../../../assets/demo/receipt.jpg"));
    const make = {
      receipt: { name: "receipt.jpg", type: "image/jpeg", isInline: false, bytes: picture },
      logo: { name: "", type: "image/png", isInline: true, bytes: Buffer.from("tiny") },
      sheet: {
        name: "list.xlsx",
        type: "application/vnd.ms-excel",
        isInline: false,
        bytes: Buffer.from("PK"),
      },
      pdf: {
        name: "Invoice 88.PDF",
        type: "application/octet-stream",
        isInline: false,
        bytes: Buffer.from("%PDF-1.7 88"),
      },
    };
    letterBox.letters.set(id, {
      from: from.replace(/\s*<.*$/, ""),
      address: /<(.*)>/.exec(from)?.[1] ?? from,
      papers: papers.map((p, i) => ({ id: `${id}_${i}`, size: make[p].bytes.length, ...make[p] })),
    });
    const domain = config.mail.costsDomain ?? "";
    await this.deps.app.letters.came({ id, to: [to.includes("@") ? to : `${to}@${domain}`] }, domain);
    await this.deps.settle();
    return { id };
  }

  /** What stands in the shop's own store on the web, from now on. `photo`: one of the demo pictures. */
  async store(o: {
    host?: string;
    closed?: boolean;
    silent?: boolean;
    products?: readonly {
      name: string;
      sizes?: Readonly<Record<string, string>>;
      words?: string;
      kind?: string;
      photo?: string;
      soldOut?: boolean;
    }[];
  }) {
    const { theirStore, config } = this.deps.outside;
    const host = o.host ?? "bluedoorroasters.example";
    theirStore.silent = o.silent ?? false;
    if (o.closed) theirStore.stores.set(host, "closed");
    if (o.products) {
      theirStore.stores.set(
        host,
        o.products.map((p) => ({
          id: p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          title: p.name,
          product_type: p.kind ?? "Coffee",
          body_html: `<p>${p.words ?? ""}</p>`,
          variants: Object.entries(p.sizes ?? { "12 oz": "20.00" }).map(([title, price]) => ({
            title,
            price,
            available: !p.soldOut,
          })),
          images: p.photo ? [{ src: `${config.filesUrl}/demo/${p.photo}.jpg` }] : [],
        })),
      );
      for (const p of o.products) {
        if (!p.photo) continue;
        const file = path.resolve(import.meta.dirname, `../../../assets/demo/${p.photo}.jpg`);
        theirStore.pictures.set(
          `${config.filesUrl}/demo/${p.photo}.jpg`,
          new Uint8Array(await readFile(file)),
        );
      }
    }
    return {};
  }

  /** What stands on the next photo of a label. */
  async label(o: { readonly name?: string; readonly notes?: readonly string[]; readonly nothing?: boolean }) {
    this.deps.outside.labelReader.label = o.nothing
      ? null
      : {
          name: o.name ?? "Peru La Coipa",
          origin: "Cajamarca, Peru",
          producer: null,
          variety: "Caturra",
          process: "Washed",
          roastLevel: "medium",
          notes: o.notes ?? ["red apple", "caramel", "cocoa"],
          grams: 340,
        };
    return {};
  }

  /** "All roasted", at 9:20 in the morning of that day, and the ten minutes for an undo are over. `at`: later, and with the day on which it was. */
  async roasted({ shop, on, at }: { shop: string; on: string; at?: string }) {
    await this.clock({ to: at ?? `${on}T15:20:00Z` });
    const said = { on: plainDate(at?.slice(0, 10) ?? on) };
    await this.deps.app.roasted(await this.member(shop), await this.roastOn(shop, on), null, said);
    await this.clock({ minutes: 11 });
    return {};
  }

  /** Two coffees of Blue Door in one bag. Three of them are ready since Tuesday. */
  async aSet() {
    await this.deps.world.run(sql`
      with a_set as (
        insert into product (roastery_id, slug, name, kind, status)
        select roastery_id, 'two-from-the-hills', 'Two from the hills', 'set', 'published' from product
        where slug = 'honduras-marcala' returning id
      ), its_size as (
        insert into product_variant (product_id, size_label, grams, price_cents, ready_quantity, ready_roasted_on, grinds)
        select id, '2 x 6 oz', 340, 2500, 3, '2027-04-13', array['whole_bean'] from a_set
      )
      insert into product_set_item (set_id, product_id, grams)
      select s.id, p.id, 170 from a_set s, product p where p.slug in ('honduras-marcala', 'ethiopia-guji-hambela')`);
    return { coffee: "blue-door/two-from-the-hills", size: "2 x 6 oz" };
  }

  /** This shop has no counter. It sends boxes, and nothing else. */
  async onlySends({ shop = "blue-door" }: { shop?: string } = {}) {
    await this.deps.world.change("roastery", { slug: shop }, { pickup_enabled: false });
    return {};
  }

  /** A shop that roasts more often: all of its coffees on these weekdays, too. Orders close at 6:00 pm the day before. */
  async roastsOn({ shop = "blue-door", weekdays }: { shop?: string; weekdays: readonly number[] }) {
    const member = await this.member(shop);
    const coffees = await this.deps.world.db
      .selectFrom("product")
      .select("id")
      .where("roastery_id", "=", member.shopId)
      .where("kind", "=", "coffee")
      .where("status", "=", "published")
      .execute();
    for (const weekday of weekdays) {
      await this.deps.app.saveRoastDay(member, {
        id: null,
        weekday,
        everyWeeks: 1,
        closes: { daysBefore: 1, at: 18 * 60 },
        pickup: { daysAfter: 1, at: 10 * 60 },
        boxesLeave: { daysAfter: 1, at: null },
        maxBags: null,
        coffees: coffees.map((c) => c.id),
      });
    }
    await this.deps.settle();
    return {};
  }

  /** An order goes as far as it is said, at the hours of its shop. */
  async until({
    number,
    status,
  }: {
    number: string;
    status: "roasted" | "ready" | "handed_over" | "label" | "shipped" | "delivered" | "expired";
  }) {
    const { app, world } = this.deps;
    const o = await this.orderAt(number);
    const me = await this.member(o.slug);
    if (o.roast_id && ["placed", "scheduled"].includes(o.status)) {
      const roast = await world.db
        .selectFrom("roast")
        .select(["roast_on", "pickup_from", "boxes_leave_at"])
        .where("id", "=", o.roast_id)
        .executeTakeFirstOrThrow();
      await this.roasted({ shop: o.slug, on: roast.roast_on });
      if (status === "roasted") return {};
      const next =
        o.fulfillment === "pickup" ? roast.pickup_from : (roast.boxes_leave_at ?? roast.pickup_from);
      const before = o.fulfillment === "pickup" ? 22 : 20;
      await this.clock({ to: new Date(next.getTime() - before * 60_000).toISOString() });
    }
    // Another order of the same roast was here before.
    if (status === "roasted") return {};
    if (o.fulfillment === "pickup") {
      await app.markReady(me, number);
      // The customer hears it after two minutes: until then the shop can take back a tap on the wrong name.
      await this.clock({ minutes: 2 });
      if (status === "ready") return {};
      if (status === "expired") {
        const { hold_until } = await world.db
          .selectFrom("orders")
          .select("hold_until")
          .where("id", "=", o.id)
          .executeTakeFirstOrThrow();
        await this.clock({ to: `${hold_until}T23:59:00Z` });
        return {};
      }
      await this.clock({ minutes: 82 });
      await app.handOver(me, number, { proof: "name", code: null, at: null });
      await this.deps.settle();
      return {};
    }
    await app.printLabels(me, [{ number, grams: null }]);
    await this.deps.settle();
    if (status === "label") return {};
    await this.clock({ minutes: 240 });
    await this.box({ number, what: "scanned", note: "Left Chicago" });
    if (status === "shipped") return {};
    await this.clock({ days: 3, minutes: -120 });
    await this.box({ number, what: "delivered", note: "Left at the front door" });
    return {};
  }

  /**
   * Orders of the past, picked up and paid for so many days ago, so that a list of customers or a scorecard has something to
   * count (Web 13.1, 13.3). They stand in no books, and nobody got an email. `late`: ready one day later than promised.
   * `cancelled`: the shop could not make them. `wrong`: the grind was wrong, and the shop pays.
   */
  async pastOrders({
    shop,
    coffee,
    daysAgo,
    count = 1,
    late = 0,
    cancelled = 0,
    wrong = 0,
    email,
    name = "Rae Lind",
    cameFrom = "platform",
  }: {
    shop: string;
    coffee: string;
    daysAgo: number;
    count?: number;
    late?: number;
    cancelled?: number;
    wrong?: number;
    /** One person for all of them. Without it each has another one. */
    email?: string;
    name?: string;
    cameFrom?: "platform" | "roastery_qr" | "roastery_link" | "roastery_list";
  }) {
    const { world, outside } = this.deps;
    const at = new Date(outside.clock.now().getTime() - daysAgo * 86_400_000);
    await world.run(sql`
      with s as (
        select r.id as shop, v.id as variant, p.name, v.size_label, v.price_cents, r.timezone
        from roastery r join product p on p.roastery_id = r.id and p.slug = ${coffee}
        join lateral (select * from product_variant v where v.product_id = p.id order by v.grams limit 1) v on true
        where r.slug = ${shop}
      ),
      n as (
        select i, gen_random_uuid() as checkout, gen_random_uuid() as id, gen_random_uuid() as report
        from generate_series(1, ${count}::int) i
      ),
      paid as (
        insert into checkout (id, customer_id, status, total_cents, paid_at, created_at)
        select n.checkout, customer_of(coalesce(${email ?? null}, 'past' || n.i || '-' || left(n.id::text, 8) || '@example.com')::citext),
          'paid', s.price_cents, ${at}, ${at} from n, s returning id, number
      ),
      -- Placed at noon the day before, and set aside in the evening of the promised day.
      made as (
        insert into orders (id, checkout_id, roastery_id, number, status, fulfillment, subtotal_cents, total_cents, acquisition,
          order_seq, fee_bps, fee_cents, fee_snapshot, pickup_name, placed_at, created_at, leaves_on, ready_at, fulfilled_at)
        select n.id, n.checkout, s.shop, 'EB-' || p.number, case when n.i > ${count - cancelled}::int then 'refunded' else 'fulfilled' end,
          'pickup', s.price_cents, s.price_cents, ${cameFrom === "platform" ? "platform" : "roastery"}, 'repeat', 0, 0, '{}',
          ${name}, ${at}, ${at}, null,
          case when n.i > ${count - cancelled}::int then null
               else ${at}::timestamptz + (case when n.i <= ${late}::int then 49 else 1 end) * interval '1 hour' end,
          case when n.i > ${count - cancelled}::int then null else ${at}::timestamptz + interval '50 hours' end
        from n join paid p on p.id = n.checkout, s returning id
      ),
      items as (
        insert into order_item (order_id, product_variant_id, name_snapshot, size_snapshot, unit_price_cents, quantity)
        select n.id, s.variant, s.name, s.size_label, s.price_cents, 1 from n join made on made.id = n.id, s
      ),
      gone as (
        insert into refund (order_id, amount_cents, reason, status, statement_by, created_by, created_at, undoes_sale, coffee_cents)
        select n.id, s.price_cents, 'cannot_make', 'arrived', ${at}::date + 10, 'rule', ${at}, true, s.price_cents
        from n join made on made.id = n.id, s where n.i > ${count - cancelled}::int
      )
      insert into problem_report (id, order_id, reason, wants, amount_cents, status, cost_on, decided_by, decided_at, created_at)
      select n.report, n.id, 'wrong_grind', 'refund', s.price_cents, 'approved', 'roastery', 'rule', ${at}, ${at}
      from n join made on made.id = n.id, s where n.i > ${count - cancelled - wrong}::int and n.i <= ${count - cancelled}::int`);
    if (email && cameFrom !== "platform")
      await world.run(sql`
        insert into customer_roastery_link (roastery_id, customer_id, source, first_touch_at)
        select id, customer_of(${email}::citext), ${cameFrom}, ${at} from roastery where slug = ${shop}
        on conflict do nothing`);
    return {};
  }

  /** Other shops of the same city that opened a while ago. They sell nothing. */
  async otherShops({ count }: { count: number }) {
    await this.deps.world.run(sql`
      with made as (
        insert into roastery (slug, name, status, timezone, market_id)
        select 'other-shop-' || i, 'Other Shop ' || i, 'offboarded', m.timezone, m.id
        from generate_series(1, ${count}::int) i, (select * from market order by created_at limit 1) m
        returning id
      )
      insert into roastery_fee_assignment (roastery_id, fee_plan_id, starts_at)
      select made.id, p.id, ${new Date(this.deps.outside.clock.now().getTime() - 200 * 86_400_000)}
      from made, (select id from fee_plan where code = 'standard' order by starts_at limit 1) p`);
    return {};
  }

  /**
   * News of the mail about the newest box of an order, over the same door the real ones use. `silently`: they never reach us, and only who
   * asks hears them.
   */
  async box({
    number,
    what,
    note,
    expectedOn,
    postalCode,
    silently,
    calledOff,
  }: {
    number: string;
    what: keyof typeof THEIR_WORD;
    note?: string;
    expectedOn?: string;
    postalCode?: string;
    silently?: boolean;
    /** It is about the label that was called off last. */
    calledOff?: boolean;
  }) {
    const box = await this.deps.world.db
      .selectFrom("shipment as s")
      .innerJoin("orders as o", "o.id", "s.order_id")
      .select("s.tracking_number")
      .where("o.number", "=", number)
      .where("s.tracking_number", "is not", null)
      .where("s.status", calledOff ? "=" : "!=", "cancelled")
      .orderBy("s.created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    const now = this.deps.outside.clock.now();
    const news: BoxNews = {
      eventId: `${box.tracking_number}:${what}:${now.toISOString()}`,
      kind: THEIR_WORD[what],
      trackingNumber: box.tracking_number ?? "",
      at: now,
      expectedOn: expectedOn ? plainDate(expectedOn) : null,
      note: note ?? null,
      postalCode: postalCode ?? null,
    };
    this.deps.outside.labels.scan(news);
    if (!silently) await this.deps.webhook("/v1/shop/webhooks/easypost", news);
    await this.deps.settle();
    return {};
  }

  /** The mail weighed and measured the box of an order. `bill`: its bill about it from before gets another sum. */
  async measured({
    number,
    more,
    grams,
    size,
    bill,
  }: {
    number: string;
    more: number;
    grams?: number;
    size?: { length: number; width: number; height: number };
    bill?: string;
  }) {
    const box = await this.deps.world.db
      .selectFrom("shipment as s")
      .innerJoin("orders as o", "o.id", "s.order_id")
      .select("s.label_ref")
      .where("o.number", "=", number)
      .where("s.label_ref", "is not", null)
      .orderBy("s.created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    const news: BoxMeasured = {
      kind: "measured",
      eventId: `${number}:measured:${more}`,
      // Each box has a bill of its own, also the second one of an order.
      billId: bill ?? `bill_${box.label_ref}`,
      ref: box.label_ref ?? "",
      more: cents(more),
      because: size ? "Dimensions" : "Weight",
      grams: grams ?? null,
      size: size ?? null,
    };
    await this.deps.webhook("/v1/shop/webhooks/easypost", news);
    await this.deps.settle();
    return {};
  }

  async cannotMake({ number, reason, note }: { number: string; reason?: ShopReason; note?: string }) {
    const o = await this.orderAt(number);
    await this.deps.app.cannotMake(await this.member(o.slug), number, {
      itemIds: null,
      reason: reason ?? "green_late",
      note: note ?? null,
    });
    await this.deps.settle();
    return {};
  }

  async moveRoast({
    shop,
    on,
    to,
    reason,
    note,
  }: {
    shop: string;
    on: string;
    to: string;
    reason?: ShopReason;
    note?: string;
  }) {
    await this.deps.app.moveRoast(await this.member(shop), await this.roastOn(shop, on), {
      on: plainDate(to),
      reason: reason ?? "repair",
      note: note ?? null,
    });
    await this.deps.settle();
    return {};
  }

  /** The customer of an order says that something is wrong. */
  async report({
    number,
    kind,
    wants,
    note,
    answers,
    phone,
    bags = 1,
  }: {
    number: string;
    kind: ProblemKind;
    wants?: "new_bag" | "refund";
    /** Needed when nobody should drink it: one of us calls. */
    phone?: string;
    bags?: number;
    note?: string;
    answers?: Record<string, string>;
  }) {
    const o = await this.deps.world.db
      .selectFrom("orders as o")
      .innerJoin("checkout as c", "c.id", "o.checkout_id")
      .select("c.user_id")
      .where("o.number", "=", number)
      .executeTakeFirstOrThrow();
    const who = o.user_id ? ({ kind: "user", userId: o.user_id } as const) : ({ kind: "system" } as const);
    const answer = await this.deps.app.reportProblem(who, number, {
      kind,
      itemId: null,
      bags,
      wants: wants ?? null,
      note: note ?? null,
      uploads: [],
      answers: answers ?? {},
      phone: phone ?? null,
    });
    await this.deps.settle();
    return answer;
  }

  async handOver({ number }: { number: string }) {
    const o = await this.orderAt(number);
    await this.deps.app.handOver(await this.member(o.slug), number, { proof: "name", code: null, at: null });
    await this.deps.settle();
    return {};
  }

  /** Somebody takes the ready bags of an order away from those that anybody can buy, and keeps them until the rest is roasted. */
  async setsAside({ number }: { number: string }) {
    const { slug } = await this.orderAt(number);
    const { db } = this.deps.world;
    const items = await db
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .select(["i.id", "i.quantity"])
      .where("o.number", "=", number)
      .where("i.roast_id", "is", null)
      .where("i.roasted_on", "is not", null)
      .execute();
    const bags = items.flatMap(({ id, quantity }) =>
      Array.from({ length: quantity }, (_, n) => ({ itemId: id, bag: n + 1 })),
    );
    await this.deps.app.hands.tick(await this.member(slug), bags, true);
    await this.deps.settle();
    return { bags: bags.length };
  }

  /** The number that a coffee of a shop has in our database, by its key in the sample. */
  async idOf({ coffee, shop = "blue-door" }: { coffee: string; shop?: string }) {
    const { shopId } = await this.member(shop);
    return { id: (await this.shelfOf(shopId))[coffee]?.id ?? null };
  }

  /** What our server knows about an order at this moment. */
  async statusOf({ number }: { number: string }) {
    return { status: (await this.orderAt(number)).status };
  }

  /** Whoever picks this one up presses "I am here". */
  async isHere({ number }: { number: string }) {
    await this.deps.app.sayHere(number, "counter");
    await this.deps.settle();
    return {};
  }

  /** The owner scans the code of a new tablet, or types it. */
  async letIn({ code, shop = "blue-door" }: { code: string; shop?: string }) {
    await this.deps.app.shopDevices.add(await this.member(shop), code.replace(/\W/g, "").toUpperCase());
    return {};
  }

  /** An iPad stands at the counter of this shop, and is awake at this minute. The first time it is let in, after that it only says so. */
  async listens({ shop = "blue-door" }: { shop?: string } = {}) {
    const { shopDevices } = this.deps.app;
    const { shopId, userId: owner } = await this.member(shop);
    const known = this.tablets.get(shop);
    const userId =
      known ??
      (await (async () => {
        const secret = `a long word that the iPad of ${shop} has made up`;
        const { id, code } = await shopDevices.asks({
          kind: "tablet",
          platform: "ios",
          model: "iPad",
          secret,
        });
        await shopDevices.add({ shopId, userId: owner }, code);
        const { userId: own } = (await shopDevices.signsIn(id, secret)) ?? { userId: "" };
        await shopDevices.set({ userId: own, shopId }, { place: "counter" });
        return own;
      })());
    this.tablets.set(shop, userId);
    await shopDevices.says(
      { userId, shopId },
      { battery: 80, isCharging: true, version: "1.0.0", canRing: true, soundGoesTo: null, isBehind: false },
    );
    return {};
  }
  private readonly tablets = new Map<string, string>();

  /** Somebody behind the counter taps on whoever waits there with this order. */
  async taps({ number, says }: { number: string; says: "one_minute" | "not_here" | "opens_soon" }) {
    const o = await this.orderAt(number);
    const waits = await this.deps.world.db
      .selectFrom("arrival as a")
      .innerJoin("arrival_order as x", "x.arrival_id", "a.id")
      .select("a.id")
      .where("a.ended_at", "is", null)
      .where("x.order_id", "=", o.id)
      .executeTakeFirstOrThrow();
    await this.deps.app.answerHere(await this.member(o.slug), waits.id, says);
    await this.deps.settle();
    return {};
  }

  /** "Not yet? Tell them when." */
  async newTime({ number, at }: { number: string; at: string }) {
    const o = await this.orderAt(number);
    await this.deps.app.sayNewTime(await this.member(o.slug), {
      roastOn: null,
      numbers: [number],
      at: new Date(at),
    });
    await this.deps.settle();
    return {};
  }

  /** Other hours on one day, in minutes of that day. Without a door that opens it stays closed. */
  async otherDay({
    shop = "blue-door",
    day,
    opens = null,
    closes = null,
    note = null,
  }: {
    shop?: string;
    day: string;
    opens?: number | null;
    closes?: number | null;
    note?: string | null;
  }) {
    await this.deps.app.otherDays.set(await this.member(shop), plainDate(day), {
      isClosed: opens === null && closes === null && note === null,
      opens,
      closes,
      note,
    });
    await this.deps.settle();
    return {};
  }

  /** The shop answers our question about a bag. */
  async shopAnswers({
    number,
    answer,
    note,
  }: {
    number: string;
    answer: "mixed_up" | "still_here" | "was_here";
    note?: string;
  }) {
    const o = await this.orderAt(number);
    const q = await this.deps.world.db
      .selectFrom("shop_question as q")
      .innerJoin("problem_report as r", "r.id", "q.problem_report_id")
      .select("r.id")
      .where("r.order_id", "=", o.id)
      .where("q.answer", "is", null)
      .executeTakeFirstOrThrow();
    await this.deps.app.answerQuestion(await this.member(o.slug), q.id, { answer, note: note ?? null });
    await this.deps.settle();
    return {};
  }

  /** A shop stops a whole roast of one coffee. */
  async stopBatch({
    shop,
    coffee,
    roastedOn,
    kind,
    message,
  }: {
    shop: string;
    coffee: string;
    roastedOn: string;
    kind: "quality" | "safety";
    message: string;
  }) {
    const p = await this.deps.world.db
      .selectFrom("product as p")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select("p.id")
      .where("r.slug", "=", shop)
      .where("p.slug", "=", coffee)
      .executeTakeFirstOrThrow();
    const done = await this.deps.app.stopBatch(await this.member(shop), {
      productId: p.id,
      roastedOn: plainDate(roastedOn),
      batchNumbers: [],
      kind,
      message,
    });
    await this.deps.settle();
    return done;
  }

  /** One of us reads a report and decides. */
  async weDecide({
    number,
    does,
    pays,
    answer,
  }: {
    number: string;
    does: "new_bag" | "refund" | "no" | "answered";
    pays?: "roastery" | "platform";
    answer?: string;
  }) {
    const o = await this.orderAt(number);
    const r = await this.deps.world.db
      .selectFrom("problem_report")
      .select("id")
      .where("order_id", "=", o.id)
      .orderBy("created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    await this.deps.app.decideReport("mike@eightblocks.example", r.id, {
      does,
      pays: pays ?? "platform",
      answer: answer ?? null,
    });
    await this.deps.settle();
    return {};
  }

  /** Alarms that rang, the newest first. */
  async alarms() {
    await this.deps.settle();
    return [...this.deps.outside.alarm.rang].reverse();
  }
}
