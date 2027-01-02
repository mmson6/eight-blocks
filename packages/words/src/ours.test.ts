import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as w from "./index";

const today = "2027-04-15";
const timeZone = "America/Chicago";
const guji = {
  number: "EB-1042-A",
  coffee: "Ethiopia Guji Hambela",
  shop: "Blue Door Roasters",
  state: { is: "in_a_roast", on: "2027-04-20", isOver: false, isOpen: true } as const,
  get: "pickup",
  roastOn: "2027-04-20",
  pickupFrom: "2027-04-21T15:00:00.000Z",
  holdUntil: "2027-04-28",
  arrives: null,
  closedOn: [1, 2],
};
const letter = { name: "Dana Kim", timeZone, today };

describe("the log", () => {
  const rates = { first: 2000, repeat: 1000, own: 0 };
  const plan = (after: object) =>
    w.didWhat({ what: "plan_changed", before: { name: "Festival", ...rates }, after: { ...after } });

  it("says what changed about a fee plan", () => {
    expect(plan({ name: "Summer", ...rates })).toBe("renamed to Summer");
    expect(plan({ name: "Festival", ...rates, first: 1500 })).toBe("20 / 10 / 0 becomes 15 / 10 / 0");
    expect(plan({ name: "Festival", ...rates, first: 2200, from: "2027-05-15", told: 4 })).toBe(
      "20 / 10 / 0 becomes 22 / 10 / 0, from May 15, 4 shops told",
    );
    expect(plan({ takenBack: true, told: 3 })).toBe("the higher fee does not come: 20 / 10 / 0 taken back");
    expect(plan({ deleted: true })).toBe("plan deleted, nobody ever had it");
  });
});

describe("the rules of a city", () => {
  const rules = {
    nearbyMiles: 40,
    readySaleDays: 7,
    holdDays: 7,
    closedExtraDays: 1,
    parcelLateDays: 3,
    reportDays: 14,
    autoApproveCents: 0,
    personFromReports: 3,
    answerHours: 1,
    noticeFrom: 7,
    noticeUntil: 21,
    partnerPlaces: 10,
    partnerMonths: 6,
    claimOwnerDays: 1,
    claimProtectedDays: 7,
    bankDays: 14,
    shopAnswerHours: 24,
    batchFromReports: 2,
    wholesaleFirstBps: 1000,
    wholesaleLaterBps: 500,
    wholesaleFirstMonths: 12,
  };
  const says = (lines: readonly w.CityRuleLine[]) => lines.map((l) => l.says(rules));

  it("read like sentences, also for one", () => {
    expect(says(w.CITY_RULES_FOR_CUSTOMERS)).toEqual([
      "40 miles",
      "Up to 7 days after its roast",
      "7 days",
      "One more day",
      "Three days late",
      "Within 14 days",
      "Never",
      "From the 3rd report in 90 days",
      "Within 1 working hour",
      "7 am to 9 pm",
    ]);
    expect(says(w.CITY_RULES_FOR_SHOPS)).toEqual([
      "The first ten, for 6 months each",
      "The owner has a day to answer",
      "For 7 days after a claim",
      "14 days after the first order",
      "24 hours",
      "From the 2nd report about a roast",
      "10% in the first 12 months, then 5%",
    ]);
  });

  it("stand in the log with both numbers", () => {
    const changed = (rule: string, before: number, after: number) =>
      w.didWhat({
        what: "city_changed",
        before: { rule, value: before },
        after: { rule, value: after },
      });
    expect(changed("reportDays", 14, 21)).toBe("“Report a problem” was within 14 days, now within 21 days");
    expect(changed("noticeFrom", 7, 10)).toBe("“Notices that can wait” was from 7 am, now from 10 am");
    expect(changed("partnerPlaces", 10, 12)).toBe("“Early partners” was 10 places, now 12 places");
    expect(changed("wholesaleLaterBps", 500, 750)).toBe(
      "“A café or office that found the shop here” was 5% later, now 7.5% later",
    );
  });

  it("change what the policies promise", () => {
    const p = {
      holdDays: 9,
      closedDays: 3,
      readyDays: 7,
      lateDays: 1,
      reportDays: 21,
      shopHours: 24,
      answerHours: 8,
    };
    // How long a friend may take to answer is the same in every city.
    const notGifts = (part: { readonly title: string }) => part.title !== "Gifts";
    const all = JSON.stringify([
      w.refunds(p),
      w.refundsLast(p),
      w.terms(p).filter(notGifts),
      w.shippingAndPickup(p, ["IL"]),
      w.help(p).filter(notGifts),
    ]);
    for (const text of [
      "Not picked up within 9 days",
      "Three more days, free shipping",
      "within 21 days of getting your coffee",
      "We decide within 8 working hours",
      "A box that is a day late counts as lost",
      "The roaster holds it for 9 days",
    ]) {
      expect(all).toContain(text);
    }
    expect(all).not.toMatch(/14 days|within 7 days/);
  });
});

describe("ready answers", () => {
  it("carry the name, the order and the day", () => {
    expect(
      w.fillAnswer("Hi {name}, {coffee} from {shop} {ready}, and stays until {until}.", letter, guji),
    ).toBe(
      "Hi Dana, Ethiopia Guji Hambela from Blue Door is ready Wed, Apr 21, 10:00 am, and stays until Wed, Apr 28.",
    );
  });

  it("say when a box arrives", () => {
    const box = {
      ...guji,
      get: "shipping",
      pickupFrom: null,
      arrives: { from: "2027-04-19", until: "2027-04-20" },
    };
    expect(w.fillAnswer("It {ready}.", letter, box)).toBe("It arrives Apr 19 to 20.");
  });

  it("leave what nobody knows in braces, and a missing name out", () => {
    const text = w.fillAnswer(
      "Hi {name}, order {order} {ready}.",
      { ...letter, name: "kai@example.com" },
      undefined,
    );
    expect(text).toBe("Hi, order {order} {ready}.");
    expect(w.gapsIn(text)).toEqual(["{order}", "{ready}"]);
    expect(w.gapsIn("Hi Dana, it is ready.")).toEqual([]);
  });

  it("that we start with use only fields that exist", () => {
    const database = readFileSync(
      new URL("../../../db/migrations/0001_the_database.sql", import.meta.url),
      "utf8",
    );
    const answers = database.slice(database.indexOf("insert into saved_answer"));
    const fields = [...answers.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    expect(fields.length).toBeGreaterThan(10);
    for (const field of fields) expect(Object.keys(w.ANSWER_FIELDS), field).toContain(field);
  });
});

describe("what one of us has to know", () => {
  it("before the answer: the days of the coffee and of the shop", () => {
    expect(w.knowFirst(guji, timeZone, today)).toBe(
      "Ethiopia Guji Hambela, roasts Tue, Apr 20, ready Wed, Apr 21, 10:00 am, held until Wed, Apr 28. Blue Door is closed Mondays and Tuesdays.",
    );
  });

  it("how long something waits", () => {
    const now = "2027-04-15T14:12:00.000Z";
    expect(w.howLong("2027-04-15T13:37:00.000Z", now)).toBe("35 min");
    expect(w.howLong("2027-04-15T12:12:00.000Z", now)).toBe("2 hours");
    expect(w.howLong("2027-04-12T14:12:00.000Z", now)).toBe("3 days");
  });

  it("when something was", () => {
    expect(w.lately("2027-04-15T14:12:00.000Z", timeZone, today)).toBe("Today, 9:12 am");
    expect(w.lately("2027-04-14T22:02:00.000Z", timeZone, today)).toBe("Yesterday, 5:02 pm");
    expect(w.lately("2027-04-12T14:10:00.000Z", timeZone, today)).toBe("Mon, Apr 12, 9:10 am");
  });
});

describe("what needs one of us", () => {
  const need = (o: object) =>
    w.need(
      {
        kind: "late_order",
        name: "Cedar & Sons Coffee",
        number: "EB-1001-B",
        what: null,
        cents: null,
        count: null,
        since: null,
        until: null,
        timeZone,
        ...o,
      },
      new Date("2027-04-15T14:12:00.000Z"),
    );
  it("says when a pickup was late, and by how much", () => {
    const late = { what: "pickup", since: "2027-04-14T15:00:00.000Z", until: "2027-04-14T20:40:00.000Z" };
    expect(need(late)).toMatchObject({
      title: "Cedar & Sons missed “ready” on EB-1001-B",
      sub: "Due Wed, Apr 14, 10:00 am, marked ready yesterday, 3:40 pm",
    });
  });
  it("gives a box the whole day", () => {
    // Midnight after Wednesday.
    expect(need({ what: "shipping", since: "2027-04-15T05:00:00.000Z" })).toMatchObject({
      title: "Cedar & Sons did not ship EB-1001-B in time",
      sub: "Due Wed, Apr 14, still there",
    });
  });
  it("counts how often this customer had a problem", () => {
    const again = {
      kind: "report",
      what: "not_my_taste",
      count: 2,
      cents: 1832,
      since: "2027-04-15T12:12:00.000Z",
    };
    expect(need(again)).toMatchObject({
      title: "Not to their taste, the 2nd one from this customer",
      sub: "Order EB-1001-B, $18.32, waiting 2 hours",
    });
  });
});

describe("why a fee is what it is", () => {
  const order = {
    shop: { name: "Blue Door Roasters" },
    paidCents: 1933,
    discountCents: 300,
    newBagFor: null,
    fee: { acquisition: "platform", seq: "first", plan: "Early partner", bps: 2000, keepCents: 140 },
  };
  it("says who brought the customer, the plan, and what stays with us", () => {
    expect(w.whyThisFee(order)).toBe(
      "First order at Blue Door, brought by Eight Blocks, early partner plan, 20%. We paid $3.00 of it, so we keep $1.40.",
    );
    expect(
      w.whyThisFee({
        ...order,
        discountCents: 0,
        fee: { acquisition: "roastery", seq: "repeat", plan: "Standard", bps: 1000, keepCents: 420 },
      }),
    ).toBe("Repeat order, brought by the shop, standard plan, 10%. We keep $4.20.");
    expect(w.whyThisFee({ ...order, newBagFor: "EB-1031" })).toBe(
      "A new bag for EB-1031. Free, so there is no commission.",
    );
  });
});

describe("the answer to a bank", () => {
  const pickup = {
    number: "EB-0902",
    shop: "Blue Door Roasters",
    timeZone,
    get: "pickup",
    bags: ["1 Ethiopia Guji Hambela, 12 oz, whole bean"],
    refundedCents: 0,
    pickupAt: "1812 W Division St, Chicago",
    handedOver: { at: "2027-04-03T15:42:00.000Z", by: "Jamie Ruiz", how: "name" },
    toldAt: "2027-04-03T15:43:00.000Z",
    saidNotMe: false,
    shipped: null,
    openReport: false,
  };
  const paid = {
    number: "EB-0902",
    paidAt: "2027-03-31T13:00:00.000Z",
    cents: 1929,
    card: "visa 6411",
    customer: { name: "Rae Lind", email: "rae@example.com" },
  };
  it("says only what we have written down", () => {
    const text = w.bankAnswer({ ...paid, orders: [pickup] });
    expect(text).toContain(
      "Rae Lind paid $19.29 on Wednesday, March 31, 2027 at 8:00 am with Visa ending 6411",
    );
    expect(text).toContain(
      "picked it up in person at 1812 W Division St, Chicago on Saturday, April 3, 2027 at 10:42 am. Jamie Ruiz, who works there, handed it over after the customer gave the name on the order.",
    );
    expect(text).toContain("At 10:43 am we told the customer by email (rae@example.com)");
    expect(text).toContain("The customer has no open complaint");
  });
  it("leaves out what did not happen", () => {
    const text = w.bankAnswer({
      ...paid,
      orders: [{ ...pickup, handedOver: null, toldAt: null, openReport: true, refundedCents: 500 }],
    });
    expect(text).not.toContain("picked");
    expect(text).not.toContain("complaint");
    expect(text).toContain("We have already refunded $5.00");
  });
  it("names the tracking number of a box", () => {
    const shipped = {
      to: "Rae Lind, 2718 W Palmer St, Chicago, IL 60647",
      carrier: "USPS",
      trackingNumber: "9400 1000",
      at: "2027-04-01T20:00:00.000Z",
      deliveredAt: "2027-04-03T18:00:00.000Z",
    };
    const text = w.bankAnswer({ ...paid, orders: [{ ...pickup, handedOver: null, toldAt: null, shipped }] });
    expect(text).toContain("Tracking number 9400 1000.");
    expect(text).toContain("USPS reports it as delivered on Saturday, April 3, 2027 at 1:00 pm.");
  });
  it("says when an answer is worth its fee", () => {
    expect(w.worthAnswering(1500 / (1929 + 1500))).toContain("about 4 of 10");
    expect(w.worthAnswering(1500 / (6400 + 1500))).toContain("about 2 of 10");
  });
});

describe("what broke at our own place", () => {
  const now = new Date("2027-04-15T14:12:00.000Z");
  const mistakes = (count: number) =>
    w.need(
      {
        kind: "mistakes",
        name: null,
        number: null,
        what: "POST /v1/shop/checkout",
        cents: null,
        count,
        since: "2027-04-15T12:12:00.000Z",
        until: null,
        timeZone,
      },
      now,
    );
  it("is one line, however many there are", () => {
    expect(mistakes(1)).toEqual({
      title: "Something of ours broke",
      sub: "POST /v1/shop/checkout, first 2 hours ago",
      button: "Look",
    });
    expect(mistakes(3).title).toBe("Three things of ours broke");
  });
});
