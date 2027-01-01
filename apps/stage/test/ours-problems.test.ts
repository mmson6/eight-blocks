import {
  acceptDispute,
  answerDispute,
  boxClaimAnswered,
  boxClaimSent,
  closeOurStop,
  decideReport,
  disagreeWithProblem,
  getOrder,
  getOurProblem,
  getOurQuality,
  getOurStop,
  getShopProblem,
  getShopStop,
  getToday,
  listDisputes,
  listLostBoxes,
  listOurProblems,
  lookAtHandRefund,
  noteCall,
  putDisputeOn,
  reopenBatch,
  reopenOurStop,
  reportProblem,
  settleDisagreement,
  stopForReport,
  tellAboutStop,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Our own pages, problems: what the rule left to us, both sides of a shop that disagrees, banks, a roast that nobody should
// drink, and boxes the mail lost (Web 10.5, 10.6, 10.24, 10.25, 10.27).

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";

describe.skipIf(!adminUrl)("our own pages, problems", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const log = async () =>
    (await stage.world.db.selectFrom("audit_log").select(["action", "after"]).orderBy("id").execute()).map(
      (l) => [l.action, l.after],
    );
  /** What this shop got from its orders so far, by our books, whether it was paid out or not. */
  const owed = async (shop: string) => {
    const { rows } = await sql<{ cents: number }>`
      select -sum(p.amount_cents)::int as cents from posting p join account a on a.id = p.account_id
      join roastery r on r.id = a.roastery_id join journal_entry j on j.id = p.journal_entry_id
      where a.code = 'roastery_payable' and j.kind <> 'payout' and r.slug = ${shop}`.execute(stage.world.db);
    return rows[0]?.cents ?? 0;
  };
  const pickedUp = async (email: string, coffee: string, quantity = 1) => {
    const order = await stage.given.order({ email, name: "Rae Lind", lines: [{ coffee, quantity }] });
    await stage.given.until({ number: order.number, status: "handed_over" });
    return order;
  };

  it("shows what the rule left to us, and why, and does what one of us decides", async () => {
    const { number } = await pickedUp("rae@example.com", PINK, 2);
    await stage.given.report({
      number,
      kind: "missing_bag",
      wants: "refund",
      bags: 2,
      note: "Only a receipt",
    });
    const jamie = await stage.us("jamie");
    const page = await jamie.call(listOurProblems, { query: {} });
    expect(page).toMatchObject({
      open: 1,
      disputes: 0,
      rules: { autoUpToCents: 2500, personFromReports: 3 },
    });
    expect(page.problems).toMatchObject([
      { kind: "missing_bag", number, nth: 1, wants: "refund", state: { is: "with_us" }, pays: "roastery" },
    ]);
    const params = { id: page.problems[0]?.id ?? "" };
    const one = await jamie.call(getOurProblem, { params });
    expect(one).toMatchObject({
      why: "above_limit",
      first: { note: "Only a receipt" },
      coffee: { name: "Colombia Pink Bourbon" },
      customer: { name: "Rae Lind", orders: 1, last90: 1 },
      could: { pays: "roastery", canBeShop: true },
      decided: null,
    });
    expect(one.could.refundCents).toBe(one.customer.spentCents);
    expect(one.could.newBag?.roastOn).toBeDefined();
    // A no without a word would be rude.
    expect((await jamie.ask(decideReport, { params, body: { does: "no", pays: "platform" } })).status).toBe(
      400,
    );
    // The page does not offer coffee for a question about the card, and neither does the server.
    const { reportId: aboutTheCard } = await stage.given.report({
      number,
      kind: "charged_twice",
      note: "Twice!",
    });
    const nonsense = await jamie.ask(decideReport, {
      params: { id: aboutTheCard },
      body: { does: "new_bag", pays: "platform" },
    });
    expect(nonsense.code).toBe("invalid_request");
    const decide = () => jamie.ask(decideReport, { params, body: { does: "refund", pays: "roastery" } });
    expect((await decide()).status).toBe(200);
    expect((await decide()).code).toBe("changed_meanwhile");
    expect(await stage.mailsTo("rae@example.com")).toContain("refund");
    expect(await jamie.call(getOurProblem, { params })).toMatchObject({
      state: { is: "solved", given: "refund" },
      decided: {
        by: "jamie@eightblocks.example",
        pays: "roastery",
        cents: one.could.refundCents,
      },
    });
    expect((await jamie.call(listOurProblems, { query: { show: "closed" } })).problems).toHaveLength(1);
    expect(await log()).toEqual([
      ["report_decided", { does: "refund", kind: "missing_bag", pays: "roastery" }],
    ]);
  });

  it("mold in one of two bags: its money went back at once, so after the call only the answer is left", async () => {
    const { email, browser } = await stage.customer("Rae Lind");
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI, quantity: 2 }] });
    await stage.given.until({ number, status: "handed_over" });
    const { reportId } = await browser.call(reportProblem, {
      params: { number },
      body: {
        kind: "bad_smell_or_mold",
        bags: 1,
        note: "It smells of mold.",
        phone: "(773) 555-0118",
        photos: [],
        answers: { ill: "no" },
      },
    });
    const jamie = await stage.us("jamie");
    const params = { id: reportId };
    const { state, could } = await jamie.call(getOurProblem, { params });
    expect(state.is).toBe("we_call");
    expect(could).toMatchObject({ refundCents: null, newBag: null });
    expect(could.givenCents).toBeGreaterThan(0);
    // A "no" as well: "We cannot refund this one" would be wrong now.
    for (const does of ["refund", "new_bag", "no"] as const)
      expect(
        (
          await jamie.ask(decideReport, {
            params,
            body: { does, pays: "roastery", answer: "We looked at it." },
          })
        ).details.why,
      ).toBe("given_already");
    await jamie.call(decideReport, {
      params,
      body: { does: "answered", pays: "roastery", answer: "We have called you. Please throw it away." },
    });
    await stage.settle();
    expect(await jamie.call(getOurProblem, { params })).toMatchObject({
      state: { is: "solved", given: "refund" },
      decided: { cents: could.givenCents },
    });
    expect((await browser.call(getOrder, { params: { number } })).refunds).toHaveLength(1);
  });

  it("never charges a shop for taste, whatever one of us presses", async () => {
    const first = await pickedUp("rae@example.com", PINK);
    const taste = (number: string) =>
      stage.given.report({
        number,
        kind: "not_my_taste",
        wants: "refund",
        answers: { off: "too_light", tip: "tried" },
      });
    await taste(first.number);
    const second = await pickedUp("rae@example.com", PINK);
    const owes = await owed("cedar-and-sons");
    // The rule says no the second time. The customer asks once more, so a person looks.
    const { reportId } = await taste(second.number);
    await stage.world.run(
      sql`update problem_report set status = 'second_look', second_look_at = ${stage.outside.clock.now()},
          second_note = 'It is really flat' where id = ${reportId}`,
    );
    const mike = await stage.us();
    const one = await mike.call(getOurProblem, { params: { id: reportId } });
    expect(one).toMatchObject({
      why: "asked_again",
      second: { note: "It is really flat" },
      earlier: [{ kind: "not_my_taste", with: "refund" }],
      could: { pays: "platform", canBeShop: false, newBag: null },
    });
    await mike.call(decideReport, {
      params: { id: reportId },
      body: { does: "refund", pays: "roastery", answer: "Just this once." },
    });
    expect((await mike.call(getOurProblem, { params: { id: reportId } })).decided?.pays).toBe("platform");
    expect(await owed("cedar-and-sons")).toBe(owes);
  });

  it("reads both sides: a shop that was right gets back what a new bag and its label took", async () => {
    const { number } = await stage.given.order({
      email: "rae@example.com",
      name: "Rae Lind",
      ship: ["cedar-and-sons"],
      lines: [{ coffee: PINK }],
    });
    await stage.given.until({ number, status: "delivered" });
    const before = await owed("cedar-and-sons");
    const { reportId } = await stage.given.report({ number, kind: "missing_bag", wants: "new_bag" });
    // The commission of the first bag came back to it, and it pays the bag and the label.
    const bag = `${number}-B`;
    expect((await owed("cedar-and-sons")) - before).toBe(420);
    await stage.given.until({ number: bag, status: "shipped" });
    const after = await owed("cedar-and-sons");
    expect(after - before).toBeLessThan(420);

    const theo = await stage.team("theo");
    const at = { shop: "cedar-and-sons", id: reportId };
    await theo.call(disagreeWithProblem, { params: at, body: { note: "We packed two. Here is our list." } });
    const jamie = await stage.us("jamie");
    const [line] = (await jamie.call(listOurProblems, { query: {} })).problems;
    expect(line).toMatchObject({ id: reportId, state: { is: "disagreed" }, pays: "roastery" });
    const { backCents } = await jamie.call(settleDisagreement, {
      params: { id: reportId },
      body: { shopWasRight: true, text: "The list shows both bags." },
    });
    // As if we had bought the bag from it at once: its full price, no commission, and a label from us.
    expect((await owed("cedar-and-sons")) - before).toBe(2100);
    expect(backCents).toBe(2100 - (after - before));
    const again = await jamie.ask(settleDisagreement, {
      params: { id: reportId },
      body: { shopWasRight: false, text: "No, wait." },
    });
    expect(again.code).toBe("changed_meanwhile");
    expect(await theo.call(getShopProblem, { params: at })).toMatchObject({
      pays: "platform",
      settledText: "The list shows both bags.",
    });
    const mail = (await stage.given.mails({ to: "theo@cedarandsons.example" })).find(
      (m) => m.template === "both_sides_read",
    );
    expect(mail?.text).toContain("Rae keeps the new bag either way");
    expect(mail?.text).toContain(`$${(backCents / 100).toFixed(2)} goes back to you`);
    expect((await jamie.call(getOurProblem, { params: { id: reportId } })).disagreement).toMatchObject({
      note: "We packed two. Here is our list.",
      settled: { shopWasRight: true, backCents },
    });
  });

  it("reads both sides: a new bag that we had bought was wrong, too, and then it was not", async () => {
    const { number } = await stage.given.order({
      email: "rae@example.com",
      name: "Rae Lind",
      ship: ["cedar-and-sons"],
      lines: [{ coffee: PINK }],
    });
    await stage.given.until({ number, status: "delivered" });
    // No box was at the door, so the mail is at fault, and we buy another bag from the shop.
    await stage.given.report({ number, kind: "not_here", wants: "new_bag", answers: { looked: "yes" } });
    const bag = `${number}-B`;
    await stage.given.until({ number: bag, status: "delivered" });
    const before = await owed("cedar-and-sons");
    const { reportId } = await stage.given.report({ number: bag, kind: "missing_bag", wants: "refund" });
    await stage.given.weDecide({ number: bag, does: "refund", pays: "roastery" });
    expect(before - (await owed("cedar-and-sons"))).toBeGreaterThanOrEqual(2100);
    const theo = await stage.team("theo");
    const at = { shop: "cedar-and-sons", id: reportId };
    await theo.call(disagreeWithProblem, {
      params: at,
      body: { note: "It was in the box. Here is our list." },
    });
    const jamie = await stage.us("jamie");
    const body = { shopWasRight: true, text: "The list shows it." };
    await jamie.call(settleDisagreement, { params: { id: reportId }, body });
    expect(await owed("cedar-and-sons")).toBe(before);
  });

  it("reads both sides: money that went back, and a shop that was wrong", async () => {
    const [right, wrong] = [await pickedUp("rae@example.com", PINK), await pickedUp("lee@example.com", PINK)];
    const before = await owed("cedar-and-sons");
    const jamie = await stage.us("jamie");
    const theo = await stage.team("theo");
    const settle = async (number: string, shopWasRight: boolean) => {
      const { reportId } = await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
      const params = { shop: "cedar-and-sons", id: reportId };
      await theo.call(disagreeWithProblem, { params, body: { note: "It was in the bag." } });
      return jamie.call(settleDisagreement, {
        params: { id: reportId },
        body: { shopWasRight, text: "We looked at the photo." },
      });
    };
    expect((await settle(right.number, true)).backCents).toBeGreaterThan(1500);
    expect(await owed("cedar-and-sons")).toBe(before);
    expect((await settle(wrong.number, false)).backCents).toBe(0);
    expect(await owed("cedar-and-sons")).toBeLessThan(before - 1500);
  });

  it("answers a bank once, with words that one of us has read, and puts a lost one where it belongs", async () => {
    const { number } = await pickedUp("rae@example.com", GUJI);
    const { id: stripeId } = await stage.given.dispute({ number });
    let jamie = await stage.us("jamie");
    const list = async () => (await jamie.call(listDisputes, {})).disputes;
    const [weak] = await list();
    // A name at the counter, and the email with "Not you?" went out a minute ago.
    expect(weak).toMatchObject({
      number: number.replace(/-[A-Z]$/, ""),
      state: { is: "open", answerBy: expect.any(String) },
      strength: "weak",
      cents: 1933,
      costs: { accept: 3433, win: 1500, lose: 4933 },
      orders: [{ handedOver: { how: "name" }, saidNotMe: false, bags: [expect.stringContaining("Guji")] }],
    });
    await stage.given.clock({ days: 1, minutes: 5 });
    // A day later the passkey is asked again.
    jamie = await stage.us("jamie");
    const [d] = await list();
    expect(d?.strength).toBe("fair");
    const params = { id: d?.id ?? "" };

    // The bank has this money. By hand it would go back twice.
    const twice = await jamie.ask(lookAtHandRefund, { params: { number }, body: { why: "other" } });
    expect(twice.code).toBe("with_the_bank");
    // And no rule gives it to them, whatever they tell us about the bag.
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    expect((await jamie.call(listOurProblems, { query: {} })).problems).toMatchObject([{ number }]);

    const text = "Rae Lind picked the coffee up herself on April 21. We told her by email.";
    await jamie.call(answerDispute, { params, body: { text } });
    await stage.settle();
    expect(stage.outside.payments.proofs).toMatchObject([
      { disputeId: stripeId, proof: { text, customerEmail: "rae@example.com", shipped: null } },
    ]);
    expect((await list())[0]).toMatchObject({ state: { is: "sent" }, answered: { text } });
    expect((await jamie.ask(answerDispute, { params, body: { text } })).code).toBe("changed_meanwhile");
    expect((await jamie.ask(acceptDispute, { params })).code).toBe("changed_meanwhile");
    const cost = (body: Parameters<typeof jamie.ask<typeof putDisputeOn>>[1]["body"]) =>
      jamie.ask(putDisputeOn, { params, body });
    expect((await cost({ on: "platform" })).code).toBe("too_late");

    stage.outside.payments.bankDecides(stripeId, "lost");
    await stage.settle();
    const before = await owed("blue-door");
    expect(
      (await cost({ on: "roastery", order: number, because: "They gave it to a stranger" })).status,
    ).toBe(200);
    // The sale is undone: the shop gives back what it got for it.
    expect(before - (await owed("blue-door"))).toBe(1674);
    expect((await list())[0]).toMatchObject({ state: { is: "lost", carriedBy: "roastery" } });
    expect((await cost({ on: "platform" })).code).toBe("changed_meanwhile");
    expect((await log()).map(([what]) => what)).toEqual(["dispute_answered", "dispute_cost"]);
  });

  it("accepts a loss, and then the bank gets no answer", async () => {
    const { number } = await pickedUp("rae@example.com", GUJI);
    await stage.given.dispute({ number });
    const mike = await stage.us();
    const [d] = (await mike.call(listDisputes, {})).disputes;
    await mike.call(acceptDispute, { params: { id: d?.id ?? "" } });
    await stage.settle();
    expect(stage.outside.payments.proofs).toEqual([]);
    expect((await mike.call(listDisputes, {})).disputes[0]).toMatchObject({
      state: { is: "lost" },
      answered: { by: "mike@eightblocks.example", text: null },
    });
    // Nobody is reminded of what is settled.
    await stage.given.clock({ days: 6 });
    expect((await stage.given.alarms()).filter((a) => a.key.includes("dispute"))).toHaveLength(1);
  });

  it("one of us takes a roast off sale, and everybody in the shop reads what to do now", async () => {
    const { number } = await pickedUp("rae@example.com", GUJI, 2);
    await stage.given.report({
      number,
      kind: "torn_bag",
      note: "Both bags were open, and one smelled of soap",
    });
    const mike = await stage.us();
    const [open] = (await mike.call(listOurProblems, { query: {} })).problems;
    const message = "Something is wrong with the bags of this roast. You get new coffee or your money back.";
    await mike.call(stopForReport, { params: { id: open?.id ?? "" }, body: { kind: "quality", message } });
    await stage.settle();
    for (const to of ["ana@bluedoorroasters.example", "jamie@bluedoorroasters.example"]) {
      const letter = (await stage.given.mails({ to })).find((m) => m.template === "do_not_hand_over");
      expect(letter?.subject).toBe("Take the April 20 Guji Hambela off the shelf now");
      expect(letter?.text).toContain(message);
      expect(letter?.text).not.toContain("Nobody should drink it");
    }
    const ana = await stage.team("ana");
    const { stops } = await ana.call(getToday, { params: { shop: "blue-door" } });
    expect(stops.map((s) => [s.kind, s.coffee])).toEqual([["quality", "Ethiopia Guji Hambela"]]);
    // Fine again: nobody looks for bags anymore.
    await ana.call(reopenBatch, { params: { shop: "blue-door", id: stops[0]?.id ?? "" } });
    expect((await ana.call(getToday, { params: { shop: "blue-door" } })).stops).toEqual([]);
  });

  it("a roast that nobody should drink: calls, the email, and the end of it", async () => {
    // Two people with bags of one roast.
    const order = (email: string, name: string) =>
      stage.given.order({ email, name, lines: [{ coffee: GUJI }] });
    const [rae, lee] = [
      await order("rae@example.com", "Rae Lind"),
      await order("lee@example.com", "Lee Park"),
    ];
    for (const { number } of [rae, lee]) await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({
      number: rae.number,
      kind: "foreign_object",
      note: "A small piece of metal",
      phone: "+13125550142",
    });
    const jamie = await stage.us("jamie");
    const page = await jamie.call(listOurProblems, { query: {} });
    expect(page.problems[0]).toMatchObject({ kind: "foreign_object", state: { is: "we_call" } });
    expect(page.stops.map((s) => [s.kind, s.isTold, s.people])).toEqual([["safety", false, 2]]);
    const params = { id: page.stops[0]?.id ?? "" };
    const see = () => jamie.call(getOurStop, { params });
    expect(await see()).toMatchObject({
      coffee: "Ethiopia Guji Hambela",
      stoppedBy: "rule",
      toldAt: null,
      reports: [{ note: "A small piece of metal", isOpen: true }],
      people: 2,
      bags: 2,
    });
    // The shop reads why, and never the word that the rule wrote down.
    const ana = await stage.team("ana");
    const atShop = () => ana.call(getShopStop, { params: { shop: "blue-door", ...params } });
    expect(await atShop()).toMatchObject({ message: null, reason: "something_in_it", toldAt: null });
    // Nobody closes what people have not heard of.
    const close = () => jamie.ask(closeOurStop, { params, body: { cause: "A screw of the grinder" } });
    expect((await close()).code).toBe("too_late");
    const report = (await see()).reports[0]?.id ?? null;
    await jamie.call(noteCall, { params, body: { who: "customer", report } });
    await jamie.call(noteCall, { params, body: { who: "shop" } });
    await jamie.call(tellAboutStop, {
      params,
      body: { message: "A small piece of metal was in one bag. Please do not drink it." },
    });
    expect(await stage.mailsTo("lee@example.com")).toContain("do_not_drink");
    expect(await atShop()).toMatchObject({
      message: "A small piece of metal was in one bag. Please do not drink it.",
      reason: null,
    });
    const twice = await jamie.ask(tellAboutStop, { params, body: { message: "Once more" } });
    expect(twice.code).toBe("changed_meanwhile");
    await jamie.call(noteCall, { params, body: { who: "authority" } });
    await jamie.call(noteCall, { params, body: { who: "authority" } });
    expect((await close()).status).toBe(200);
    expect(await see()).toMatchObject({
      closed: { cause: "A screw of the grinder" },
      done: [
        { what: "called", who: "customer", by: "Jamie Cole" },
        { what: "called", who: "shop" },
        { what: "batch_told" },
        { what: "called", who: "authority" },
        { what: "batch_closed" },
      ],
    });
    expect((await jamie.call(listOurProblems, { query: {} })).stops).toEqual([]);
  });

  it("a stop that was a mistake is taken back, with a reason", async () => {
    const { number } = await pickedUp("rae@example.com", GUJI);
    await stage.given.report({
      number,
      kind: "foreign_object",
      note: "It was a piece of the tin tie",
      phone: "+13125550142",
    });
    const jamie = await stage.us("jamie");
    const [stop] = (await jamie.call(listOurProblems, { query: {} })).stops;
    const params = { id: stop?.id ?? "" };
    await jamie.call(reopenOurStop, { params, body: { because: "It came from the bag itself" } });
    expect((await jamie.call(getOurStop, { params })).reopenedAt).not.toBeNull();
    const tell = await jamie.ask(tellAboutStop, { params, body: { message: "Do not drink it" } });
    expect(tell.code).toBe("too_late");
  });

  it("a box the mail lost: what to send them, from which day, and what they paid", async () => {
    const { number } = await stage.given.order({
      email: "rae@example.com",
      name: "Rae Lind",
      ship: ["cedar-and-sons"],
      lines: [{ coffee: PINK }],
    });
    await stage.given.until({ number, status: "shipped" });
    await stage.given.clock({ days: 7 });
    await stage.given.report({ number, kind: "late", wants: "refund" });
    let jamie = await stage.us("jamie");
    const list = () => jamie.call(listLostBoxes, {});
    const [box] = (await list()).boxes;
    expect(box).toMatchObject({ number, kind: "lost", worthCents: 2650, claimed: null });
    expect(box?.proof.bags).toEqual([expect.stringContaining("Pink Bourbon")]);
    const params = { id: box?.id ?? "" };
    expect((await jamie.ask(boxClaimSent, { params })).code).toBe("too_late");
    await stage.given.clock({ days: 9 });
    jamie = await stage.us("jamie");
    expect((await jamie.call(listOurProblems, { query: {} })).boxes).toBe(1);
    await jamie.call(boxClaimSent, { params });
    expect((await jamie.ask(boxClaimSent, { params })).code).toBe("changed_meanwhile");
    await jamie.call(boxClaimAnswered, { params, body: { paidCents: 2650 } });
    expect(await list()).toMatchObject({ toGetBackCents: 0, boxes: [{ answer: { paidCents: 2650 } }] });
    const { rows } = await sql<{ cents: number }>`
      select sum(p.amount_cents)::int as cents from posting p join account a on a.id = p.account_id
      where a.code = 'carrier_claims'`.execute(stage.world.db);
    expect(rows[0]?.cents).toBe(-2650);
    expect((await jamie.call(getOurQuality, {})).paid.carrier).toBe(2650);
  });

  it("the whole picture: how often, what, and who paid", async () => {
    const ordered = (who: string, coffee: string) =>
      stage.given.order({
        email: `${who}@example.com`,
        name: "Rae Lind",
        lines: [{ coffee, quantity: 1 }],
      });
    const [missing, light] = [await ordered("rae", PINK), await ordered("lee", GUJI)];
    const fine = [await ordered("a", PINK), await ordered("b", PINK), await ordered("c", PINK)];
    // All of them are ordered first, so the days until their roast go by once and not five times.
    for (const { number } of [missing, light, ...fine])
      await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({ number: missing.number, kind: "missing_bag", wants: "refund" });
    await stage.given.report({
      number: light.number,
      kind: "not_my_taste",
      wants: "refund",
      answers: { off: "too_light", tip: "tried" },
    });
    await stage.given.clock({ days: 1 });
    const jamie = await stage.us("jamie");
    const q = await jamie.call(getOurQuality, {});
    expect(q).toMatchObject({ orders: 5, problems: 2, byItself: 2, firstAnswerMinutes: null });
    expect(q.kinds.map((k) => k.kind).sort()).toEqual(["missing_bag", "not_my_taste"]);
    expect(q.paid).toMatchObject({
      problems: 2,
      usMostly: ["not_my_taste"],
      shopsMostly: ["missing_bag"],
      planBps: 150,
    });
    expect(q.shops.find((s) => s.slug === "cedar-and-sons")).toMatchObject({
      orders: 4,
      problems: 1,
      mostly: "missing_bag",
      tasteRefunds: 0,
    });
  });
});
