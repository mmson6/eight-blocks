import { describe, expect, it } from "vitest";
import { sentence } from "./base";
import * as w from "./index";

const chicago = "America/Chicago";
const today = "2027-04-15"; // a Thursday

describe("dates and times, as in DESIGN.md", () => {
  it("days", () => {
    expect(w.day(today)).toBe("Thu, Apr 15");
    expect(w.day("2028-01-13", today)).toBe("Thu, Jan 13, 2028");
    expect(w.day("2028-01-04", "2027-12-28")).toBe("Tue, Jan 4");
    expect(w.day("2027-12-30", "2028-01-03")).toBe("Thu, Dec 30");
    expect(w.longDay("2027-04-20")).toBe("Tuesday, April 20");
    expect(w.dayNumber("2027-04-02")).toBe("2");
    expect(w.when("2027-04-16", today)).toBe("tomorrow");
    expect(w.when("2027-04-20", today)).toBe("Tuesday");
    expect(w.when("2027-04-22", today)).toBe("Thu, Apr 22");
    // For what somebody may read a day later.
    expect([today, "2027-04-16", "2027-04-20", "2027-04-22"].map((d) => w.onDay(d, today))).toEqual([
      "today",
      "Friday",
      "Tuesday",
      "Thu, Apr 22",
    ]);
  });

  it("a weekday alone only while it can be one day", () => {
    // A shop that roasts once a week: on this Thursday its next roast is on a Thursday.
    expect(w.nearDay("2027-04-21", today)).toBe("Wednesday");
    expect(w.nearDay("2027-04-22", today)).toBe("Thu, Apr 22");
    expect(w.nearDay("2027-04-09", today)).toBe("Friday");
    expect(w.nearDay("2027-04-08", today)).toBe("Thu, Apr 8");
    expect(w.roastOf("2027-04-20", today)).toBe("Tuesday’s roast");
    expect(w.roastOf("2027-04-22", today)).toBe("the roast on Thu, Apr 22");
  });

  it("some days in a row", () => {
    expect(w.days("2027-04-19", "2027-04-20")).toBe("Apr 19 to 20");
    expect(w.days("2027-04-30", "2027-05-02")).toBe("Apr 30 to May 2");
    expect(w.daysInFull("2027-04-19", "2027-04-20")).toBe("Mon, Apr 19 to Tue, Apr 20");
  });

  it("moments at the shop, not at the server", () => {
    const at = "2027-04-21T15:00:00Z";
    expect(w.time(at, chicago)).toBe("10:00 am");
    expect(w.dayAndTime(at, chicago)).toBe("Wed, Apr 21, 10:00 am");
    expect(w.deadline("2027-04-19T23:00:00Z", chicago, today)).toBe("Mon, 6:00 pm");
    expect(w.deadline("2027-04-15T23:00:00Z", chicago, today)).toBe("6:00 pm today");
    expect(w.deadline("2027-05-03T23:00:00Z", chicago, today)).toBe("Mon, May 3, 6:00 pm");
    expect(w.dayAt("2027-04-16T02:00:00Z", chicago)).toBe(today);
    expect(w.clock(0)).toBe("12:00 am");
    expect(w.clock(12 * 60 + 5)).toBe("12:05 pm");
  });

  it("opening hours in as few words as possible", () => {
    const open = (days: number[], opens: number, closes: number) =>
      days.map((weekday) => ({ weekday, opens: opens * 60, closes: closes * 60 }));
    expect(w.openingHours(open([0, 3, 4, 5, 6], 8, 15))).toEqual(["Wed to Sun, 8:00 am to 3:00 pm"]);
    expect(w.openingHours([...open([1, 2, 3, 4, 5], 7, 16), ...open([6, 0], 8, 15)])).toEqual([
      "Mon to Fri, 7:00 am to 4:00 pm",
      "Sat and Sun, 8:00 am to 3:00 pm",
    ]);
    expect(w.openingHours(open([0, 1, 2, 3, 4, 5, 6], 8, 15))).toEqual(["Every day, 8:00 am to 3:00 pm"]);
    expect(w.openingHours([...open([1, 3], 8, 12), ...open([1], 14, 18)])).toEqual([
      "Mon, 8:00 am to 12:00 pm and 2:00 pm to 6:00 pm",
      "Wed, 8:00 am to 12:00 pm",
    ]);
    expect(w.openingHours([])).toEqual([]);
  });

  it("the next time a door is open, and no day off counts", () => {
    const hours = [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: 900 }));
    const next = (at: string, closed: w.ClosedDays[] = []) => {
      const door = w.openNext(hours, at, chicago, closed);
      return door && [door.day, door.now];
    };
    const [morning, evening] = ["2027-04-15T14:00:00Z", "2027-04-15T23:00:00Z"];
    expect(next(morning)).toEqual([today, true]);
    expect(next(evening)).toEqual(["2027-04-16", false]);
    expect(next(morning, [{ from: today, until: today }])).toEqual(["2027-04-16", false]);
    expect(next(evening, [{ from: "2027-04-16", until: "2027-04-18" }])).toEqual(["2027-04-21", false]);
    // Away for three weeks: the first day after it, and not "nobody knows".
    expect(next(evening, [{ from: "2027-04-16", until: "2027-05-09" }])).toEqual(["2027-05-12", false]);
    expect(w.openNext([], morning, chicago)).toBeNull();
  });

  it("days off beside the hours of a week", () => {
    const closed = [
      { from: "2027-04-20", until: "2027-04-20" },
      { from: "2027-04-14", until: "2027-04-16" },
      { from: "2027-05-31", until: "2027-05-31" },
      { from: "2027-04-01", until: "2027-04-02" },
    ];
    expect(w.closedLines(closed, today)).toEqual(["Closed through Fri, Apr 16", "Closed Tue, Apr 20"]);
    expect(w.closedLines([{ from: today, until: today }], today)).toEqual(["Closed today"]);
    expect(
      w.doorLines({ week: [{ weekday: 4, opens: 480, closes: 900 }], closedDays: closed }, today),
    ).toEqual(["Thu, 8:00 am to 3:00 pm", "Closed through Fri, Apr 16", "Closed Tue, Apr 20"]);
  });

  it("the sentence of a closed day stands once, beside the word that it is closed", () => {
    const shut = (day: string, note: string | null) => ({ day, note, isDifferent: true, windows: [] });
    const closedDays = [{ from: "2027-04-20", until: "2027-04-21" }];
    const lines = (...otherDays: w.SingleDay[]) => w.doorLines({ week: [], closedDays, otherDays }, today);
    expect(lines(shut("2027-04-20", "Spring break"), shut("2027-04-21", "Spring break"))).toEqual([
      "Closed Tue, Apr 20 to Wed, Apr 21. Spring break.",
    ]);
    // Two sentences: each beside its own day.
    expect(lines(shut("2027-04-20", "Spring break"), shut("2027-04-21", "The power is out."))).toEqual([
      "Closed Tue, Apr 20 to Wed, Apr 21",
      "Tue, Apr 20: Spring break.",
      "Wed, Apr 21: The power is out.",
    ]);
    // Only a sentence, and the door is open.
    expect(lines({ day: today, note: "Use the side door", isDifferent: false, windows: [] })).toEqual([
      "Closed Tue, Apr 20 to Wed, Apr 21",
      "Today: Use the side door.",
    ]);
  });

  it("says what is different on one day", () => {
    const at = (how: w.DoorOfDay["how"], windows: w.DoorOfDay["windows"], on = "2027-04-25") =>
      w.doorSays({ on, how, windows }, today);
    const door = [{ opens: 540, closes: 840 }];
    expect(at("closed", [])).toBe("is closed on Sunday, April 25");
    expect(at("closed_after_all", [])).toBe("is closed on Sunday, April 25 after all");
    expect(at("earlier", door, today)).toBe("closes at 2:00 pm today");
    expect(at("later", door)).toBe("opens at 9:00 am on Sunday, April 25");
    // A day on which it is closed in other weeks.
    expect(at("extra", door)).toBe("is open on Sunday, April 25, from 9:00 am to 2:00 pm");
    expect(at("extra", door, today)).toBe("is open today from 9:00 am to 2:00 pm");
    expect(at("as_usual", door)).toBe("is open on Sunday, April 25 after all");
  });
});

describe("amounts and lists", () => {
  it("so many bags of a size, and a set that has a number in its size already", () => {
    expect(w.sizeTimes({ size: "12 oz", quantity: 1 })).toBe("12 oz");
    expect(w.sizeTimes({ size: "12 oz", quantity: 2 })).toBe("12 oz × 2");
    expect(w.sizeTimes({ size: "2 × 6 oz", quantity: 1 })).toBe("2 × 6 oz");
    expect(w.sizeTimes({ size: "2 x 6 oz", quantity: 2 })).toBe("2 x 6 oz, 2 sets");
  });

  it("money", () => {
    expect(w.usd(1933)).toBe("$19.33");
    expect(w.usd(-300)).toBe("−$3.00");
    expect(w.usd(123_456_7)).toBe("$12,345.67");
    expect(w.price(2200)).toBe("$22");
    expect(w.price(2250)).toBe("$22.50");
    expect(w.dollars(1007.13)).toBe("$1,007");
    expect(w.dollars(-88)).toBe("−$88");
    expect(w.percent(150)).toBe("1.5%");
  });

  it("rounds what a shop reached, but never over its goal", () => {
    expect(w.reached(9688, 9500, "more")).toBe("97%");
    expect(w.reached(9496, 9500, "more")).toBe("94.96%");
    expect(w.reached(9460, 9500, "more")).toBe("94.6%");
    expect(w.reached(8636, 9500, "more")).toBe("86%");
    expect(w.reached(714, 250, "less")).toBe("7.1%");
    expect(w.reached(253, 250, "less")).toBe("2.53%");
    expect(w.reached(0, 250, "less")).toBe("0%");
  });

  it("counts, lists and names", () => {
    expect(w.count(1, "bag")).toBe("1 bag");
    expect(w.count(1200, "bag")).toBe("1,200 bags");
    expect(w.list(["a"])).toBe("a");
    expect(w.list(["a", "b", "c"])).toBe("a, b and c");
    expect(w.shortName("Dana Kim")).toBe("Dana K.");
    expect(w.shortName("Prince")).toBe("Prince");
    // On the bag, too, until there is another Dana K. on the shelf. One person with two orders is no such case.
    expect(w.nameOnBag("dana kim", ["Lee Park", "Dana Kim"])).toBe("Dana K.");
    expect(w.nameOnBag("dana kim", ["Dana Kang"])).toBe("Dana Kim");
    expect(w.nameOnBag("Dr. Dana Kim", ["Dana Kim Jr."])).toBe("Dana K.");
    expect(w.nameOnBag("Fullerton Studio", ["Dana Kim"])).toBe("Fullerton Studio");
    expect(w.shortName("Kim, Dana")).toBe("Dana K.");
    expect(w.shortName("Dana Kim, Jr.")).toBe("Dana K.");
    expect(w.shortName("Dana K.")).toBe("Dana K.");
    expect(w.hiddenEmail("hello@halstedstreetcoffee.example")).toBe("h•••@halstedstreetcoffee.example");
    expect(w.hiddenPhone("+1 773-555-0187")).toBe("(773) •••-0187");
    expect(w.phoneNumber("773.555.0187")).toBe("(773) 555-0187");
    expect(w.firstName(" Dana Kim ")).toBe("Dana");
    expect(["dana kim", "DANA KIM", "Dr. Dana Kim", "Kim, Dana", "Dana K."].map(w.firstName)).toEqual(
      Array(5).fill("Dana"),
    );
    // "Mom sent you coffee" would be half of it, and "The says where it goes" is nobody.
    for (const whole of [
      "Mom and Dad",
      "The Kims",
      "My sister Ana",
      "Aunt Rosa",
      "Fullerton Studio",
      "김 정은",
    ])
      expect([w.firstName(whole), w.shortName(whole)]).toEqual([whole, whole]);
    // Two names from Vietnam.
    expect(["My Nguyen", "The Hoang"].map(w.shortName)).toEqual(["My N.", "The H."]);
    expect(w.firstName("")).toBe("");
    expect(sentence("jasmine, peach")).toBe("Jasmine, peach");
  });

  it("the other orders of one payment, when one of them is cancelled", () => {
    const [blue, north] = ["Blue Door Roasters", "North Branch Coffee"];
    expect(w.notAffected([], blue)).toBe("");
    expect(w.notAffected([north], blue)).toBe("Your North Branch order is not affected.");
    // A new bag is an order of its own, so a shop can stand there twice.
    expect(w.notAffected([blue], blue)).toBe("Your other Blue Door order is not affected.");
    expect(w.notAffected([north, blue, blue], blue)).toBe(
      "Your other Blue Door and North Branch orders are not affected.",
    );
    expect(w.notAffected([blue, blue], north)).toBe("Your Blue Door orders are not affected.");
  });

  it("a coffee in two sizes or two grinds is one coffee in a sentence", () => {
    const guji = { name: "Ethiopia Guji Hambela", size: "12 oz", grind: "drip", quantity: 1 };
    const large = { ...guji, size: "2 lb", grind: "whole_bean", quantity: 2 };
    const marcala = { ...guji, name: "Honduras Marcala" };
    expect(w.eachCoffee([guji, marcala, large])).toEqual([
      { name: "Ethiopia Guji Hambela", quantity: 3 },
      { name: "Honduras Marcala", quantity: 1 },
    ]);
    expect(w.bagsLine([guji])).toBe("Guji Hambela, 12 oz, drip");
    expect(w.bagsLine([guji, large])).toBe("3 × Guji Hambela");
    expect(w.bagsLine([guji, marcala, large])).toBe("3 × Guji Hambela and Honduras Marcala");
    expect(w.whichOne(guji, [guji, large])).toBe("Ethiopia Guji Hambela, 12 oz");
    expect(w.whichOne(guji, [guji, marcala])).toBe("Ethiopia Guji Hambela");
    const moved = { on: "2027-04-29", today: "2027-04-24", timeZone: "America/Chicago", arrives: null };
    const twice = { ...moved, moved: ["Guji", "Guji"], isAll: true, ready: "2027-04-30T15:00:00Z" };
    expect(w.roastsNow(twice)).toBe("Your Guji now roasts Thu, Apr 29 and is ready Fri, Apr 30, 10:00 am.");
  });

  it("what a payout is for", () => {
    expect(w.payoutFor({ orders: 1, businessesCents: 0 })).toBe("1 order");
    expect(w.payoutFor({ orders: 2, businessesCents: 5368 })).toBe(
      "2 orders and invoices that businesses paid",
    );
    expect(w.payoutFor({ orders: 0, businessesCents: 5368 })).toBe("invoices that businesses paid");
    expect(w.payoutFor({ orders: 0, businessesCents: 0 })).toBe("corrections of older weeks");
  });

  it("weights and distances", () => {
    expect(w.weight(340)).toBe("12 oz");
    expect(w.weight(907)).toBe("2 lb");
    expect(w.weight(2268)).toBe("5 lb");
    expect(w.miles(0.02)).toBe("0.1 mi");
    expect(w.miles(12.3)).toBe("12 mi");
  });

  it("the number of a parcel, as it stands on the label", () => {
    expect(w.inFours("9400100000000000000001")).toBe("9400 1000 0000 0000 0000 01");
    expect(w.inFours("9400")).toBe("9400");
  });

  it("words of a shop in the middle of a line, and initials stay as they are", () => {
    expect(w.goesOn("Bags for March")).toBe("bags for March");
    expect(w.goesOn("DHL to Milwaukee")).toBe("DHL to Milwaukee");
    expect(["Rent", "Your own pay", "ComEd", "Google Workspace", "DHL"].map(w.costInLine)).toEqual([
      "rent",
      "your own pay",
      "ComEd",
      "Google Workspace",
      "DHL",
    ]);
  });

  it("one thing needs a signal, and several need one", () => {
    expect(
      ["Your payouts", "The tablets of the shop", "The other days", "The list of bags", "Last week"]
        .concat("What each bag leaves")
        .map(w.needsSignal),
    ).toEqual([
      "Your payouts need a signal.",
      "The tablets of the shop need a signal.",
      "The other days need a signal.",
      "The list of bags needs a signal.",
      "Last week needs a signal.",
      "What each bag leaves needs a signal.",
    ]);
  });

  it("words from a list, and a key we do not know stays readable", () => {
    expect(w.grind("french_press")).toBe("French press");
    expect(w.taste("bold_dark")).toBe("Bold and dark");
    // The sign for the door, in the words of the shop.
    expect(w.stopSays("quality", "It tastes of smoke.")).toEqual(["It tastes of smoke."]);
    expect(w.stopSays("safety", "It smells odd.")).toEqual(["Please do not drink it.", "It smells odd."]);
    expect(w.stopSays("safety", w.stopText("safety", "Guji", "April 20"))).toHaveLength(1);
    // Orders, points and invoices of last year stand in the same list as those of this one.
    expect(w.monthDay("2026-09-20")).toBe("Sep 20");
    expect(w.monthDay("2026-09-20", "2027-04-15")).toBe("Sep 20, 2026");
    expect(w.monthDay("2026-12-29", "2027-01-03")).toBe("Dec 29");
    // A small shop files its sales tax once a year.
    expect(w.periodShort("2027-01-01", "2027-03-31")).toBe("January to March");
    expect(w.periodShort("2027-04-01", "2027-04-30")).toBe("April");
    expect(w.periodShort("2027-01-01", "2027-12-31")).toBe("all of 2027");
    // Words that came after this version of an app.
    expect(w.grind("cold_brew")).toBe("cold brew");
    expect(w.taste("wild_funky")).toBe("Wild funky");
    expect(w.roleName("night_shift")).toBe("Night shift");
  });
});
