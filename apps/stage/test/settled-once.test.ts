import {
  answerChoice,
  cancelOrder,
  chooseAfterStop,
  fromShelf,
  getMyStop,
  getOrder,
  getOurProblem,
  handOver,
  lookAtBatch,
  lookAtProblem,
  type ProblemKind,
  pathOf,
  reopenOurStop,
  reportProblem,
  sendPhoto,
  setReadyBags,
  stopBatch,
  tellAboutStop,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Whoever has got something for a bag, money or a new one, gets nothing more for it (docs/PROBLEMS.md, part 3), whatever else happens to
// the order it was in. Today is Thursday, April 15, 2027, 9:12 in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const MARCALA = "blue-door/honduras-marcala";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const TARRAZU = "cedar-and-sons/costa-rica-tarrazu";
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe.skipIf(!adminUrl)("a bag is settled once", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const page = (browser: Browser, number: string) => browser.call(getOrder, { params: { number } });
  const report = async (
    b: Browser,
    number: string,
    kind: ProblemKind,
    more: Partial<Parameters<typeof b.call<typeof reportProblem>>[1]["body"]> = {},
  ) => {
    const answer = await b.call(reportProblem, { params: { number }, body: { kind, ...more } });
    await stage.settle();
    return answer;
  };
  const itemOf = async (b: Browser, number: string, name: string) =>
    (await page(b, number)).items.find((i) => i.name.includes(name))?.id ?? "";
  const photo = async (b: Browser, number: string) => {
    const answer = await b.send(pathOf(sendPhoto, { params: { number } }), PIXEL, "image/png");
    return (answer.json() as { id: string }).id;
  };
  /** Money that went back for this payment, the first first. */
  const given = async (number: string) =>
    (
      await sql<{ coffee: number; shipping: number; amount: number }>`
        select f.coffee_cents as coffee, f.shipping_cents as shipping, f.amount_cents as amount
        from refund f join orders o on o.id = f.order_id
        where o.checkout_id = (select checkout_id from orders where number = ${number}) order by f.created_at`.execute(
        stage.world.db,
      )
    ).rows;
  const stop = (coffee: string, roastedOn: string, kind: "quality" | "safety") => {
    const [shop = "", slug = ""] = coffee.split("/");
    return stage.given.stopBatch({ shop, coffee: slug, roastedOn, kind, message: "It is not right." });
  };

  it("one coffee comes again, and then the box with the other one is lost: money for the other one only", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK }, { coffee: TARRAZU }],
      ship: ["cedar-and-sons"],
    });
    const { money } = await page(browser, number);
    await stage.given.until({ number, status: "shipped" });
    const { stopId } = await stop(PINK, "2027-04-16", "quality");
    await browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "new_bag" } });
    const again = (await page(browser, number)).newBags[0]?.number ?? "";

    await stage.given.box({ number, what: "late", expectedOn: "2027-04-21" });
    await stage.given.clock({ to: "2027-04-23T15:00:00Z" });
    const { choice } = await page(browser, number);
    expect(choice).toMatchObject({ kind: "late" });
    await browser.call(answerChoice, { params: { number }, body: { option: "refund" } });
    await stage.settle();
    // One box still comes to them, and the postage was for one.
    expect(await given(number)).toMatchObject([{ coffee: 2200, shipping: 0, amount: choice?.refundCents }]);
    expect((await page(browser, number)).status).toBe("refunded");
    expect((await page(browser, again)).status).toBe("scheduled");

    // The new bag is bad, too. Now nothing of it was good, and everything they paid is back.
    await stage.given.until({ number: again, status: "delivered" });
    const { next } = await report(browser, again, "burnt_or_stale", { wants: "refund" });
    expect(next).toBe("person");
    await stage.given.weDecide({ number: again, does: "refund", pays: "roastery" });
    const all = await given(number);
    expect(all[1]).toMatchObject({ coffee: 2100, shipping: money.shippingCents });
    expect(all.reduce((n, r) => n + r.amount, 0)).toBe(money.totalCents);
    // It says so on its own page, and is over.
    expect(await page(browser, again)).toMatchObject({
      status: "refunded",
      refunds: [{ amountCents: all[1]?.amount }],
    });
  });

  it("one coffee comes again, and everything else, too: each bag once", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: PINK, quantity: 2 }, { coffee: TARRAZU }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "delivered" });
    const item = await itemOf(browser, number, "Pink");
    await report(browser, number, "wrong_grind", {
      item,
      bags: 1,
      wants: "new_bag",
      photos: [await photo(browser, number)],
    });
    const [one] = (await page(browser, number)).newBags;
    expect((await page(browser, one?.number ?? "")).items).toMatchObject([{ quantity: 1 }]);
    // Now the box itself was not theirs.
    await stage.given.clock({ minutes: 5 });
    await report(browser, number, "not_here", { wants: "new_bag", answers: { looked: "yes" } });
    await stage.given.weDecide({ number, does: "new_bag", pays: "platform" });
    const [, two] = (await page(browser, number)).newBags;
    const { items } = await page(browser, two?.number ?? "");
    expect(items.map((i) => [i.name, i.quantity]).sort()).toEqual([
      ["Colombia Pink Bourbon", 1],
      ["Costa Rica Tarrazú", 1],
    ]);
  });

  it("a bag that came again is reported for something else: a person looks, and no rule gives a second one", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI, quantity: 2 }] });
    await stage.given.until({ number, status: "handed_over" });
    const wants = "new_bag" as const;
    expect((await report(browser, number, "missing_bag", { bags: 1, wants })).next).toBe("solved");
    const look = await browser.call(lookAtProblem, { params: { number }, query: { kind: "torn_bag" } });
    // One of the two came again, so there is only money for the other one.
    expect(look.refunds).toEqual([look.refunds[0], look.refunds[0]]);
    const photos = [await photo(browser, number)];
    expect((await report(browser, number, "torn_bag", { bags: 2, wants, photos })).next).toBe("person");
    expect((await page(browser, number)).newBags).toHaveLength(1);

    const lee = await stage.customer("Lee Park");
    const { number: single } = await stage.given.order({ email: lee.email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number: single, status: "handed_over" });
    await report(lee.browser, single, "missing_bag", { wants });
    const again = await lee.browser.call(lookAtProblem, {
      params: { number: single },
      query: { kind: "torn_bag" },
    });
    expect(again.refunds).toEqual([0]);
    expect(again.personAnswersBy).not.toBeNull();
    expect((await report(lee.browser, single, "burnt_or_stale", { wants: "refund" })).next).toBe("person");
    expect(await given(single)).toEqual([]);
  });

  it("their money for a bag is back, and then its roast is stopped: no second time, and a warning if nobody should drink it", async () => {
    // Dana has two coffees. Lee had one bag, and all of the money is back.
    const people = [];
    for (const [name, lines] of [
      ["Dana Kim", [{ coffee: GUJI }, { coffee: MARCALA }]],
      ["Lee Park", [{ coffee: GUJI }]],
    ] as const) {
      const c = await stage.customer(name);
      people.push({ ...c, ...(await stage.given.order({ email: c.email, lines })) });
    }
    const [dana, lee] = people;
    if (!dana || !lee) throw new Error("Nobody ordered");
    for (const { browser, number } of people) {
      await stage.given.until({ number, status: "handed_over" });
      const item = await itemOf(browser, number, "Guji");
      const { next } = await report(browser, number, "burnt_or_stale", { item, wants: "refund" });
      expect(next).toBe("solved");
    }
    expect((await page(lee.browser, lee.number)).status).toBe("refunded");

    // It only tastes wrong: there is nothing they could choose, so we do not write.
    expect((await stop(GUJI, "2027-04-20", "quality")).people).toBe(0);
    expect(await stage.mailsTo(dana.email)).not.toContain("batch_not_right");

    const { stopId, people: warned } = await stop(GUJI, "2027-04-20", "safety");
    expect(warned).toBe(2);
    for (const c of people) {
      const letter = (await stage.given.mails({ to: c.email })).find((m) => m.template === "do_not_drink");
      expect(letter?.text).toContain("You have had it back already");
      expect(letter?.text).not.toContain("new bag");
      const mine = await c.browser.call(getMyStop, { params: { number: c.number, id: stopId } });
      expect(mine.choice).toBe("had_money");
      const no = await c.browser.ask(chooseAfterStop, {
        params: { number: c.number, id: stopId },
        body: { option: "refund" },
      });
      expect(no.code).toBe("too_late");
    }
    await stage.given.clock({ days: 3 });
    expect(await given(dana.number)).toHaveLength(1);
    expect(await given(lee.number)).toHaveLength(1);
  });

  it("they report a bag while they could still choose: its money goes back once, and the page says so", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }, { coffee: MARCALA }] });
    await stage.given.until({ number, status: "handed_over" });
    const { stopId } = await stop(GUJI, "2027-04-20", "quality");
    const mine = () => browser.call(getMyStop, { params: { number, id: stopId } });
    expect(await mine()).toMatchObject({ choice: null, refundCents: (await mine()).refundCents });
    const item = await itemOf(browser, number, "Guji");
    await report(browser, number, "burnt_or_stale", { item, wants: "refund" });
    expect((await mine()).choice).toBe("had_money");
    // Seven days later nobody has chosen, and nothing goes back once more.
    await stage.given.clock({ days: 9 });
    expect(await given(number)).toHaveLength(1);
    expect((await mine()).choice).toBe("had_money");
  });

  it("they felt ill after one of two bags: that one is paid back at once, and the other one with everybody else’s", async () => {
    const { email, browser } = await stage.customer();
    // The shop still has both. Somebody can have forgotten to press, or it is a mistake: nobody asks when it is about health.
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: GUJI, quantity: 2 }],
      ship: ["blue-door"],
    });
    await stage.given.until({ number, status: "roasted" });
    const item = await itemOf(browser, number, "Guji");
    const { reportId } = await report(browser, number, "felt_ill", { item, bags: 1, phone: "7735550118" });
    expect(await given(number)).toHaveLength(1);

    // Once one of us has written to everybody, she reads it as well: she still has a bag of it with nothing for it.
    const jamie = await stage.us("jamie");
    const { stops } = await jamie.call(getOurProblem, { params: { id: reportId } });
    await jamie.call(tellAboutStop, {
      params: { id: stops[0]?.id ?? "" },
      body: { message: "Somebody felt ill after this coffee." },
    });
    await stage.settle();
    expect(await page(browser, number)).toMatchObject({ status: "roasted", stops: [{ choice: null }] });
    expect(await stage.mailsTo(email)).toContain("do_not_drink");

    // She says nothing, and the next day the money for the other one goes back, too. Nothing is left that anybody waits for.
    await stage.given.clock({ to: "2027-04-21T13:05:00Z" });
    const { status, money } = await page(browser, number);
    expect(status).toBe("refunded");
    const back = await given(number);
    expect(back).toHaveLength(2);
    expect(back.reduce((n, r) => n + r.amount, 0)).toBe(money.totalCents);
  });

  it("the money for a stopped roast stands on the page after it went back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    const { stopId } = await stop(GUJI, "2027-04-20", "quality");
    const mine = () => browser.call(getMyStop, { params: { number, id: stopId } });
    const { refundCents } = await mine();
    expect(refundCents).toBe((await page(browser, number)).money.totalCents);
    await browser.call(chooseAfterStop, { params: { number, id: stopId }, body: { option: "refund" } });
    expect(await mine()).toMatchObject({ choice: "refund", refundCents });
  });

  it("the shop forgot to press, and the bag in their hands is wrong: with the new bag the first order is over", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    const photos = [await photo(browser, number)];
    const { next } = await report(browser, number, "wrong_grind", { wants: "new_bag", photos });
    expect(next).toBe("solved");
    expect(await page(browser, number)).toMatchObject({ status: "fulfilled", newBags: [{}] });
    const before = (await stage.mailsTo(email)).length;
    await stage.given.clock({ days: 5 });
    // Nobody waits for a bag that is at home already.
    const later = (await stage.mailsTo(email)).slice(before);
    expect(later.filter((m) => ["ready", "still_waiting", "last_day", "not_ready"].includes(m))).toEqual([]);
  });

  it("the shop forgot to press, and they do not like it: with the money the order is over, and the shop is paid", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    const { next } = await report(browser, number, "not_my_taste", {
      wants: "refund",
      answers: { off: "too_sour", tip: "tried" },
    });
    expect(next).toBe("solved");
    expect(await page(browser, number)).toMatchObject({ status: "fulfilled" });
    const before = (await stage.mailsTo(email)).length;
    await stage.given.clock({ days: 5 });
    const later = (await stage.mailsTo(email)).slice(before);
    expect(later.filter((m) => ["still_waiting", "last_day", "not_ready"].includes(m))).toEqual([]);
    expect((await stage.books(number)).roastery_payable).toBeLessThan(0);
  });

  it("a new bag that never leaves the shop is over when its money goes back", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    await report(browser, number, "missing_bag", { wants: "new_bag" });
    const instead = (await page(browser, number)).newBags[0]?.number ?? "";
    await stage.world.run(sql`
      update product_variant v set ready_quantity = 2, ready_roasted_on = '2027-04-20' from product p
      where p.id = v.product_id and p.slug = 'ethiopia-guji-hambela' and v.size_label = '12 oz'`);
    const jamie = await stage.team("jamie");
    await jamie.call(fromShelf, { params: { shop: "blue-door", number: instead } });
    const { stopId, people } = await stop(GUJI, "2027-04-20", "quality");
    // The first bag was missing and has come again, so only the new one is left to choose for.
    expect(people).toBe(1);
    await browser.call(chooseAfterStop, {
      params: { number: instead, id: stopId },
      body: { option: "refund" },
    });
    await stage.settle();
    expect((await page(browser, instead)).status).toBe("refunded");
    const before = (await stage.mailsTo(email)).length;
    await stage.given.clock({ days: 12 });
    // Nobody tells them that a bag waits for them. What comes is news of the shop they follow.
    const later = (await stage.mailsTo(email)).slice(before);
    expect(later.filter((m) => m !== "roast_day")).toEqual([]);
    const paid = (await page(browser, number)).money.totalCents;
    expect((await given(number)).reduce((n, r) => n + r.amount, 0)).toBe(paid);
  });

  it("nobody can buy a bag of a stopped roast, whoever puts it back on the shelf", async () => {
    const shop = "blue-door";
    const ready = async () =>
      (
        await sql<{ name: string; bags: number }>`
          select p.name, v.ready_quantity as bags from product_variant v join product p on p.id = v.product_id
          where v.ready_roasted_on = '2027-04-13' and p.name in ('Honduras Marcala', 'Two from the hills') order by 1`.execute(
          stage.world.db,
        )
      ).rows.map((r) => r.bags);
    // A set with this coffee stands on the shelf as well.
    const aSetLine = await stage.given.aSet();
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: MARCALA }] });
    const lee = await stage.customer("Lee Park");
    const { number: aSet } = await stage.given.order({
      email: lee.email,
      lines: [aSetLine],
    });
    expect(await ready()).toEqual([3, 2]);

    const { stopId, people } = await stop(MARCALA, "2027-04-13", "quality");
    expect(people).toBe(2);
    expect(await ready()).toEqual([0, 0]);
    // They do not wait for the new bag, and cancel.
    await browser.call(cancelOrder, { params: { number } });
    expect(await ready()).toEqual([0, 0]);

    const jamie = await stage.team("jamie");
    const { id: size } = await stage.world.db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .select("v.id")
      .where("p.slug", "=", "honduras-marcala")
      .where("v.size_label", "=", "12 oz")
      .executeTakeFirstOrThrow();
    const put = (roastedOn: string) =>
      jamie.ask(setReadyBags, { params: { shop }, body: { size, bags: 2, roastedOn } });
    expect(await put("2027-04-13")).toMatchObject({ status: 400, details: { why: "stopped" } });
    expect((await put("2027-04-14")).status).toBe(200);

    // The set of somebody else stays in the shop, too.
    const no = await jamie.ask(handOver, {
      params: { shop, number: aSet },
      body: { proof: "name", idSeen: true, code: null, at: null },
    });
    expect(no).toMatchObject({ status: 409, details: { why: "batch_stopped" } });
    const { got } = await lee.browser.call(chooseAfterStop, {
      params: { number: aSet, id: stopId },
      body: { option: "refund" },
    });
    expect(got).toBe("refund");
  });

  it("somebody feels ill after a set: each coffee in it stops, for everybody who has one, until we know which it was", async () => {
    const shop = "blue-door";
    const aSet = await stage.given.aSet();
    const buys = async (name: string, line: { coffee: string; size?: string }) => {
      const c = await stage.customer(name);
      const { number } = await stage.given.order({ email: c.email, name, lines: [line] });
      return { ...c, number };
    };
    const dana = await buys("Dana Kim", aSet);
    const lee = await buys("Lee Park", aSet);
    const maya = await buys("Maya Reed", { coffee: MARCALA });
    await stage.given.handOver({ number: dana.number });

    // On the page of the shop a set is no roast, and nobody can stop it as one.
    const ana = await stage.team("ana");
    const { roasts } = await ana.call(lookAtBatch, { params: { shop }, query: {} });
    expect(roasts.map((r) => r.coffee)).toContain("Honduras Marcala");
    expect(roasts.map((r) => r.coffee)).not.toContain("Two from the hills");
    const { rows } = await sql<{ id: string }>`
      select id from product where slug = 'two-from-the-hills'`.execute(stage.world.db);
    const asOne = { product: rows[0]?.id ?? "", roastedOn: "2027-04-13", message: "It is not right." };
    expect((await ana.ask(stopBatch, { params: { shop }, body: { ...asOne, kind: "quality" } })).status).toBe(
      404,
    );

    const { reportId } = await report(dana.browser, dana.number, "felt_ill", { phone: "7735550118" });

    // Nobody knows yet which of the two it was. A single bag of either would be as bad.
    const jamie = await stage.us("jamie");
    const { stops } = await jamie.call(getOurProblem, { params: { id: reportId } });
    expect(stops.map((s) => s.coffee)).toEqual(["Ethiopia Guji Hambela", "Honduras Marcala"]);
    const { rows: shelf } = await sql`
      select 1 from product_variant where ready_roasted_on = '2027-04-13' and ready_quantity > 0
        and product_id in (select id from product where slug in ('honduras-marcala', 'two-from-the-hills'))`.execute(
      stage.world.db,
    );
    expect(shelf).toEqual([]);

    // She says which it was. The other one goes back on sale, and nobody hears of it.
    const [guji, marcala] = stops;
    await jamie.call(reopenOurStop, {
      params: { id: guji?.id ?? "" },
      body: { because: "It was the other one" },
    });
    await jamie.call(tellAboutStop, {
      params: { id: marcala?.id ?? "" },
      body: { message: "Somebody felt ill after this coffee." },
    });
    const warned = async (email: string) =>
      (await stage.mailsTo(email)).filter((m) => m === "do_not_drink" || m === "false_alarm");
    expect(await warned(lee.email)).toEqual(["do_not_drink"]);
    expect(await warned(maya.email)).toEqual(["do_not_drink"]);

    // Whoever says nothing has the money back the next day: the set as well as the single bag.
    await stage.given.clock({ to: "2027-04-16T13:05:00Z" });
    for (const c of [lee, maya]) {
      expect((await page(c.browser, c.number)).status).toBe("refunded");
      expect(await given(c.number)).toHaveLength(1);
    }
  });
});
