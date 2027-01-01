import type { Order, RoastLine, ShelfBag } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { sayings } from "./sayings";
import { pickupTurns, roastTurns, shelfTurns, type Turn } from "./turns";

const ZONE = "America/Chicago";
const SHOP = {
  slug: "blue-door",
  name: "Blue Door Roasters",
  timeZone: ZONE,
  // Wednesday to Sunday, 8:00 am to 3:00 pm.
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
  closedDays: [],
  otherDays: [],
};
/** Dana's Guji: ordered on Thursday, April 15, roasted on Tuesday, picked up from Wednesday, 10:00 am. */
const order = (o: Partial<Order> = {}): Order =>
  ({
    number: "EB-1001",
    state: { is: "in_a_roast", on: "2027-04-20", isOver: false, isOpen: true },
    get: "pickup",
    shop: SHOP,
    roastOn: "2027-04-20",
    pickupFrom: "2027-04-21T15:00:00.000Z",
    holdUntil: null,
    arrives: null,
    box: null,
    gift: null,
    isTest: false,
    items: [
      {
        name: "Ethiopia Guji Hambela",
        quantity: 1,
        look: { color: "peach", bag: "https://x/guji.webp" },
        stopped: false,
      },
    ],
    choice: null,
    stops: [],
    ...o,
  }) as unknown as Order;
const READY = { is: "ready", isLastDay: false } as const;
const at = (text: string) => new Date(`2027-04-${text}:00-05:00`);
/** What stands there at a moment. */
const then = <S>(turns: readonly Turn<S>[], when: Date): S | undefined =>
  turns.filter((t) => t.from <= when.getTime()).at(-1)?.says;
const line = (turns: ReturnType<typeof pickupTurns>, when: Date) => {
  const s = then(turns, when);
  return s && `${s.day} ${s.title}. ${s.line}`;
};

const roast = (slug: string, on: string, orderBy: string): RoastLine =>
  ({
    shop: { id: slug, slug, name: slug === "cedar" ? "Cedar & Sons Coffee" : "Blue Door Roasters" },
    timeZone: ZONE,
    on,
    orderBy,
    coffees: ["Colombia Pink Bourbon"],
    look: { color: "raspberry", bag: null },
  }) as unknown as RoastLine;
const ROASTS = [
  roast("cedar", "2027-04-16", "2027-04-15T23:00:00.000Z"),
  roast("blue-door", "2027-04-20", "2027-04-19T23:00:00.000Z"),
];

describe("somebody has to say how it goes on", () => {
  const now = at("15T09:41");
  const asks = (withoutAnswer: string) =>
    order({
      state: {
        is: "asks",
        about: "cannot_make",
        mayWait: withoutAnswer === "new_day",
        isPart: false,
        meanwhile: { is: "in_a_roast", on: "2027-04-20", isOver: false, isOpen: true },
      },
      choice: { kind: "cannot_make", withoutAnswer, answerBy: "2027-04-16T23:00:00.000Z" } as Order["choice"],
    });

  it("stands before everything else, and what was planned is not said anymore", () => {
    const ready = order({ number: "EB-1003", state: READY, holdUntil: "2027-04-28" });
    const turns = pickupTurns([ready, asks("refund")], [], now, true);
    expect(line(turns, now)).toBe(" Please choose. About your order from Blue Door");
    expect(then(turns, now)?.opens).toBe("/orders/EB-1001");
    expect(then(sayings([asks("refund")], now, true), now)).toBe(
      "Not yet. There is a question about your order from Blue Door. Please open the app and choose.",
    );
    // At 6:00 pm on the next day it goes on without them, and only the app knows how.
    expect(line(turns, at("16T18:01"))).toBe("17 Ready at Blue Door. Opens tomorrow, 8:00 am");
    expect(line(pickupTurns([asks("refund")], [], now, true), at("16T18:01"))).toBe(
      " Open the app once. Then this is right again",
    );
  });

  it("is no question when silence means yes", () => {
    expect(line(pickupTurns([asks("new_day")], [], now, true), now)).toMatch(/^20 Roasts Tuesday/);
  });

  it("a bag of a stopped roast is never called ready", () => {
    const stops = [{ id: "1", choice: null, chooseBy: "2027-04-17" }] as unknown as Order["stops"];
    const stays = (isTold: boolean) => ({ is: "stays_in_shop", isTold }) as const;
    const told = {
      is: "asks",
      about: "stop",
      mayWait: false,
      isPart: false,
      meanwhile: stays(true),
    } as const;
    const stopped = order({ state: told, holdUntil: "2027-04-28", stops });
    expect(line(pickupTurns([stopped], [], now, true), now)).toBe(
      " Please choose. About your order from Blue Door",
    );
    // Nobody has written to them yet what is wrong with it.
    expect(line(pickupTurns([{ ...stopped, state: stays(false), stops: [] }], [], now, true), now)).toBe(
      " Please wait. Blue Door looks at this roast first",
    );
  });
});

describe("my next pickup", () => {
  const now = at("15T09:41");
  it("counts down to the day, and never says that it is ready by itself", () => {
    const turns = pickupTurns([order()], ROASTS, now, true);
    expect(line(turns, now)).toBe("20 Roasts Tuesday. Pick up Wednesday, 10:00 am");
    expect(line(turns, at("19T12:00"))).toBe("20 Roasts tomorrow. Pick up Wednesday, 10:00 am");
    expect(line(turns, at("20T12:00"))).toBe("20 Roasts today. Pick up tomorrow, 10:00 am");
    expect(line(turns, at("21T09:00"))).toBe("21 Pick up today. From 10:00 am at Blue Door");
    // The hour is over, and nothing has come since.
    expect(line(turns, at("21T10:00"))).toBe("21 Wait for our notice. From Blue Door");
    expect(then(turns, now)?.opens).toBe("/orders/EB-1001");
  });

  it("says until when the door is open, once our news says that it is ready", () => {
    const ready = order({ state: READY, holdUntil: "2027-04-28" });
    const turns = pickupTurns([ready], [], at("21T10:12"), true);
    expect(line(turns, at("21T10:12"))).toBe("21 Ready at Blue Door. Open until 3:00 pm");
    expect(line(turns, at("21T15:01"))).toBe("22 Ready at Blue Door. Opens tomorrow, 8:00 am");
    expect(line(turns, at("22T08:00"))).toBe("22 Ready at Blue Door. Open until 3:00 pm");
    // Sunday after closing: on Monday and Tuesday the door stays closed.
    expect(line(turns, at("25T16:00"))).toBe("28 Ready at Blue Door. Opens Wednesday, 8:00 am");
    expect(line(turns, at("29T09:00"))).toBe(" Open the app once. Then this is right again");
  });

  it("a box on its way, and later than planned", () => {
    const box = order({
      get: "shipping",
      state: { is: "on_its_way", due: "2027-04-23", isNamed: false },
      pickupFrom: null,
      arrives: { from: "2027-04-23", until: "2027-04-24" },
    });
    const turns = pickupTurns([box], [], at("21T10:12"), true);
    expect(line(turns, at("21T10:12"))).toBe("23 Arrives Friday. From Blue Door");
    // We had promised Friday or Saturday.
    expect(line(turns, at("24T10:00"))).toBe("24 Arrives today. From Blue Door");
    expect(line(turns, at("25T10:00"))).toBe("24 On its way. It was due Sat, Apr 24");
  });

  it("what is ready goes before what comes, and a gift that waits for an address is not there", () => {
    const later = order({ number: "EB-1002" });
    const ready = order({ number: "EB-1003", state: READY, pickupFrom: "2027-04-30T15:00:00.000Z" });
    expect(then(pickupTurns([later, ready], [], now, true), now)?.opens).toBe("/orders/EB-1003");
    const gift = order({ state: { is: "waits_for_address" } });
    expect(then(pickupTurns([gift], ROASTS, now, true), now)?.title).toBe("Roasts tomorrow");
  });

  it("after two weeks without the app it says so, and no old day", () => {
    const turns = pickupTurns([order({ state: READY, holdUntil: null })], [], now, true);
    expect(line(turns, new Date("2027-05-20T12:00:00Z"))).toBe(
      " Open the app once. Then this is right again",
    );
    // An iPhone takes about as many as this without trouble.
    expect(turns.length).toBeLessThan(60);
  });
});

describe("the next roast", () => {
  const now = at("15T09:41");
  it("goes on to the next one when the time to order is over", () => {
    const turns = roastTurns(ROASTS, [], now, false);
    expect(line(turns, now)).toBe("16 Roasts tomorrow. Cedar & Sons, order by 6:00 pm");
    expect(line(turns, at("15T18:00"))).toBe("20 Roasts Tuesday. Blue Door, order by Mon, 6:00 pm");
    expect(line(turns, at("19T18:00"))).toBe(" Open the app once. Then this is right again");
  });
  it("only of the ones that somebody follows, if there are any", () => {
    expect(line(roastTurns(ROASTS, ["blue-door"], now, true), now)).toBe(
      "20 Roasts Tuesday. Blue Door, order by Mon, 6:00 pm",
    );
  });
  it("nothing is known", () => {
    expect(line(roastTurns([], [], now, false), now)).toBe(
      " Open the app once. Then the next roast stands here",
    );
  });
});

describe("the coffee at home", () => {
  const now = at("15T09:41");
  const bag = (o: Partial<ShelfBag> = {}): ShelfBag =>
    ({
      name: "Ethiopia Guji Hambela",
      look: { color: "peach", bag: null },
      state: "open",
      roastedOn: "2027-04-08",
      daysOld: 7,
      best: { from: "2027-04-15", until: "2027-05-06" },
      cups: 11,
      runsOutOn: "2027-04-20",
      ...o,
    }) as unknown as ShelfBag;
  it("gets a day older every night, and says when the last cups are left", () => {
    const turns = shelfTurns([bag()], now, ZONE, true);
    expect(then(turns, now)?.bags).toMatchObject([
      { name: "Guji Hambela", days: "7", state: "Best from today" },
    ]);
    expect(then(turns, at("16T00:30"))?.bags).toMatchObject([{ days: "8", state: "At its best" }]);
    expect(then(turns, at("20T08:00"))?.bags).toMatchObject([{ days: "12", state: "The last cups" }]);
    expect(then(turns, new Date("2027-05-01T12:00:00Z"))).toMatchObject({
      bags: [],
      line: "Open the app once",
    });
  });
  it("in the freezer nothing gets older", () => {
    const turns = shelfTurns([bag({ state: "frozen", runsOutOn: null })], now, ZONE, true);
    expect(then(turns, at("20T08:00"))?.bags).toMatchObject([{ days: "7", state: "Frozen" }]);
  });
  it("no bag at all", () => {
    expect(then(shelfTurns([], now, ZONE, true), now)).toMatchObject({
      line: "No bag at home. Scan one",
      opens: "/scan",
    });
    expect(then(shelfTurns([], now, ZONE, false), now)?.line).toBe("Open the app once and sign in");
  });
});

describe("what Siri says to “Is my coffee ready?”", () => {
  const says = (orders: readonly Order[], now: Date, when = now) => then(sayings(orders, now, true), when);

  it("says yes only after our news, and until when the door is open", () => {
    const ready = order({ state: READY, holdUntil: "2027-04-28" });
    const now = at("21T10:12");
    expect(says([ready], now)).toBe("Yes. It is ready at Blue Door. Open until 3:00 pm.");
    expect(says([ready], now, at("21T15:01"))).toBe(
      "Yes. It is ready at Blue Door. Opens tomorrow, 8:00 am.",
    );
  });

  it("says when, and never yes by itself", () => {
    const now = at("15T09:41");
    expect(says([order()], now)).toBe("Not yet. Roasts Tuesday. Pick up Wednesday, 10:00 am.");
    expect(says([order()], now, at("21T10:01"))).toBe(
      "It should be ready about now. We tell you as soon as we know.",
    );
    // Nobody has opened the app for two weeks.
    expect(says([order()], now, at("30T10:00"))).toBe("Please open the app once.");
  });

  it("knows nothing about an order of somebody who has none, or is signed out", () => {
    expect(says([], at("15T09:41"))).toBe("You have no order right now.");
    expect(then(sayings([], at("15T09:41"), false), at("15T09:41"))).toBe(
      "Please open Eight Blocks once and sign in.",
    );
  });
});
