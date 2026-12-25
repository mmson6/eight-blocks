import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as w from "./index";

const today = "2027-04-15";
const timeZone = "America/Chicago";
const guji = {
  number: "HB-1042-A",
  coffee: "Ethiopia Guji Hambela",
  shop: "Blue Door Roasters",
  status: "placed",
  get: "pickup",
  roastOn: "2027-04-20",
  pickupFrom: "2027-04-21T15:00:00.000Z",
  holdUntil: "2027-04-28",
  arrives: null,
  closedOn: [1, 2],
};
const letter = { name: "Dana Kim", timeZone, today };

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
    const sql = readFileSync(
      new URL("../../../db/migrations/0024_ready_answers.sql", import.meta.url),
      "utf8",
    );
    const fields = [...sql.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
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
        number: "HB-1001-B",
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
      title: "Cedar & Sons missed “ready” on HB-1001-B",
      sub: "Due Wed, Apr 14, 10:00 am, marked ready yesterday, 3:40 pm",
    });
  });
  it("gives a box the whole day", () => {
    // Midnight after Wednesday.
    expect(need({ what: "shipping", since: "2027-04-15T05:00:00.000Z" })).toMatchObject({
      title: "Cedar & Sons did not ship HB-1001-B in time",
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
      sub: "Order HB-1001-B, $18.32, waiting 2 hours",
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
      "First order at Blue Door, brought by Hereabouts, early partner plan, 20%. We paid $3.00 of it, so we keep $1.40.",
    );
    expect(
      w.whyThisFee({
        ...order,
        discountCents: 0,
        fee: { acquisition: "roastery", seq: "repeat", plan: "Standard", bps: 1000, keepCents: 420 },
      }),
    ).toBe("Repeat order, brought by the shop, standard plan, 10%. We keep $4.20.");
    expect(w.whyThisFee({ ...order, newBagFor: "HB-1031" })).toBe(
      "A new bag for HB-1031. Free, so there is no commission.",
    );
  });
});
