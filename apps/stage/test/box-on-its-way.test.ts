import { answerChoice, chooseAfterStop, getOrder, home, keepPhone, listOrders } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Between the shop and the door a box can be late, lost, sent back, or stopped when it is with the mail already. Each time all pages and letters say
// the same, nobody is asked twice, and no shop pays for something that the mail did. We had promised Friday, April 23, or Saturday.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const PHONE = "the-address-of-the-iphone-of-dana";

describe.skipIf(!adminUrl)("a box on its way", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const ships = async (status: "label" | "shipped") => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", token: PHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
      ship: [shop],
    });
    await stage.given.until({ number, status });
    const at = { params: { number } };
    const letters = async (template: string) =>
      (await stage.given.mails({ to: dana.email })).filter((m) => m.template === template).reverse();
    return {
      ...dana,
      number,
      at,
      letters,
      order: () => dana.browser.call(getOrder, at),
      list: () => dana.browser.call(listOrders, { query: {} }),
      live: async () => (await dana.browser.call(home, { query: {} })).live,
      says: (option: "wait" | "new_bag" | "refund" | "pick_up") =>
        dana.browser.call(answerChoice, { ...at, body: { option } as never }),
    };
  };
  type Dana = Awaited<ReturnType<typeof ships>>;
  /** Every day with its hours, as the jobs see them. */
  const until = async (from: number, day: number) => {
    for (let d = from; d <= day; d++)
      for (const hour of ["08:04", "10:10", "21:02"])
        await stage.given.clock({ to: `2027-04-${String(d).padStart(2, "0")}T${hour}:00-05:00` });
  };
  const box = (
    d: Dana,
    what: "scanned" | "delivered" | "returning" | "returned" | "late",
    more: object = {},
  ) => stage.given.box({ number: d.number, what, ...more });
  const stop = async (d: Dana, kind: "quality" | "safety") =>
    (
      await stage.given.stopBatch({
        shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn: (await d.order()).roastedOn ?? "",
        kind,
        message: kind === "safety" ? "A piece of metal may be in it." : "It came out too dark. Sorry!",
      })
    ).stopId;
  const newBag = (d: Dana, id: string) =>
    d.browser.call(chooseAfterStop, { params: { number: d.number, id }, body: { option: "new_bag" } });
  const toTheShop = async (template: string) =>
    (await stage.given.mails({})).filter(
      (m) => m.to.endsWith("bluedoorroasters.example") && m.template === template,
    );

  it("USPS says nothing for days: they are asked, and with another bag nobody waits for it anymore", async () => {
    const dana = await ships("shipped");
    await until(22, 25);
    expect((await dana.list()).now).toMatchObject([
      { number: dana.number, state: { is: "late_in_the_mail" } },
    ]);
    expect(await dana.live()).toMatchObject({ state: { is: "late_in_the_mail" }, today: "2027-04-25" });

    await until(26, 27);
    expect((await dana.letters("box_late")).map((m) => m.subject)).toEqual([
      "Your Ethiopia Guji Hambela is three days late",
    ]);
    await dana.says("new_bag");
    await stage.settle();
    expect(await dana.order()).toMatchObject({
      state: { is: "given_up", box: { is: "late_in_the_mail" }, instead: "new_bag" },
      choice: null,
    });
    const { now, earlier } = await dana.list();
    expect(now.map((o) => o.number)).toEqual([`${dana.number}-B`]);
    expect(earlier).toMatchObject([
      { number: dana.number, state: { is: "given_up", box: { is: "late_in_the_mail" }, instead: "new_bag" } },
    ]);
    expect(await dana.live()).toMatchObject({ number: `${dana.number}-B` });
    // They would have got a third bag, or their money on top.
    await until(28, 30);
    await stage.given.clock({ to: "2027-05-04T10:10:00-05:00" });
    expect(await dana.letters("box_late")).toHaveLength(1);
    expect((await dana.order()).choice).toBeNull();
    // It turns up after all, and it is theirs.
    await box(dana, "delivered", { note: "Left at the front door" });
    expect(await dana.order()).toMatchObject({ state: { is: "with_them" } });
  });

  it("the mail brings it back: the shop is not late with it, whatever they choose and however long they take", async () => {
    const dana = await ships("shipped");
    await box(dana, "returning", { note: "Address not found" });
    await stage.given.clock({ to: "2027-04-23T10:10:00-05:00" });
    await box(dana, "returned", { postalCode: "60647", note: "Back at the shop" });
    // It stands in the shop, and nobody knows yet where it goes.
    expect(await dana.order()).toMatchObject({
      state: { is: "asks", about: "returned", meanwhile: { is: "came_back", wants: null } },
      shippedAt: null,
      choice: { kind: "returned" },
    });
    await until(24, 25);
    expect(await toTheShop("did_you_roast")).toEqual([]);
    // Two days without an answer: it waits there. The hour of its roast is long over, and the shop has a new one.
    const waits = await dana.order();
    expect(waits).toMatchObject({
      get: "pickup",
      choice: null,
      state: { is: "came_back", wants: "pick_up" },
    });
    expect(Date.parse(waits.pickupFrom ?? "")).toBeGreaterThan(Date.parse("2027-04-25T00:00:00-05:00"));
    await stage.given.until({ number: dana.number, status: "ready" });
    expect(await dana.letters("ready")).toHaveLength(1);
    expect(await dana.letters("not_ready")).toEqual([]);
  });

  it("its roast is stopped when the mail has it already, and nobody takes it for the good one", async () => {
    for (const [kind, template] of [
      ["safety", "Please do not drink your Ethiopia Guji Hambela"],
      ["quality", "The first box comes all the same"],
    ] as const) {
      const dana = await ships("label");
      await stage.given.clock({ minutes: 5 });
      const stopId = await stop(dana, kind);
      // They read that it stays in the shop, and choose another one.
      await newBag(dana, stopId);
      await stage.settle();
      expect(await dana.order()).toMatchObject({
        state: { is: "never_had_it", because: "never_left" },
        shippedAt: null,
      });
      const inList = async () => (await dana.list()).earlier[0]?.state.is;
      expect(await inList()).toBe("never_had_it");
      // The mail had collected it before.
      await stage.given.clock({ minutes: 60 });
      await box(dana, "scanned", { note: "Left Chicago" });
      expect((await dana.letters("left_all_the_same")).map((m) => m.subject)).toEqual([template]);
      expect((await dana.order()).shippedAt).not.toBeNull();
      expect(await inList()).toBe(kind === "safety" ? "do_not_drink" : "left_all_the_same");
      await box(dana, "delivered", { note: "Left at the front door" });
      // Now it stands at their door. For one that is only not right the first letter was enough.
      expect((await dana.letters("delivered")).map((m) => m.subject)).toEqual(
        kind === "safety" ? [template] : [],
      );
      expect(await dana.letters("shipped")).toEqual([]);
      await stage.given.clock({ days: 7 });
    }
  });

  describe("the shop is late with it", () => {
    const FRIDAY = "2027-04-23T14:00:00-05:00";
    const notices = () => stage.outside.notices.shown.map((n) => `${n.title} | ${n.body}`);
    const reports = () => stage.world.db.selectFrom("problem_report").select(["reason", "cost_on"]).execute();
    const claims = () => stage.world.db.selectFrom("carrier_claim").select("id").execute();
    /** Its label is printed days after the one on which it should have left. */
    const late = async () => {
      const dana = await ships("label");
      await stage.given.clock({ to: FRIDAY });
      return dana;
    };

    it("nobody presses a button for three days: no page and no letter names a day that is over", async () => {
      const dana = await stage.customer();
      await dana.browser.call(keepPhone, { body: { platform: "ios", token: PHONE } });
      const order = (ship: string[]) =>
        stage.given.order({ email: dana.email, name: "Dana Kim", lines: [{ coffee: GUJI }], ship });
      const box = (await order([shop])).number;
      const pickup = (await order([])).number;
      const page = (number: string) => dana.browser.call(getOrder, { params: { number } });
      // In the night after the day on which it should have left, the mail may have it.
      await stage.given.clock({ to: "2027-04-22T08:00:00-05:00" });
      expect((await page(box)).arrives).toEqual({ from: "2027-04-23", until: "2027-04-24" });
      await stage.given.clock({ to: "2027-04-22T12:00:00-05:00" });
      expect(await page(box)).toMatchObject({
        state: { is: "not_ready", place: { is: "in_a_roast", isOpen: false }, isEarly: false },
        arrives: null,
      });
      expect((await dana.browser.call(listOrders, { query: {} })).now).toMatchObject([
        {
          number: pickup,
          state: {
            is: "asks",
            about: "not_ready",
            meanwhile: { is: "not_ready", place: { is: "in_a_roast", isOpen: false }, isEarly: false },
          },
        },
        {
          number: box,
          state: { is: "not_ready", place: { is: "in_a_roast", isOpen: false }, isEarly: false },
          arrives: null,
        },
      ]);

      await stage.given.roasted({ shop, on: "2027-04-20", at: "2027-04-23T09:00:00-05:00" });
      await stage.given.clock({ minutes: 2 });
      const said = (await stage.given.mails({ to: dana.email })).filter((m) => m.template === "just_roasted");
      expect(said).toHaveLength(2);
      for (const m of said) {
        expect(m.text).toContain("It is later than planned. You hear from us the moment it");
        expect(m.text).not.toMatch(/Apr (21|22|24)/);
      }
      expect(
        notices()
          .filter((n) => n.startsWith("Just roasted"))
          .sort(),
      ).toEqual([
        "Just roasted | Your Guji Hambela is late. You hear from us when it is on the shelf.",
        "Just roasted | Your Guji Hambela is late. You hear from us when it leaves.",
      ]);

      // Roasted, and it still has not left: the letter does not say that we heard nothing.
      await stage.given.clock({ to: "2027-04-23T12:00:00-05:00" });
      const ask = (await stage.given.mails({ to: dana.email })).filter((m) => m.template === "not_ready");
      expect(ask.map((m) => m.text.split(" Sorry!")[0]?.replace(/\s+/g, " "))).toEqual([
        "It has not left yet. Blue Door Roasters roasted it on Fri, Apr 23, and USPS has not seen your box.",
        "It is still not ready. We asked Blue Door Roasters twice and heard nothing.",
      ]);
    });

    it("the mail names no day: we count from the day on which it left, and say it once", async () => {
      const dana = await late();
      await box(dana, "scanned", { note: "Left Chicago" });
      const [mail, ...more] = await dana.letters("shipped");
      expect(more).toEqual([]);
      expect(mail?.text).toContain("Arrives Tue, Apr 27.");
      expect(mail?.text).toContain("That was later than planned: we had said Sat, Apr 24. Sorry!");
      expect(await dana.letters("box_late")).toEqual([]);
      expect(notices().at(-1)).toBe(
        "On its way | Your Guji Hambela arrives Tuesday. That is later than planned.",
      );
      expect(await dana.order()).toMatchObject({
        state: { is: "late_in_the_mail" },
        arrives: { from: "2027-04-23", until: "2027-04-24" },
        box: { expectedOn: "2027-04-27", leftLate: true },
      });

      // The next scan says nothing new, and the one after that a later day.
      await stage.given.clock({ minutes: 60 });
      await box(dana, "scanned", { note: "In transit" });
      expect(await dana.letters("box_late")).toEqual([]);
      await stage.given.clock({ minutes: 60 });
      await box(dana, "scanned", { note: "Delayed", expectedOn: "2027-04-28" });
      const [again, ...others] = await dana.letters("box_late");
      expect(others).toEqual([]);
      expect(again?.text).toContain("It comes on Wednesday now.");
      expect(again?.text).toContain(
        "Blue Door Roasters gave it to the mail later than planned. We had said Saturday.",
      );
    });

    it("whoever does not want to wait gets the money from the shop, as long as the mail is in time with it", async () => {
      const dana = await late();
      await box(dana, "scanned", { note: "Left Chicago" });
      await until(24, 27);
      const [ask] = await dana.letters("box_late");
      expect(ask?.text).toContain("Your box is on its way, and it should be there on Tue, Apr 27.");
      expect(ask?.text).not.toContain("We are looking for it");
      await dana.says("refund");
      await stage.settle();
      expect(await reports()).toEqual([{ reason: "late", cost_on: "roastery" }]);
      // Nothing to claim: the box is not lost.
      expect(await claims()).toHaveLength(0);
      await stage.given.clock({ to: "2027-04-28T08:00:00-05:00" });
      const [told] = await toTheShop("shop_problem");
      expect(told?.text).toContain(
        "It was to leave on Wed, Apr 21, and since you gave it to USPS they are in time with it.",
      );
      expect(told?.text).toMatch(/We gave Dana K\. \$[\d.]+ back\. It comes out of your next payout\./);
    });

    it("once the mail is late with it, too, it is on us", async () => {
      const dana = await late();
      await box(dana, "scanned", { note: "Left Chicago" });
      await until(24, 27);
      await dana.says("wait");
      await until(28, 30);
      for (const day of ["01", "02"]) await stage.given.clock({ to: `2027-05-${day}T10:10:00-05:00` });
      expect(await dana.letters("box_late")).toHaveLength(2);
      await dana.says("new_bag");
      await stage.settle();
      expect(await reports()).toEqual([{ reason: "late", cost_on: "platform" }]);
      expect(await claims()).toHaveLength(1);
      expect(await toTheShop("shop_problem")).toEqual([]);
    });
  });
});
