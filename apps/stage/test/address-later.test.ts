import { answerGift, changeOrder } from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The mail is silent while somebody types an address (docs/FLOWS.md, part 6). It is taken as it is, and looked at later: if something is wrong
// with it, whoever typed it reads the question of the checkout in an email. Today is Thursday, April 15, 2027, 9:12 am. Orders for the roast
// of Tuesday close on Monday, 6:00 pm.

const GUJI = "blue-door/ethiopia-guji-hambela";
/** An apartment is missing here. */
const PALMER = { street: "2718 W Palmer St" };
const NOWHERE = { street: "1 Nowhere St" };
const MIN = "min@example.com";

describe.skipIf(!adminUrl)("an address that nobody has looked at", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const silent = (on: boolean) => stage.given.silent({ who: "labels", on });
  const buy = async (address: { street: string }) => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      lines: [{ coffee: GUJI }],
      ship: ["blue-door"],
      address: { ...address, overruled: false },
    });
    return { email, browser, number };
  };
  const questions = async (to: string) =>
    (await stage.given.mails({ to })).filter((m) => m.template === "address_question");
  /** The service was silent, and our programs said so. */
  const saidSo = () => {
    const said = stage.problems.splice(0);
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((p) => !/EasyPost does not answer/.test(p))).toEqual([]);
  };

  it("is looked at when the mail answers again, and the customer is asked", async () => {
    await silent(true);
    const { email, browser, number } = await buy(PALMER);
    await stage.given.clock({ minutes: 11 });
    saidSo();
    expect(await questions(email)).toEqual([]);
    await silent(false);
    await stage.given.clock({ minutes: 2 });
    const [question] = await questions(email);
    expect(question?.subject).toBe("Is this address right?");
    expect(question?.text).toContain("Is the apartment missing?");
    expect(question?.text).toContain("goes to 2718 W Palmer St, Chicago, IL 60647");
    expect(question?.text).toContain("You can change it until Mon, Apr 19, 6:00 pm");
    expect(question?.text).toContain(`/orders/${number}/change`);

    // They correct it, while the mail sleeps again. This one is fine, so nobody hears of it.
    await silent(true);
    const address = {
      recipient: "Dana Kim",
      street: "2718 W Palmer St",
      unit: "Apt 2",
      city: "Chicago",
      region: "IL",
      postalCode: "60647",
    };
    await browser.call(changeOrder, { params: { number }, body: { address } });
    await silent(false);
    await stage.given.clock({ minutes: 30 });
    expect(await questions(email)).toHaveLength(1);
  });

  it("asks nobody when it is right, when it was looked at, or when they never paid", async () => {
    await silent(true);
    const { email } = await buy({ street: "4200 N Lincoln Ave" });
    await silent(false);
    const looked = await buy({ street: "4200 N Lincoln Ave" });
    await stage.given.clock({ minutes: 45 });
    expect(await questions(email)).toEqual([]);
    expect(await questions(looked.email)).toEqual([]);
  });

  it("after orders have closed they write to us", async () => {
    await stage.given.clock({ to: "2027-04-19T22:55:00Z" });
    await silent(true);
    const { email, number } = await buy(NOWHERE);
    await silent(false);
    await stage.given.clock({ minutes: 11 });
    const [question] = await questions(email);
    expect(question?.text).toContain("USPS does not know this address.");
    expect(question?.text).toContain("Please tell us what is right.");
    expect(question?.text).toContain(`/orders/${number}/talk`);
  });

  it("that a friend has typed is a question to the friend, and the giver hears nothing", async () => {
    const { email } = await stage.customer();
    await stage.given.order({ email, lines: [{ coffee: GUJI }], gift: { to: "Min Park", ask: MIN } });
    const letter = (await stage.given.mails({ to: MIN })).find((m) => m.template === "gift_ask");
    const token = /\/gift\/([^\s"<)]+)/.exec(letter?.text ?? "")?.[1] ?? "";
    await silent(true);
    await stage.browser().call(answerGift, {
      params: { token },
      body: {
        name: "Min Park",
        address: {
          recipient: "Min Park",
          street: "1 Nowhere St",
          unit: null,
          city: "Evanston",
          region: "IL",
          postalCode: "60201",
          overruled: false,
        },
        grind: "drip",
      },
    });
    await silent(false);
    await stage.given.clock({ minutes: 11 });
    const [question] = await questions(MIN);
    expect(question?.text).toContain("goes to 1 Nowhere St, Evanston, IL 60201");
    expect(question?.text).toContain(`/gift/${token}`);
    expect(await questions(email)).toEqual([]);
    expect((await stage.given.mails({ to: email })).some((m) => m.text.includes("Nowhere"))).toBe(false);
  });
});
