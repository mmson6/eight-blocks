import { getCosts, getReceipt, getSources, receiptIsNoCost } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Invoices that come by email (Web 17.3, docs/JOBS_AND_MESSAGES.md). Anybody can write to the address of a shop.

const params = { shop: "blue-door" };
const ANA = "ana@bluedoorroasters.example";

describe.skipIf(!adminUrl)("an invoice by email", () => {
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
  const waiting = async () => (await ana.call(getSources, { params })).costs.waiting;
  const receipts = () =>
    stage.world.db
      .selectFrom("receipt")
      .selectAll()
      .where("came_by", "=", "email")
      .orderBy("created_at")
      .execute();
  const news = (body: unknown, signature = "fake") =>
    stage.browser().raw({
      method: "POST",
      url: "/v1/shop/webhooks/mail",
      body,
      headers: { "svix-id": "msg_1", "svix-timestamp": "1807799999", "svix-signature": signature },
    });

  it("waits on the costs page with the name of whoever sent it", async () => {
    const { costsAddress } = await ana.call(getSources, { params });
    expect(costsAddress).toBe("blue-door@costs.eightblocks.example");
    await stage.given.letter({ to: costsAddress ?? "", papers: ["logo", "receipt", "sheet", "pdf"] });
    // The logo and the spreadsheet are no receipts.
    expect(await waiting()).toBe(2);
    const [first] = await receipts();
    expect(first?.keep_until).toBe("2034-03-23");
    const page = await ana.call(getReceipt, { params: { ...params, id: first?.id ?? "" } });
    expect(page).toMatchObject({
      cameBy: "email",
      from: "Midwest Green Importers",
      state: { is: "waiting" },
      cents: 14_860,
      match: { paidTo: "Roaster Parts Co." },
    });
    // It counts nowhere before somebody says yes.
    const { payments } = await ana.call(getCosts, { params, query: { month: "2027-03" } });
    expect(payments.filter((p) => p.paidTo === "Roaster Parts Co.")).toHaveLength(1);
    await ana.call(receiptIsNoCost, { params: { ...params, id: first?.id ?? "" } });
    expect(await waiting()).toBe(1);
  });

  it("is taken once, whoever tells us how often", async () => {
    const { id } = await stage.given.letter();
    await stage.given.letter({ id });
    expect(await news({ kind: "letter", id, to: ["blue-door@costs.eightblocks.example"] })).toMatchObject({
      statusCode: 200,
    });
    await stage.settle();
    expect(await receipts()).toHaveLength(1);
  });

  it("is taken only from the mail company, and only for a shop that is one", async () => {
    const { id } = await stage.given.letter({ to: "nobody@somewhere.example" });
    expect(
      (await news({ kind: "letter", id, to: ["blue-door@costs.eightblocks.example"] }, "wrong")).statusCode,
    ).toBe(403);
    expect((await news(null)).statusCode).toBe(200);
    for (const to of ["halsted-street-coffee", "no-such-shop", "'; drop table receipt; --"])
      await stage.given.letter({ to });
    expect(await receipts()).toEqual([]);
  });

  it("waits until the mail company answers, and stays with its picture when nobody can read it", async () => {
    stage.outside.receiptReader.silent = true;
    await stage.given.letter({ to: "Blue-Door+invoices@costs.eightblocks.example" });
    expect(await waiting()).toBe(1);
    const [row] = await receipts();
    expect(await ana.call(getReceipt, { params: { ...params, id: row?.id ?? "" } })).toMatchObject({
      wasRead: false,
    });
  });

  it("answers somebody of the team who forgot the paper, and never a stranger", async () => {
    await stage.given.letter({ from: "Ana Reyes <ana@bluedoorroasters.example>", papers: ["logo"] });
    await stage.given.letter({ from: "Ana Reyes <ana@bluedoorroasters.example>", papers: [] });
    expect((await stage.mailsTo(ANA)).filter((m) => m === "no_paper_in_it")).toHaveLength(1);
    const sent = stage.outside.mailbox.sent.length;
    await stage.given.letter({ papers: ["sheet"] });
    expect(stage.outside.mailbox.sent).toHaveLength(sent);
  });

  it("cannot fill a shop's desk", async () => {
    const ten = Array.from({ length: 12 }, () => "pdf" as const);
    for (let i = 0; i < 5; i++) await stage.given.letter({ papers: ten });
    // Ten from each letter, and forty in a day.
    expect(await receipts()).toHaveLength(40);
    await stage.given.clock({ days: 1, minutes: 5 });
    await stage.given.letter({ papers: ["pdf"] });
    expect(await receipts()).toHaveLength(41);
  }, 60_000);
});
