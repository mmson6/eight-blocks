import { getRoaster, joinWaitlist, savePlace } from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// What keeps the place in order without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, parts 2, 4 and 5). Today is
// Thursday, April 15, 2027, 9:12 in the morning in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";

describe.skipIf(!adminUrl)("keeping the place in order", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const run = (query: ReturnType<typeof sql>) => stage.world.run(query);
  const rows = async <T>(query: ReturnType<typeof sql<T>>): Promise<T[]> =>
    (await query.execute(stage.world.db)).rows;
  const rung = () => stage.outside.alarm.rang.map((c) => ({ title: c.title, loud: c.loud }));
  const titles = () => rung().map((r) => r.title);

  describe("what a box costs", () => {
    const prices = () =>
      rows(sql<{ grams: number; cents: number; on: string }>`
        select e.up_to_grams as grams, e.price_cents as cents, e.looked_up_on as on from shipping_estimate e
        join roastery r on r.id = e.roastery_id where r.slug = ${shop} order by 1`);

    it("is asked at once when a shop begins to ship", async () => {
      await run(sql`delete from shipping_estimate`);
      await run(sql`update roastery set ships = false where slug = ${shop}`);
      const ana = await stage.team("ana");
      await ana.call(savePlace, { params: { shop }, body: { ships: true } });
      await stage.settle();
      expect((await prices()).map((p) => [p.grams, p.cents])).toEqual([
        [453, 550],
        [907, 550],
        [1360, 890],
        [2267, 890],
        [4535, 1240],
        [9071, 1240],
      ]);
    });

    it("is asked again every week, stays when nobody answers, and we hear when it moves by more than a dollar", async () => {
      await stage.given.silent({ who: "labels", on: true });
      await stage.given.clock({ to: "2027-04-18T09:00:00Z" });
      expect((await prices())[0]?.on).toBe("2027-04-11");
      await stage.given.silent({ who: "labels", on: false });
      stage.outside.labels.prices = { light: 700, heavy: 890 };
      await stage.given.clock({ to: "2027-04-19T13:30:00Z" });
      expect((await prices())[0]).toMatchObject({ cents: 700, on: "2027-04-19" });
      expect(titles()).toContain("Postage has moved");
      // Nothing is asked twice in a week.
      stage.outside.labels.prices = { light: 550, heavy: 890 };
      await stage.given.clock({ to: "2027-04-22T13:30:00Z" });
      expect((await prices())[0]?.cents).toBe(700);
    });
  });

  it("tells us what we have to do, once, and louder when the day comes near", async () => {
    // A box is lost. The carrier takes the claim from day 15 until day 60.
    const { number } = await stage.given.order({
      email: "dana@example.com",
      lines: [{ coffee: GUJI }],
      ship: [shop],
    });
    await stage.given.until({ number, status: "shipped" });
    await run(sql`
      insert into carrier_claim (shipment_id, kind, worth_cents, can_send_from, send_until)
      select id, 'lost', 1929, '2027-05-05', '2027-06-19' from shipment limit 1`);
    await stage.given.clock({ to: "2027-05-05T14:30:00Z" });
    await stage.given.clock({ to: "2027-05-06T14:30:00Z" });
    expect(titles().filter((t) => t === "A claim can go to the mail")).toHaveLength(1);

    // On June 1 every town has to be looked up again.
    expect(titles()).not.toContain("Look up the sales tax");
    await stage.given.clock({ to: "2027-06-01T14:30:00Z" });
    await stage.given.clock({ to: "2027-06-02T14:30:00Z" });
    expect(titles().filter((t) => t === "Look up the sales tax")).toHaveLength(1);
    await stage.given.clock({ to: "2027-06-09T14:30:00Z" });
    expect(titles()).toContain("A claim runs out in ten days");
    await stage.given.clock({ to: "2027-06-27T14:30:00Z" });
    expect(rung()).toContainEqual({ title: "Sales tax: days are left", loud: true });
    await run(sql`update sales_tax_rate set checked_on = '2027-06-27'`);
    const before = titles().length;
    await stage.given.clock({ to: "2027-06-28T14:30:00Z" });
    expect(titles().filter((t) => t.startsWith("Sales tax"))).toHaveLength(1);
    expect(titles().length).toBe(before);
  });

  it("sees the line at which the law wants something else, and the holidays of next year", async () => {
    await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI, quantity: 4 }] });
    await run(sql`update sales_tax_rule set marketplace_from_cents = 10000 where region = 'IL'`);
    await run(sql`update sales_tax_rate set checked_on = '2028-01-01'`);
    await stage.given.clock({ to: "2027-05-01T14:30:00Z" });
    expect(titles()).toContain("Sales in Illinois come near the line");
    await stage.given.clock({ to: "2027-12-01T15:30:00Z" });
    await stage.given.clock({ to: "2027-12-02T15:30:00Z" });
    expect(titles().filter((t) => t === "Type in the holidays of the mail for 2028")).toHaveLength(1);
  });

  it("deletes what has reached its last day, and keeps what has not", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    const ask = stage.browser();
    const count = async (table: string, where = sql`true`) =>
      (await rows(sql<{ n: number }>`select count(*)::int as n from ${sql.table(table)} where ${where}`))[0]
        ?.n ?? 0;
    await ask.call(getRoaster, { params: { shop }, query: {} });
    await ask.call(joinWaitlist, {
      body: { about: "search_match", words: "gesha", market: "chicago", email: "lee@example.com" },
    });
    // A checkout that nobody finished, with the draft of its order.
    await stage.given.silent({ who: "payments", on: false });
    await stage.app
      .startCheckout({
        person: { userId: null, email: "gone@example.com" },
        cameFrom: {},
        lines: [
          {
            variantId:
              (
                await rows(sql<{ id: string }>`
                  select v.id from product_variant v join product p on p.id = v.product_id
                  where p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`)
              )[0]?.id ?? "",
            grind: "whole_bean",
            quantity: 1,
            from: "roast",
            saw: null,
          },
        ],
        shops: [],
        name: "Gone",
        address: null,
        insteadOf: null,
      })
      .catch(() => undefined);
    await run(sql`
      insert into listing_event (listing_id, market_id, kind, visitor_key, occurred_at)
      select l.id, l.market_id, 'view', k, '2026-02-10T18:00:00Z' from listing l, unnest(array['a','a','b']) k
      where l.slug = 'halsted-street-coffee'`);
    await run(sql`insert into trouble (what, at) values ('Stripe', '2027-04-15T14:00:00Z')`);
    await run(sql`insert into call_count (key, since, n) values ('codes:x', '2027-04-15T14:00:00Z', 3)`);
    const blue = sql`(select id from roastery where slug = ${shop})`;
    await run(sql`
      insert into receipt (roastery_id, file_key, came_by, keep_until, created_at)
      values (${blue}, 'private/old.jpg', 'photo', '2027-05-01', '2020-05-01'),
             (${blue}, 'private/new.jpg', 'photo', '2034-04-15', '2027-04-15')`);
    const receipts = await count("receipt");
    const drafts = await count("checkout", sql`status <> 'paid'`);

    await stage.given.clock({ to: "2027-04-16T10:00:00Z" });
    expect(await count("listing_event", sql`occurred_at < '2027-01-01'`)).toBe(0);
    expect(await rows(sql`select day, kind, people from listing_day`)).toEqual([
      { day: "2026-02-10", kind: "view", people: 2 },
    ]);
    expect(await count("checkout", sql`status <> 'paid'`)).toBe(drafts);
    expect(await count("trouble")).toBe(1);
    expect(await count("call_count", sql`key = 'codes:x'`)).toBe(1);
    expect(await count("receipt")).toBe(receipts);

    await stage.given.clock({ to: "2027-05-17T10:00:00Z" });
    expect(await count("checkout", sql`status <> 'paid'`)).toBe(0);
    expect(await stage.whoKnows("gone@example.com")).toEqual([]);
    expect(await count("orders", sql`status = 'draft'`)).toBe(0);
    expect(await count("trouble")).toBe(0);
    expect(await count("call_count")).toBe(0);
    expect(await count("receipt")).toBe(receipts - 1);
    expect(await count("outbox", sql`kind = 'remove_files' and payload ->> 'keys' = 'private/old.jpg'`)).toBe(
      1,
    );
    expect(await count("waitlist")).toBe(1);

    await stage.given.clock({ to: "2027-08-17T10:00:00Z" });
    expect(await count("message_sent", sql`created_at < '2027-05-01'`)).toBe(0);
    await stage.given.clock({ to: "2029-04-20T10:00:00Z" });
    expect(await count("waitlist")).toBe(0);

    // After seven years the amounts stay, and nobody knows anymore whose they were.
    const order = async () =>
      (
        await rows(sql<{ email: string | null; name: string | null; total: number }>`
          select k.email, o.pickup_name as name, o.total_cents as total
          from orders o left join customer k on k.id = o.customer_id where o.number = ${number}`)
      )[0];
    expect(await order()).toMatchObject({ email: "dana@example.com", name: "Dana Kim" });
    await stage.given.clock({ to: "2034-04-20T10:00:00Z" });
    expect(await order()).toMatchObject({ email: null, name: null });
    expect((await order())?.total).toBeGreaterThan(0);
  });

  it("wakes us when a company does not answer, a message is stuck or a job is silent", async () => {
    await run(
      sql`insert into trouble (what, at) select 'Stripe', '2027-04-15T14:15:00Z' from generate_series(1, 3)`,
    );
    await stage.given.clock({ to: "2027-04-15T14:17:00Z" });
    expect(titles()).toEqual([]);
    await run(sql`insert into trouble (what, at) values ('Stripe', '2027-04-15T14:18:00Z')`);
    await run(sql`
      insert into outbox (kind, payload, attempts, available_at, created_at)
      values ('refund', '{"about":{"refundId":"x"}}', 6, '2027-04-15T14:00:00Z', '2027-04-14T14:00:00Z')`);
    await run(sql`update job set failures = 4 where name = 'close_roasts'`);
    await run(sql`update job set due_at = '2027-04-16T14:00:00Z' where name = 'close_roasts'`);
    await stage.given.clock({ to: "2027-04-15T14:23:00Z" });
    await stage.given.clock({ to: "2027-04-15T14:30:00Z" });
    expect(rung()).toEqual(
      expect.arrayContaining([
        { title: "Stripe does not answer", loud: true },
        { title: "A message is stuck", loud: false },
        { title: "A job is silent", loud: false },
      ]),
    );
    expect(rung()).toHaveLength(3);
  });
});
