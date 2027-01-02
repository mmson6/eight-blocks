import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  acceptInvite,
  answerAccessRequest,
  cancelHandOver,
  changePerson,
  claimForPerson,
  confirmHandOver,
  deleteInvite,
  getAccessRequest,
  getAgreement,
  getBank,
  getClaim,
  getPayouts,
  getPayoutYear,
  getRoast,
  getTeam,
  getToday,
  getWork,
  handOverRoastery,
  invitePerson,
  invitePersonAgain,
  listShopCoffees,
  lookAtInvite,
  openBankForm,
  pathOf,
  removePerson,
  saveBusiness,
  savePageOfShop,
  sendClaimPaper,
  setAlerts,
  setExtra,
  signAgreement,
  startClaim,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// Who works at a shop, who may come in, and handing it over (Web 9.4, 9.7, 6.15, 6.22), over HTTP and on a real database.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const params = { shop };
const ANA = "ana@bluedoorroasters.example";
const MIA = "mia@bluedoorroasters.example";
const JAMIE = "jamie@bluedoorroasters.example";
const photo = () => readFile(path.resolve(import.meta.dirname, "../../../assets/demo/counter.jpg"));

describe.skipIf(!adminUrl)("the team of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const as = async (email: string, name?: string): Promise<Browser> => {
    const { person } = await stage.given.signedIn({ email, ...(name ? { name } : {}) });
    return stage.browser().signIn(person);
  };
  /** The link behind the button of the newest email with this template. */
  const linkIn = async (to: string, template: string): Promise<string> => {
    const mail = (await stage.given.mails({ to })).find((m) => m.template === template);
    const link = /\/join\/([^"\s]+)/.exec(mail?.html ?? "")?.[1];
    if (!link) throw new Error(`No ${template} for ${to}`);
    return decodeURIComponent(link);
  };

  it("shows everybody themselves, and only an owner the others", async () => {
    const ana = await (await as(ANA)).call(getTeam, { params });
    expect(ana.people.map((p) => [p.name, p.role, p.me])).toEqual([
      ["Ana Reyes", "owner", true],
      ["Mia Okafor", "manager", false],
      ["Jamie Ruiz", "staff", false],
    ]);
    const jamie = await (await as(JAMIE)).call(getTeam, { params });
    expect(jamie.people.map((p) => p.name)).toEqual(["Jamie Ruiz"]);
    expect(jamie.invites).toEqual([]);
    expect((await stage.browser().ask(getTeam, { params })).status).toBe(401);
    expect((await (await as("theo@cedarandsons.example")).ask(getTeam, { params })).status).toBe(404);
  });

  it("invites by email, and the link opens only for that address", async () => {
    const ana = await as(ANA);
    const sam = "sam@example.com";
    await ana.call(invitePerson, { params, body: { email: " Sam@Example.com ", role: "staff" } });
    const link = await linkIn(sam, "team_invite");
    expect(await stage.browser().call(lookAtInvite, { params: { link } })).toEqual({
      kind: "invite",
      shop: { slug: shop, name: "Blue Door Roasters" },
      email: sam,
      role: "staff",
      by: "Ana Reyes",
      state: "open",
      mayAsk: false,
    });
    // Nobody can write such a link, and one that was passed on opens nothing.
    expect((await stage.browser().ask(lookAtInvite, { params: { link: `${link}x` } })).status).toBe(404);
    expect((await stage.browser().ask(acceptInvite, { params: { link }, body: {} })).status).toBe(401);
    const other = await (await as("other@example.com")).ask(acceptInvite, { params: { link }, body: {} });
    expect([other.code, other.details]).toEqual(["not_yours", { why: "other_email", email: sam }]);

    const him = await as(sam, "");
    expect((await him.ask(getToday, { params })).status).toBe(404);
    expect(await him.call(acceptInvite, { params: { link }, body: { name: "Sam Okafor" } })).toEqual({
      slug: shop,
    });
    await him.call(getToday, { params });
    // A second press leads to the same place.
    expect(await him.call(acceptInvite, { params: { link }, body: {} })).toEqual({ slug: shop });
    const team = await ana.call(getTeam, { params });
    expect(team.people.at(-1)).toMatchObject({ name: "Sam Okafor", role: "staff", since: "2027-04-15" });
    expect(team.invites).toEqual([]);
    expect(await stage.mailsTo(ANA)).toContain("joined_the_team");
    expect(await stage.mailsTo(MIA)).not.toContain("joined_the_team");
  });

  it("sends a new link, and the old one stops", async () => {
    const ana = await as(ANA);
    const { id } = await ana.call(invitePerson, {
      params,
      body: { email: "sam@example.com", role: "manager" },
    });
    const old = await linkIn("sam@example.com", "team_invite");
    const again = await ana.call(invitePersonAgain, { params: { ...params, id } });
    expect(again.id).not.toBe(id);
    const link = await linkIn("sam@example.com", "team_invite");
    expect((await stage.browser().call(lookAtInvite, { params: { link: old } })).state).toBe("ended");
    expect((await stage.browser().call(lookAtInvite, { params: { link } })).state).toBe("open");
    expect((await ana.call(getTeam, { params })).invites).toMatchObject([
      { email: "sam@example.com", role: "manager" },
    ]);

    // After a week it is over, and one that was taken back too.
    const sam = await as("sam@example.com");
    await stage.given.clock({ days: 7, minutes: 1 });
    expect((await sam.ask(acceptInvite, { params: { link }, body: {} })).code).toBe("code_ended");
    const third = await ana.call(invitePerson, { params, body: { email: "sam@example.com", role: "staff" } });
    const newest = await linkIn("sam@example.com", "team_invite");
    await ana.call(deleteInvite, { params: { ...params, id: third.id } });
    expect((await sam.ask(acceptInvite, { params: { link: newest }, body: {} })).code).toBe("code_ended");
    expect((await ana.ask(invitePerson, { params, body: { email: MIA, role: "staff" } })).details).toEqual({
      why: "on_the_team",
    });
  });

  it("takes the newest one back, too, and counts every invite of a day", async () => {
    const ana = await as(ANA);
    const body = { email: "sam@example.com", role: "staff" as const };
    const { id } = await ana.call(invitePerson, { params, body });
    await ana.call(invitePersonAgain, { params: { ...params, id } });
    const link = await linkIn("sam@example.com", "team_invite");
    // She pressed before the page knew the new one.
    await ana.call(deleteInvite, { params: { ...params, id } });
    expect((await ana.call(getTeam, { params })).invites).toEqual([]);
    expect((await stage.browser().call(lookAtInvite, { params: { link } })).state).toBe("ended");

    // Two are sent. Taking one back does not make room for another stranger.
    for (let n = 3; n <= 20; n++) {
      const next = await ana.call(invitePerson, { params, body: { ...body, email: `x${n}@example.com` } });
      await ana.call(deleteInvite, { params: { ...params, id: next.id } });
    }
    expect((await ana.ask(invitePerson, { params, body })).code).toBe("too_often");
    await stage.given.clock({ days: 1, minutes: 1 });
    await ana.call(invitePerson, { params, body });
  });

  it("only an owner changes who may do what, and one owner always stays", async () => {
    const ana = await as(ANA);
    const mia = await as(MIA);
    const { people } = await ana.call(getTeam, { params });
    const id = (name: string) => people.find((p) => p.name.startsWith(name))?.id ?? "";
    expect(
      (await mia.ask(invitePerson, { params, body: { email: "x@example.com", role: "staff" } })).status,
    ).toBe(403);
    expect(
      (await mia.ask(changePerson, { params: { ...params, person: id("Jamie") }, body: { role: "owner" } }))
        .status,
    ).toBe(403);
    expect((await ana.ask(removePerson, { params: { ...params, person: id("Ana") } })).details).toEqual({
      why: "last_owner",
    });
    expect(
      (await ana.ask(changePerson, { params: { ...params, person: id("Ana") }, body: { role: "staff" } }))
        .details,
    ).toEqual({ why: "last_owner" });

    await ana.call(changePerson, { params: { ...params, person: id("Mia") }, body: { role: "owner" } });
    await ana.call(changePerson, { params: { ...params, person: id("Ana") }, body: { role: "staff" } });
    expect((await ana.ask(removePerson, { params: { ...params, person: id("Jamie") } })).status).toBe(403);

    // Out at once, with the page still open.
    const jamie = await as(JAMIE);
    await jamie.call(getToday, { params });
    await mia.call(removePerson, { params: { ...params, person: id("Jamie") } });
    expect((await jamie.ask(getToday, { params })).status).toBe(404);
  });

  it("everybody chooses what they hear, and one email per order or one a day, never both", async () => {
    const mia = await as(MIA);
    await mia.call(setAlerts, { params, body: { alerts: { new_order_each: true, problem: false } } });
    expect((await mia.call(getTeam, { params })).alerts).toMatchObject({
      new_order_each: true,
      new_orders_daily: false,
      problem: false,
      pickup_waiting: true,
    });
    await mia.call(setAlerts, { params, body: { alerts: { new_orders_daily: true } } });
    expect((await mia.call(getTeam, { params })).alerts).toMatchObject({
      new_order_each: false,
      new_orders_daily: true,
    });
    // Nobody else heard of it.
    expect((await (await as(ANA)).call(getTeam, { params })).alerts.problem).toBe(true);
  });

  it("changes hands: both say yes, the old owner is paid, and the new one signs and connects a bank", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    const ana = await as(ANA);
    const lee = "lee@example.com";
    expect((await (await as(MIA)).ask(handOverRoastery, { params, body: { email: lee } })).status).toBe(403);
    expect((await ana.ask(handOverRoastery, { params, body: { email: ANA } })).details).toEqual({
      why: "yourself",
    });
    await ana.call(handOverRoastery, { params, body: { email: lee } });
    expect(await stage.mailsTo(ANA)).toContain("hand_over_asked");
    expect(await stage.mailsTo(lee)).toEqual([]);
    expect((await ana.call(getTeam, { params })).handOver).toMatchObject({
      to: lee,
      confirmed: false,
      mine: true,
    });

    await ana.call(confirmHandOver, { params });
    const link = await linkIn(lee, "new_owner_invite");
    expect(await stage.browser().call(lookAtInvite, { params: { link } })).toMatchObject({
      kind: "handover",
      role: "owner",
    });
    const newOwner = await as(lee, "Lee Park");
    await newOwner.call(acceptInvite, { params: { link }, body: {} });
    await stage.settle();

    expect((await ana.ask(getTeam, { params })).status).toBe(404);
    expect((await newOwner.call(getTeam, { params })).people.map((p) => [p.name, p.role])).toEqual([
      ["Lee Park", "owner"],
      ["Mia Okafor", "manager"],
      ["Jamie Ruiz", "staff"],
    ]);
    // What was earned until now went to the bank of the old owner.
    const [paid] = stage.outside.payouts.sent;
    expect(paid).toMatchObject({ accountId: "acct_blue-door" });
    const money = await newOwner.call(getPayouts, { params, query: {} });
    expect(money).toMatchObject({ bankReady: false, bankLast4: null, next: { cents: 0 } });
    // Her statement comes to her by email, and is no money of the new owner. The sales tax goes with it: she is the one who files it.
    expect(money.payouts).toEqual([]);
    const letters = (await stage.given.mails({ to: ANA })).filter((m) => m.template === "payout_sent");
    expect(letters.map((m) => m.subject).sort()).toEqual([
      expect.stringMatching(/^\$\d+\.\d\d is on its way to your bank$/),
      expect.stringMatching(/^Your sales tax for Apr 1 to 2\d: \$0\.\d\d is on its way$/),
    ]);
    expect(letters.every((m) => m.text.includes("Please keep this email"))).toBe(true);
    for (const to of [lee, MIA]) expect(await stage.mailsTo(to)).not.toContain("payout_sent");
    expect((await newOwner.call(getAgreement, { params })).signed).toBeNull();
    // The fourteen days without a bank begin with the first order of the new owner.
    const bank = { ready: false, last4: null, pausesOn: null };
    expect(await newOwner.call(getBank, { params })).toMatchObject(bank);
    const { months } = await newOwner.call(getPayoutYear, { params: { ...params, year: 2027 } });
    expect(months.map((m) => m.grossCents + m.taxCollectedCents)).toEqual(months.map(() => 0));
    expect(await stage.mailsTo(lee)).toContain("handed_over_roastery");
    expect(await stage.mailsTo(ANA)).toContain("handed_over_roastery");

    // The same version that Ana had signed, and a press too many. Then a bank of her own.
    const a = await newOwner.call(getAgreement, { params });
    const body = {
      version: a.version,
      plan: a.offer.plan,
      name: "Lee Park",
      title: "Owner",
      agrees: true as const,
    };
    // The shop sells on with this signature. So we know who sells, and who sends the sales tax to the state.
    expect(a.missing).toEqual(["legal_name", "tax_account"]);
    expect((await newOwner.ask(signAgreement, { params, body })).details).toMatchObject({ why: "missing" });
    await newOwner.call(saveBusiness, {
      params,
      body: {
        legalName: "Lee Park LLC",
        address: "2451 N Milwaukee Ave, Chicago, IL 60647",
        taxAccount: "4417-3300",
      },
    });
    for (let n = 0; n < 2; n++) await newOwner.call(signAgreement, { params, body });
    expect((await newOwner.call(getAgreement, { params })).signed).toMatchObject({ name: "Lee Park" });
    expect(await newOwner.call(getWork, { params })).toMatchObject({ state: { is: "open" } });
    const { secret } = await newOwner.call(openBankForm, { params });
    expect(secret).not.toContain("acct_blue-door");
    await stage.given.shopBank({ shop, last4: "9911" });
    expect(await newOwner.call(getBank, { params })).toMatchObject({ ready: true, last4: "9911" });
  });

  it.each([
    ["before its time as an early partner ends", "2027-04-16", { firstBps: 2000, until: "2027-04-20" }],
    ["after it", "2027-04-23", { firstBps: 2500, until: null }],
  ])("changes hands %s: the new owner signs what the shop pays", async (_, day, offer) => {
    await stage.given.feesUntil({ shop, until: "2027-04-21" });
    await stage.given.clock({ to: `${day}T15:00:00Z` });
    const ana = await as(ANA);
    await ana.call(handOverRoastery, { params, body: { email: "lee@example.com" } });
    await ana.call(confirmHandOver, { params });
    const link = await linkIn("lee@example.com", "new_owner_invite");
    const lee = await as("lee@example.com", "Lee Park");
    await lee.call(acceptInvite, { params: { link }, body: {} });
    const reads = async () => lee.call(getAgreement, { params });
    const a = await reads();
    expect(a.offer).toMatchObject({ ...offer, months: null });
    const business = { legalName: "Lee Park LLC", address: "2451 N Milwaukee Ave, Chicago, IL 60647" };
    await lee.call(saveBusiness, { params, body: { ...business, taxAccount: "4417-3300" } });
    const as_ = { name: "Lee Park", title: "Owner", agrees: true as const };
    await lee.call(signAgreement, { params, body: { version: a.version, plan: a.offer.plan, ...as_ } });
    // And reads the same afterwards, because the next version is signed from it.
    expect((await reads()).offer).toEqual(a.offer);
  });

  it("in the week in which it is sold both owners are paid, each at their own bank", async () => {
    const buy = async () => {
      const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
      return number;
    };
    await stage.given.until({ number: await buy(), status: "handed_over" });
    // Wednesday morning: her usual payout for the week before leaves.
    await stage.given.clock({ to: "2027-04-28T12:00:00Z" });
    const [second, third] = [await buy(), await buy()];
    await stage.given.until({ number: second, status: "roasted" });
    await stage.given.clock({ to: "2027-05-05T12:00:00Z" });
    await stage.given.until({ number: second, status: "handed_over" });
    const ana = await as(ANA);
    await ana.call(handOverRoastery, { params, body: { email: "lee@example.com" } });
    await ana.call(confirmHandOver, { params });
    const link = await linkIn("lee@example.com", "new_owner_invite");
    const lee = await as("lee@example.com", "Lee Park");
    await lee.call(acceptInvite, { params: { link }, body: {} });
    await lee.call(openBankForm, { params });
    await stage.given.shopBank({ shop, last4: "9911" });
    await stage.given.until({ number: third, status: "handed_over" });
    await stage.given.clock({ to: "2027-05-12T12:00:00Z" });
    await stage.settle();
    const sales = stage.outside.payouts.sent.filter((p) => p.amount > 500);
    expect(sales.map((p) => p.accountId === "acct_blue-door")).toEqual([true, true, false]);
    const money = await lee.call(getPayouts, { params, query: {} });
    expect(money.payouts).toMatchObject([{ state: { is: "sent" }, orders: 1, arrivesOn: "2027-05-14" }]);
  });

  it("a hand-over can be taken back until the other one has said yes", async () => {
    const ana = await as(ANA);
    await ana.call(handOverRoastery, { params, body: { email: "lee@example.com" } });
    await ana.call(confirmHandOver, { params });
    const link = await linkIn("lee@example.com", "new_owner_invite");
    await ana.call(cancelHandOver, { params });
    expect((await ana.call(getTeam, { params })).handOver).toBeNull();
    const lee = await as("lee@example.com");
    expect((await lee.ask(acceptInvite, { params: { link }, body: {} })).code).toBe("code_ended");
    expect((await ana.call(getTeam, { params })).people).toHaveLength(3);
  });

  it("somebody asks to come in: the owner answers", async () => {
    const rob = await as("rob@example.com", "Rob Lane");
    const step = await rob.call(startClaim, {
      body: { listing: shop, name: "Rob Lane", says: "works_there" },
    });
    expect(step).toMatchObject({ step: "wait_for_owner", shop: null });
    expect(await stage.mailsTo(ANA)).toContain("someone_asks");

    const ana = await as(ANA);
    const [request] = (await ana.call(getTeam, { params })).requests;
    expect(request).toMatchObject({ name: "Rob Lane", says: "works_there" });
    const id = request?.id ?? "";
    expect(await ana.call(getAccessRequest, { params: { ...params, id } })).toMatchObject({
      email: "rob@example.com",
      answer: null,
    });
    expect((await (await as(MIA)).ask(getAccessRequest, { params: { ...params, id } })).status).toBe(403);
    await ana.call(answerAccessRequest, { params: { ...params, id }, body: { answer: "staff" } });
    await rob.call(getToday, { params });
    expect((await rob.call(getClaim, { params: { listing: shop } })).shop).toBe(shop);
    expect(
      (await ana.ask(answerAccessRequest, { params: { ...params, id }, body: { answer: "owner" } })).code,
    ).toBe("too_late");
    expect((await ana.call(getTeam, { params })).requests).toEqual([]);

    // Later Rob buys the roastery, and the license says so.
    await stage.given.claims({ listing: shop, email: "rob@example.com", name: "Rob Lane", how: "license" });
    await stage.given.claim({ listing: shop });
    await stage.given.clock({ days: 4 });
    expect((await rob.call(getWork, { params })).role).toBe("owner");
  });

  it("says “I am the owner”, and the owner lets them in as staff: they are staff", async () => {
    const inbox = "hello@bluedoorroasters.example";
    await stage.world.change("listing", { slug: shop }, { contact_email: inbox });
    // The address on their website is a proof by itself. Whoever reads that inbox has it.
    const rob = await as(inbox, "Rob Lane");
    await rob.call(startClaim, { body: { listing: shop, name: "Rob Lane", says: "owner" } });
    const ana = await as(ANA);
    const [request] = (await ana.call(getTeam, { params })).requests;
    await ana.call(answerAccessRequest, {
      params: { ...params, id: request?.id ?? "" },
      body: { answer: "staff" },
    });
    expect((await rob.call(getWork, { params })).role).toBe("staff");
  });

  it("nobody knows this person: they hear that it did not work", async () => {
    const eve = await as("eve@example.com", "Eve Stone");
    await eve.call(startClaim, { body: { listing: shop, name: "Eve Stone", says: "works_there" } });
    const ana = await as(ANA);
    const [request] = (await ana.call(getTeam, { params })).requests;
    await ana.call(answerAccessRequest, {
      params: { ...params, id: request?.id ?? "" },
      body: { answer: "unknown_person" },
    });
    expect((await eve.call(getClaim, { params: { listing: shop } })).mine?.step).toBe("refused");
    expect(await stage.mailsTo("eve@example.com")).toContain("claim_refused");
    expect((await ana.call(getTeam, { params })).people).toHaveLength(3);
  });

  it("two people say that they are the owner: only the license settles it", async () => {
    const lee = await as("lee@example.com", "Lee Park");
    const claim = { params: { listing: shop } };
    const { id } = await lee.call(startClaim, { body: { listing: shop, name: "Lee Park", says: "owner" } });
    await lee.call(claimForPerson, { params: { id }, body: { method: "instagram" } });
    // The message came from the shop's account. Now the owner is asked, and has three days.
    await stage.given.claim({ listing: shop });
    expect((await lee.call(getClaim, claim)).mine).toMatchObject({ step: "wait_for_owner" });
    const ana = await as(ANA);
    expect((await ana.call(getTeam, { params })).requests).toMatchObject([{ says: "owner" }]);
    // Until that is settled a new name waits for us, and the bank stays.
    expect(await ana.call(savePageOfShop, { params, body: { name: "Blue Door Two" } })).toEqual({
      waits: true,
    });
    expect((await ana.ask(openBankForm, { params })).details).toEqual({ why: "somebody_else" });
    await stage.given.clock({ days: 3, minutes: 11 });
    expect((await lee.call(getClaim, claim)).mine).toMatchObject({
      step: "person_checks",
      method: "instagram",
    });
    expect(await stage.mailsTo("lee@example.com")).toEqual(["claim_needs_license"]);
    expect((await lee.ask(getToday, { params })).status).toBe(404);

    const paper = await lee.send(pathOf(sendClaimPaper, {}), await photo(), "image/jpeg");
    const upload = (paper.json() as { id: string }).id;
    await lee.call(claimForPerson, {
      params: { id },
      body: { method: "license", number: "2894410", upload },
    });
    // The first proof does not count for the second one.
    expect((await lee.call(getClaim, claim)).mine).toMatchObject({
      step: "person_checks",
      method: "license",
    });
    expect((await lee.ask(getToday, { params })).status).toBe(404);
    await stage.given.claim({ listing: shop });
    await lee.call(getToday, { params });
    expect(await stage.mailsTo(ANA)).toContain("joined_the_team");
  });

  it("somebody is taken off the team while they press: the door answers, and nothing of it is kept", async () => {
    const [ana, jamie] = [await as(ANA), await as(JAMIE)];
    const { people } = await ana.call(getTeam, { params });
    const person = people.find((p) => p.email === JAMIE)?.id ?? "";
    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    const product = (await jamie.call(listShopCoffees, { params })).coffees[0]?.id ?? "";
    const { db } = stage.world;
    // Another change holds this roast, so the press waits behind the door.
    const signal = () => {
      let give = () => {};
      const come = new Promise<void>((resolve) => {
        give = resolve;
      });
      return { come, give };
    };
    const [held, over] = [signal(), signal()];
    const holding = db.transaction().execute(async (trx) => {
      await sql`select id from roast where id = ${plan.id} for update`.execute(trx);
      held.give();
      await over.come;
    });
    await held.come;
    const pressing = jamie.ask(setExtra, { params: { shop, id: plan.id }, body: { product, shelf: 1360 } });
    const waits = async () =>
      (
        await sql<{ n: number }>`select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
      ).rows[0]?.n;
    await expect.poll(waits, { timeout: 10_000 }).toBe(1);
    await ana.call(removePerson, { params: { ...params, person } });
    over.give();
    await holding;
    // The same words as for anybody who does not work there.
    expect(await pressing).toMatchObject({ status: 404, code: "not_found" });
    const { rows } = await sql`select 1 from roast_extra_line where roast_id = ${plan.id}`.execute(db);
    expect(rows).toEqual([]);
  });
});
