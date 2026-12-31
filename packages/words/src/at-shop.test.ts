import { describe, expect, it } from "vitest";
import * as w from "./index";

// What a shop reads about one of its orders, above all about bags that must not leave it.

const bag = (name: string, stopped = false, quantity = 1) => ({ name, size: "12 oz", quantity, stopped });
const [guji, house] = [bag("Ethiopia Guji Hambela"), bag("House Espresso", false, 2)];
const [badGuji, badHouse] = [
  { ...guji, stopped: true },
  { ...house, stopped: true },
];

it("how many bags a report is about", () => {
  expect([w.bagsMeant(1, 2), w.bagsMeant(2, 2), w.bagsMeant(1, 1), w.bagsMeant(1, 0)]).toEqual([
    "1 of 2 bags",
    "2 bags",
    "",
    "",
  ]);
});

describe("a roast that was stopped", () => {
  it("one of two coffees stays, and the other one may go", () => {
    expect(w.isAllStopped([badGuji, house])).toBe(false);
    expect(w.staysHere([badGuji, house])).toBe(`The ${w.shortCoffee(guji.name)} stays here`);
    expect(w.staysHere([guji, badHouse])).toBe("The 2 bags of House Espresso stay here");
    expect(w.whyItStays([badGuji, house])).toBe("Its roast was stopped");
    expect(w.whyItStays([guji, badHouse])).toBe("Their roast was stopped");
    expect(w.bagsOnList(w.thatGo([badGuji, house]))).toBe("House Espresso, 12 oz × 2");
  });
  it("all of it stays, and then the page says that and not what else there is", () => {
    expect(w.isAllStopped([badGuji, badHouse])).toBe(true);
    expect(w.staysHere([badGuji, badHouse])).toBeNull();
    // Whoever looks for these bags has to read which ones they are.
    expect(w.thatGo([badGuji, badHouse])).toHaveLength(2);
    expect(w.staysHere([guji, house])).toBeNull();
    expect(w.isAllStopped([])).toBe(false);
  });
  it("a box that has its label already comes out of the mail", () => {
    const box = (why: Parameters<typeof w.keepBoxBack>[0]["why"], stays: readonly string[] = []) =>
      w.keepBoxBack({ why, name: "Dana K.", stays });
    expect(box("stopped", [guji.name])).toEqual({
      title: "Do not send Dana K.’s box",
      text: "Its roast was stopped. Take it out of the mail, and cancel its label",
    });
    expect(box("money_back").text).toMatch(/^The money went back\. /);
    expect(box("new_bag").text).toMatch(/^They get another bag for it\. /);
    expect(box("part", [guji.name])).toEqual({
      title: `Take the ${w.shortCoffee(guji.name)} out of Dana K.’s box`,
      text: "Its roast was stopped. The rest can go",
    });
    for (const why of ["stopped", "part", "money_back", "new_bag"]) expect(w.mustStay(why)).toBe(true);
    for (const other of [null, "late", "not_scanned", "new_address"]) expect(w.mustStay(other)).toBe(false);
  });
  it("a roast is stopped: what to do with its bags, and why", () => {
    const of = (kind: "quality" | "safety") =>
      w.offTheShelf({ kind, coffee: "Ethiopia Guji Hambela", roastedOn: "2027-04-20" });
    expect(of("safety")).toEqual({
      title: "Take the April 20 Guji Hambela off the shelf",
      why: "Nobody should drink it",
      text: "Nobody should drink it. Do not sell it, and do not hand it over",
    });
    expect(of("quality").text).toMatch(/^Its roast was stopped\. /);
  });
  it("says where the bags of a roast are that nobody packs", () => {
    expect(w.stayHere(1)).toBe("Its bag stays here. Nobody packs it");
    expect(w.stayHere(3)).toBe("Its 3 bags stay here. Nobody packs them");
  });
});

describe("what we asked them", () => {
  it("the second time silence is the money, and not the new day", () => {
    expect(w.ifSilent({ withoutAnswer: "new_day" })).toBe("Without an answer the new day counts");
    expect(w.ifSilent({ withoutAnswer: "refund" })).toBe("Without an answer the money goes back");
    expect(w.ifSilent({ withoutAnswer: "pick_up" })).toBe("Without an answer it waits on your shelf");
  });
  it("whoever gives a gift decides, and not whoever drinks it", () => {
    const [called, customer] = ["Min Park", { name: "Dana Kim" }];
    expect(w.decides({ called, customer, gift: {} })).toBe("Dana");
    expect(w.decides({ called, customer, gift: null })).toBe("Min");
    expect(w.decides({ called: "", customer, gift: null })).toBe("The customer");
  });
});

describe("bags from two roasts in one order", () => {
  it("each coffee names its own day, and one roast is named only once", () => {
    const [guji, brazil] = [{ roastedOn: "2027-04-20" }, { roastedOn: "2027-04-22" }];
    expect(w.fromRoast([guji, brazil], guji)).toBe(", from the Apr 20 roast");
    expect(w.fromRoast([guji, brazil], brazil)).toBe(", from the Apr 22 roast");
    expect(w.fromRoast([guji, guji], guji)).toBe("");
    // From the shelf, and nobody knows from when it is.
    expect(w.fromRoast([guji, { roastedOn: null }], { roastedOn: null })).toBe("");
  });
});

describe("what they want for a bag that stays", () => {
  const bad = { quantity: 1, stopped: true };
  const o = { called: "Dana Kim", customer: { name: "Dana Kim" }, gift: null, items: [bad] };
  const stop = { told: true, choice: null } as const;
  it("nobody has told them yet, they choose, or they have chosen", () => {
    expect(w.wantsForIt({ ...o, stop: { ...stop, told: false } })).toMatch(/^We look at this roast first/);
    expect(w.wantsForIt({ ...o, stop })).toBe("Dana knows it, and chooses: a new bag or the money");
    expect(w.wantsForIt({ ...o, stop: { ...stop, choice: "refund" } })).toBe("Dana took the money for it");
    expect(w.wantsForIt({ ...o, stop: { ...stop, choice: "new_bag" } })).toBe("Dana gets a new bag for it");
    // Two bags of it, and a third one of another roast.
    const items = [
      { ...bad, quantity: 2 },
      { quantity: 1, stopped: false },
    ];
    expect(w.wantsForIt({ ...o, items, stop })).toBe("Dana knows it, and chooses: new bags or the money");
    expect(w.wantsForIt({ ...o, items, stop: { ...stop, choice: "new_bag" } })).toBe(
      "Dana gets two new bags for it",
    );
  });
  it("beside one of two coffees, and not twice if it is the only one", () => {
    const refund = { ...stop, choice: "refund" } as const;
    expect(w.whyStopped({ ...o, stop: refund, items: [badGuji, house] })).toBe(
      "Its roast was stopped. Dana took the money for it",
    );
    expect(w.whyStopped({ ...o, stop, items: [badGuji] })).toBe("Its roast was stopped");
  });
});

describe("an order that ended in another way", () => {
  const problem = (kind: string, status = "approved") => ({ problems: [{ kind, status }] });
  it("we believed them that they do not have it", () => {
    expect(w.whoHasIt(problem("given_to_someone_else"))).toBe("somebody");
    expect(w.whoHasIt(problem("not_here"))).toBe("nobody");
    expect(w.whoHasIt(problem("not_here", "waits_for_shop"))).toBeNull();
    expect(w.whoHasIt(problem("stale"))).toBeNull();
  });
  it("names what they get instead", () => {
    const o = { newBagState: null, isReplaced: true, moneyInstead: false } as const;
    expect(w.theyGet({ ...o, newBagState: "comes" })).toBe("They get another bag for it");
    expect(w.theyGet({ ...o, newBagState: "off" })).toBe("The money for it went back");
    expect(w.theyGet({ ...o, moneyInstead: true })).toBe("The money went back");
    // One of two bags is replaced, and the box with the other one is on its way.
    expect(w.theyGet({ ...o, isReplaced: false, newBagState: "comes" })).toBeNull();
  });
  it("a box that should have left does not leave in the past", () => {
    expect(w.boxLeaves("2027-04-22", "2027-04-21")).toBe("The box leaves Thu, Apr 22");
    expect(w.boxLeaves("2027-04-20", "2027-04-21")).toBe("The box should have left Tue, Apr 20");
    expect(w.shouldHaveLeft("2027-04-20", "2027-04-21")).toBe(
      "It should have left on Tue, Apr 20. Print it first",
    );
    expect(w.shouldHaveLeft("2027-04-21", "2027-04-21")).toBe(
      "It should have left earlier today. Print it first",
    );
    expect(w.shouldHaveLeft(null, "2027-04-21")).toBe("It should have left. Print it first");
  });
});

describe("days for a line that stands alone", () => {
  it("names the date once", () => {
    const today = "2027-04-19";
    expect(w.whenAndDate(today, today)).toBe("today");
    expect(w.whenAndDate("2027-04-20", today)).toBe("tomorrow, Apr 20");
    expect(w.whenAndDate("2027-04-22", today)).toBe("Thursday, Apr 22");
    expect(w.whenAndDate("2027-04-27", today)).toBe(w.day("2027-04-27", today));
  });
  it("puts one dot behind a short name", () => {
    expect(w.withDot("Dana K.")).toBe("Dana K.");
    expect(w.withDot("Min")).toBe("Min.");
    expect(w.withDot("Back on Monday!")).toBe("Back on Monday!");
  });
});
