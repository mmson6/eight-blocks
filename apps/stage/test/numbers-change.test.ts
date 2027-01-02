import { readFileSync } from "node:fs";
import path from "node:path";
import {
  answerStep,
  attachReceipt,
  countGreen,
  deleteCost,
  deleteEvent,
  deleteRegularCost,
  getAhead,
  getArrived,
  getCash,
  getCost,
  getCosts,
  getGoal,
  getGreen,
  getGreenCount,
  getGreenOrder,
  getHow,
  getIncomeTax,
  getLot,
  getReceipt,
  getRegular,
  getRegularCosts,
  getRegulars,
  getRoastLog,
  getSalesTax,
  getScale,
  getSharedWeek,
  getSources,
  getWeek,
  getYear,
  greenArrived,
  greenOrdered,
  letUsLook,
  listReaders,
  noteBatch,
  paidIncomeTax,
  putAside,
  receiptIsNoCost,
  saveBuyer,
  saveCost,
  saveEvent,
  saveMonthNote,
  saveNumbersSetting,
  saveRegularCost,
  saveShopCosts,
  saveTypedWeek,
  saveWeekNote,
  setBalance,
  setBought,
  setGoal,
  shareNumbers,
  taxFiled,
  tryEvent,
  weighBatch,
  writeToRegular,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What an owner changes in a year of numbers (Web 15.3 to 17.8), and what follows from it on the other pages. Today is
// Thursday, April 15, 2027. Last week is April 5 to 11.

const params = { shop: "blue-door" };
const ANA = "ana@bluedoorroasters.example";
const JPG = readFileSync(path.resolve(import.meta.dirname, "../../../assets/demo/receipt.jpg"));

describe.skipIf(!adminUrl)("a year of numbers, changed", () => {
  let stage: StageForTest;
  let ana: Browser;
  beforeEach(async () => {
    stage = await startStage();
    await stage.given.business();
    ana = await stage.team("ana");
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const week = async (of?: string) => {
    const { page } = await ana.call(getWeek, { params, query: of ? { week: of } : {} });
    if (!page) throw new Error("There is no such week");
    return page;
  };
  const green = async (word: string) => {
    const lot = (await ana.call(getGreen, { params })).lots.find((l) => l.word === word);
    if (!lot) throw new Error(`No green coffee "${word}"`);
    return lot;
  };
  const receipt = async (b = ana) => {
    const answer = await b.send("/v1/roaster/blue-door/numbers/receipts", JPG, "image/jpeg");
    return { status: answer.statusCode, id: (answer.json() as { id: string }).id };
  };
  const cost = {
    id: null,
    paidOn: "2027-04-07",
    paidTo: "Grinder Repair Co.",
    category: "repairs",
    cents: 42_000,
    note: null,
    lastsYears: null,
    regularId: null,
    receiptId: null,
  } as const;

  it("counts a payment in the week in which it was paid, and forgets it again", async () => {
    const before = await week();
    const { id } = await ana.call(saveCost, { params, body: cost });
    const after = await week();
    expect(before.kept - after.kept).toBe(42_000);
    expect(after.oneOffs).toMatchObject([{ paidTo: "Grinder Repair Co.", cents: 42_000 }]);
    const april = await ana.call(getCosts, { params, query: { month: "2027-04" } });
    expect(april.payments.map((p) => p.paidTo)).toContain("Grinder Repair Co.");
    // A machine for $1,400 that lasts seven years costs a few dollars a week, and no week looks bad.
    await ana.call(saveCost, {
      params,
      body: { ...cost, id, category: "equipment", cents: 140_000, lastsYears: 7 },
    });
    const spread = await week();
    expect(before.kept - spread.kept).toBeGreaterThan(100);
    expect(before.kept - spread.kept).toBeLessThan(600);
    expect(await ana.call(getCost, { params: { ...params, id } })).toMatchObject({ lastsYears: 7 });
    await ana.call(deleteCost, { params: { ...params, id } });
    expect((await week()).kept).toBe(before.kept);
    expect((await ana.ask(getCost, { params: { ...params, id } })).status).toBe(404);
  });

  it("splits a loan into interest, which is a cost, and the rest, which is not", async () => {
    const before = await week();
    await ana.call(saveCost, {
      params,
      body: { ...cost, paidTo: "First Bank", category: "loan_payback", cents: 60_000, interestCents: 8_000 },
    });
    expect(before.kept - (await week()).kept).toBe(8_000);
    const tooMuch = await ana.ask(saveCost, {
      params,
      body: { ...cost, category: "loan_payback", cents: 100, interestCents: 200 },
    });
    expect([tooMuch.status, tooMuch.details]).toEqual([400, { field: "interest" }]);
  });

  it("keeps the weeks before when the rent goes up", async () => {
    const [last, { rows, weekCents }] = [await week(), await ana.call(getRegularCosts, { params })];
    const rent = rows.find((r) => r.name === "Rent");
    if (!rent) throw new Error("The sample has no rent");
    const save = (o: object) =>
      ana.ask(saveRegularCost, {
        params,
        body: {
          id: rent.id,
          name: "Rent",
          category: "rent",
          cents: 270_000,
          every: "month",
          nextOn: "2027-05-01",
          endedOn: null,
          ...o,
        },
      });
    expect((await save({})).status).toBe(200);
    expect((await week()).kept).toBe(last.kept);
    // One rent is on the list, not two. The new one stands beside it and counts from May on.
    const now = await ana.call(getRegularCosts, { params });
    expect(now.rows.filter((r) => r.name === "Rent")).toMatchObject([
      { cents: 240_000, followedBy: { from: "2027-05-01", cents: 270_000 } },
    ]);
    expect(now.weekCents).toBe(weekCents);
    const cash = await ana.call(getCash, { params });
    if (!cash.ready) throw new Error("There is no plan");
    expect(cash.now.items.filter((i) => i.label === "Rent").map((i) => [i.on, i.cents])).toEqual([
      ["2027-05-01", -270_000],
      ["2027-06-01", -270_000],
    ]);
    // The page of the set-up changes it from today on, too. Emptied, it ends. Last week stays as it was.
    const typed = (cents: number | null) =>
      ana.call(saveShopCosts, { params, body: { rows: [{ category: "wages", cents, every: "week" }] } });
    for (const cents of [90_000, null, 36_000]) {
      await typed(cents);
      expect((await week()).kept).toBe(last.kept);
    }
    // They move: the new place beside the old one, whose last day is known, is no cost of the weeks before.
    const place = { name: "Rent, new place", category: "rent", cents: 250_000, every: "month" } as const;
    await ana.call(saveRegularCost, {
      params,
      body: { ...place, id: null, nextOn: "2027-05-01", endedOn: null },
    });
    expect((await week()).kept).toBe(last.kept);
    // Something with payments ends, but is never gone.
    const gone = await ana.ask(deleteRegularCost, { params: { ...params, id: rent.id } });
    expect([gone.status, gone.code]).toEqual([409, "too_late"]);
    const { id } = await ana.call(saveRegularCost, {
      params,
      body: {
        id: null,
        name: "Alarm",
        category: "other",
        cents: 3_000,
        every: "month",
        nextOn: "2027-05-05",
        endedOn: null,
      },
    });
    expect((await ana.ask(deleteRegularCost, { params: { ...params, id } })).status).toBe(200);
  });

  it("reads a receipt, finds its payment, and keeps the picture behind a door", async () => {
    const sent = await receipt();
    expect(sent.status).toBe(200);
    const r = await ana.call(getReceipt, { params: { ...params, id: sent.id } });
    expect(r).toMatchObject({
      state: { is: "waiting" },
      wasRead: true,
      paidTo: "Roaster Parts Co.",
      cents: 14_860,
      match: { paidTo: "Roaster Parts Co.", cents: 14_860 },
    });
    expect(r.url).toMatch(/\/files\/private\//);
    const attach = () =>
      ana.ask(attachReceipt, { params: { ...params, id: sent.id }, body: { costId: r.match?.id ?? "" } });
    expect((await attach()).status).toBe(200);
    expect((await attach()).status).toBe(409);
    expect(await ana.call(getReceipt, { params: { ...params, id: sent.id } })).toMatchObject({
      state: { is: "used", of: { paidTo: "Roaster Parts Co." } },
      match: null,
    });
    // Staff cannot open it, and cannot send one.
    const jamie = await stage.team("jamie");
    expect((await jamie.ask(getReceipt, { params: { ...params, id: sent.id } })).status).toBe(403);
    expect((await receipt(jamie)).status).toBe(403);

    // Nobody can read it: the picture stays, and somebody types the rest.
    await stage.given.receipt({});
    const dark = await receipt();
    expect(await ana.call(getReceipt, { params: { ...params, id: dark.id } })).toMatchObject({
      wasRead: false,
    });
    const { id } = await ana.call(saveCost, { params, body: { ...cost, receiptId: dark.id } });
    expect(await ana.call(getCost, { params: { ...params, id } })).toMatchObject({ receiptId: dark.id });
    const other = await receipt();
    await ana.call(receiptIsNoCost, { params: { ...params, id: other.id } });
    expect((await ana.call(getSources, { params })).costs.waiting).toBe(0);
  });

  it("never takes euros on a paper for dollars", async () => {
    // The repair of March cost $148.60, and this paper says 148.60 of something else.
    await stage.given.receipt({
      paidTo: "Importatori Verdi",
      paidOn: "2027-03-09",
      cents: 14_860,
      currency: "EUR",
      green: [{ name: "Guji Hambela", pounds: 132, centsPerLb: 690 }],
    });
    const { id } = await receipt();
    const r = await ana.call(getReceipt, { params: { ...params, id } });
    expect(r).toMatchObject({
      wasRead: true,
      cents: null,
      orCents: null,
      foreign: { currency: "EUR", amount: 14_860 },
      match: null,
      green: [{ pounds: 132, centsPerLb: null }],
    });
    const { waiting } = await ana.call(getCosts, { params, query: {} });
    expect(waiting.find((w) => w.id === id)).toMatchObject({ from: "Importatori Verdi", cents: null });
    await ana.call(receiptIsNoCost, { params: { ...params, id } });
  });

  it("orders green, waits for it, puts it on the shelf, and the bags cost what it cost", async () => {
    const guji = await green("Guji");
    expect(guji).toMatchObject({ onHandLb: 92, orderBy: "2027-04-19", bags: 3 });
    const order = await ana.call(getGreenOrder, { params, query: { lot: guji.id } });
    expect(JSON.stringify(order)).toContain("Ethiopia Guji Hambela");
    await ana.call(greenOrdered, {
      params,
      body: { lines: [{ lotId: guji.id, bags: 3 }], arrives: "2027-04-30" },
    });
    const page = await ana.call(getGreen, { params });
    expect(page.waiting).toMatchObject([{ pounds: 198 }]);
    // 198 lb more last for seven weeks. The next order for it is far away.
    const next = page.orders.find((o) => o.lines.some((l) => l.word === "Guji"));
    expect((next?.by ?? "2027-12-31") > "2027-05-20").toBe(true);
    expect(page.title).not.toContain("Guji");
    const { lots } = await ana.call(getArrived, { params });
    const waits = lots.find((l) => l.id === guji.id)?.waits;
    expect(waits).toMatchObject({ pounds: 198 });

    // It came for $7.80 a pound, and $39.60 of freight on 198 lb: that is 20 cents more.
    const arrived = await ana.call(greenArrived, {
      params,
      body: {
        purchaseId: waits?.id ?? null,
        lotId: guji.id,
        supplierId: guji.id ? (lots.find((l) => l.id === guji.id)?.supplierId ?? null) : null,
        pounds: 198,
        centsPerLb: 780,
        deliveryCents: 3_960,
        on: "2027-04-15",
        code: "LF-2290",
        receiptId: null,
        paid: true,
      },
    });
    expect(arrived.centsPerLb).toBe(800);
    expect(await green("Guji")).toMatchObject({ onHandLb: 290 });
    expect((await ana.call(getGreen, { params })).waiting).toEqual([]);
    const april = await ana.call(getCosts, { params, query: { month: "2027-04" } });
    expect(april.payments).toContainEqual(expect.objectContaining({ category: "green", cents: 158_400 }));
    // The invoice is no cost of the week: its beans count with each bag that is sold.
    const lot = await ana.call(getLot, { params: { ...params, id: guji.id } });
    expect(JSON.stringify(lot)).toContain("LF-2290");
  });

  it("lets staff count and weigh, and tells the owner of a batch that lost too much", async () => {
    const jamie = await stage.team("jamie");
    const guji = await green("Guji");
    const { lots } = await jamie.call(getGreenCount, { params });
    expect(lots.map((l) => l.booksLb)).not.toContain(92);
    await jamie.call(countGreen, { params, body: { counts: [{ lotId: guji.id, pounds: 80 }] } });
    expect(await green("Guji")).toMatchObject({ onHandLb: 80, countedOn: "2027-04-15" });

    const scale = await jamie.call(getScale, { params });
    const house = scale.coffees.find((c) => c.name === "House Espresso");
    if (!house) throw new Error("House is not on the scale today");
    const weigh = (greenLb: number, roastedLb: number, number: number) =>
      jamie.ask(weighBatch, {
        params,
        body: { coffeeId: house.id, roastId: null, number, greenLb, roastedLb, note: null },
      });
    expect((await weigh(10, 11, 7)).status).toBe(400);
    const good = await weigh(20, 16.4, 7);
    expect([good.status, good.body.tooMuch]).toEqual([200, false]);
    const burnt = await weigh(20, 14, 8);
    expect(burnt.body).toMatchObject({ lossBps: 3000, tooMuch: true });
    await jamie.call(noteBatch, {
      params: { ...params, id: burnt.body.id },
      body: { note: "The drum stood still for a minute" },
    });
    expect(await stage.mailsTo(ANA)).toContain("batch_lost");
    const { batches } = await ana.call(getRoastLog, { params, query: {} });
    expect(batches.slice(0, 2).map((b) => b.lossBps)).toContain(3000);
  });

  it("files the sales tax once, and the sheet stays as it was filed", async () => {
    const sheet = async (query: { from?: string } = {}) => {
      const page = await ana.call(getSalesTax, { params, query });
      if (!page.ready) throw new Error("There is no sheet");
      return page;
    };
    const ready = await sheet();
    expect(ready).toMatchObject({ from: "2027-01-01", until: "2027-03-31", dueOn: "2027-04-20" });
    const { toPay } = ready.sheet;
    const file = (o: object = {}) =>
      ana.ask(taxFiled, {
        params,
        body: {
          from: "2027-01-01",
          filedOn: "2027-04-15",
          paidCents: toPay,
          confirmation: "0-111-222-333",
          ...o,
        },
      });
    expect((await file({ filedOn: "2027-03-30" })).status).toBe(400);
    expect((await file({ from: "2027-04-01" })).status).toBe(400);
    expect((await file()).body).toEqual({ next: "2027-07-20" });
    const cash = await ana.call(getCash, { params });
    if (!cash.ready) throw new Error("There is no plan");
    expect(cash.now.items.filter((i) => i.kind === "sales_tax").map((i) => i.on)).not.toContain("2027-04-20");
    const april = await ana.call(getCosts, { params, query: { month: "2027-04" } });
    expect(april.payments).toContainEqual(expect.objectContaining({ category: "sales_tax", cents: toPay }));
    // Whoever changes a rent later changes no sheet that is with the state.
    const { id } = await ana.call(saveBuyer, {
      params,
      body: {
        id: null,
        name: "Fulton Office",
        email: null,
        sellsItOn: false,
        certificate: "missing",
        certificateFrom: null,
      },
    });
    await ana.call(setBought, { params: { ...params, id }, body: { period: "2027-01-01", cents: 99_900 } });
    const after = await sheet({ from: "2027-01-01" });
    expect(after.sheet).toEqual(ready.sheet);
    expect(after.filed).toMatchObject({ on: "2027-04-15", confirmation: "0-111-222-333" });
    expect(after.filed?.since).toBeNull();
    // A week of March that somebody types later is not on it, and the page says so: mugs for $300, at 10.5%. Also once the state wants the form
    // every month, and the return keeps its own days.
    await ana.call(saveTypedWeek, {
      params: { ...params, week: "2027-03-22" },
      body: { places: {}, goods: 30_000, sure: true },
    });
    await ana.call(saveNumbersSetting, { params, body: { salesTaxEvery: "month" } });
    expect(await sheet({ from: "2027-01-01" })).toMatchObject({
      until: "2027-03-31",
      // With what the office drank.
      filed: { since: { sold: 30_000, tax: 4_700 } },
    });
    expect(await sheet()).toMatchObject({
      from: "2027-01-01",
      until: "2027-03-31",
      next: { until: "2027-04-30" },
    });
  });

  it("puts tax aside, and pays one part of the year once", async () => {
    await ana.call(saveNumbersSetting, { params, body: { incomeTaxBps: 2500 } });
    const before = await ana.call(getIncomeTax, { params });
    await ana.call(putAside, { params, body: { cents: 25_200 } });
    const after = await ana.call(getIncomeTax, { params });
    expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));
    const due = after.parts.find((p) => p.isNext)?.dueOn ?? "";
    const pay = () =>
      ana.ask(paidIncomeTax, { params, body: { dueOn: due, cents: 180_000, on: "2027-04-15" } });
    expect((await pay()).status).toBe(200);
    expect((await pay()).status).toBe(409);
    // It is theirs, not the shop's: no week shows it.
    expect((await week()).oneOffs).toEqual([]);
  });

  it("plans with what only the shop knows, and shows the effect before it is saved", async () => {
    const market = {
      from: "2027-05-08",
      until: null,
      again: "once",
      extraBags: 60,
      coffeeId: null,
    } as const;
    const { effect } = await ana.call(tryEvent, { params, body: market });
    expect(effect).not.toBeNull();
    const before = await ana.call(getAhead, { params });
    expect(JSON.stringify(before)).not.toContain("Spring market");
    const { id } = await ana.call(saveEvent, {
      params,
      body: { ...market, id: null, name: "Spring market" },
    });
    const during = await ana.call(getAhead, { params });
    expect(JSON.stringify(during)).toContain("Spring market");
    await ana.call(deleteEvent, { params: { ...params, id } });
    expect(await ana.call(getAhead, { params })).toEqual(before);
  });

  it("knows the bank, a goal, notes, and what somebody has done already", async () => {
    await ana.call(setBalance, { params, body: { cents: 990_000 } });
    const cash = await ana.call(getCash, { params });
    expect(cash).toMatchObject({
      ready: true,
      balance: { cents: 990_000, on: "2027-04-15", by: "Ana Reyes" },
    });
    await ana.call(setGoal, { params, body: { goal: { cents: 130_000, by: "2027-12-31" } } });
    expect(await ana.call(getGoal, { params })).toMatchObject({ goal: { cents: 130_000 } });
    await ana.call(setGoal, { params, body: { goal: null } });
    expect((await ana.call(getGoal, { params })).goal).toBeNull();

    const w = await week();
    const [step] = w.steps;
    if (!step) throw new Error("There is nothing to do");
    const { kind, about } = step;
    await ana.call(answerStep, { params, body: { kind, about, answer: "done" } });
    const after = await week();
    expect(after.steps.map((s) => s.about)).not.toContain(about);
    expect(after.answered.map((s) => s.about)).toContain(about);
    await ana.call(answerStep, { params, body: { kind, about, answer: null } });
    expect((await week()).steps.map((s) => s.about)).toContain(about);

    await ana.call(saveWeekNote, {
      params,
      body: { id: null, on: "2027-04-10", about: "weather", body: "Snow in April", everyYear: false },
    });
    expect((await week()).notes.map((n) => n.body)).toContain("Snow in April");
    await ana.call(saveMonthNote, {
      params: { ...params, month: "2027-03" },
      body: { wentWell: "Two new cafés", toChange: null },
    });
    expect((await ana.call(getYear, { params, query: {} })).year).toBe(2026);
  });

  it("sends a link to somebody who may read it, and no amount", async () => {
    const { people } = await ana.call(listReaders, { params });
    const mia = people.find((p) => p.name === "Mia Okafor");
    await ana.call(shareNumbers, { params, body: { what: "week", key: "2027-04-05", to: mia?.id ?? "" } });
    const mails = await stage.given.mails({ to: "mia@bluedoorroasters.example" });
    const mail = mails.find((m) => m.template === "look_at_this");
    expect(mail?.text).toContain("Ana");
    expect(`${mail?.subject} ${mail?.text}`).not.toMatch(/\$\s?\d/);
    const jamie = await stage.team("jamie");
    expect((await jamie.call(getSharedWeek, { params })).page).toBeNull();
    expect(
      (await ana.ask(shareNumbers, { params, body: { what: "week", key: "2027-04-05", to: "nobody" } }))
        .status,
    ).toBe(404);
  });

  it("writes to a quiet regular once, and only if they allowed it", async () => {
    const { quiet } = await ana.call(getRegulars, { params });
    const yes = quiet.find((q) => q.mayWrite);
    const no = quiet.find((q) => !q.mayWrite);
    if (!yes) throw new Error("Nobody in the sample allows a message");
    const look = await ana.call(getRegular, { params: { ...params, person: yes.person } });
    expect(look).toMatchObject({ mayWrite: true, me: "Ana" });
    const write = (person: string) =>
      ana.ask(writeToRegular, {
        params: { ...params, person },
        body: { body: "We have not seen you for a while. House is roasted on Tuesday.", withUsual: true },
      });
    const sent = stage.outside.mailbox.sent.length;
    expect((await write(yes.person)).status).toBe(200);
    const mail = stage.outside.mailbox.sent.at(-1);
    expect(stage.outside.mailbox.sent.length).toBe(sent + 1);
    expect(mail?.text).toContain("We have not seen you for a while.");
    expect(mail?.text).toContain("Stop these emails");
    expect((await write(yes.person)).status).toBeGreaterThanOrEqual(400);
    if (no) expect((await write(no.person)).status).toBeGreaterThanOrEqual(400);
    expect(stage.outside.mailbox.sent.length).toBe(sent + 1);
  });

  it("lets one of us look until tonight, and says so to every owner", async () => {
    const jamie = await stage.team("jamie");
    const mia = await stage.team("mia");
    expect((await jamie.ask(letUsLook, { params, body: { yes: true } })).status).toBe(403);
    expect((await mia.ask(letUsLook, { params, body: { yes: true } })).status).toBe(403);
    const { until } = await ana.call(letUsLook, { params, body: { yes: true } });
    // Nine in the evening in Chicago.
    expect(until).toBe("2027-04-16T02:00:00.000Z");
    expect(await stage.mailsTo(ANA)).toContain("you_let_us_look");
    expect((await ana.call(letUsLook, { params, body: { yes: false } })).until).toBeNull();
    expect((await ana.call(getSources, { params })).letInUntil).toBeNull();
  });

  it("answers the same press twice with one payment", async () => {
    const key = "the-same-press-twice";
    const a = await ana.ask(saveCost, { params, body: cost }, key);
    expect(a.status).toBe(200);
    const b = await ana.ask(saveCost, { params, body: cost }, key);
    expect(b.body).toEqual(a.body);
    const how = await ana.call(getHow, { params, query: {} });
    expect(how.oneOffs).toBe(42_000);
  });
});
