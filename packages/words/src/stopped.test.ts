import { describe, expect, it } from "vitest";
import * as w from "./index";

// What stands on the page of an order whose roast was stopped, or that ended without a pickup. We only know what the shop has told us.

const stop = { id: "1", kind: "safety", choice: null, fineAgain: false } as const;
const order = (o: object = {}) => ({
  status: "ready",
  gotItAt: null,
  shippedAt: null,
  gift: null,
  items: [{ quantity: 1, stopped: true }],
  stops: [stop],
  ...o,
});
const guji = { coffee: "Guji", kind: "safety", fineAgain: false, bags: 1 } as const;

describe("a bag that nobody should drink", () => {
  it("stays in the shop, and whoever has it already reads what to do", () => {
    const o = order();
    expect(w.stays(o).text).toBe(
      "You choose: a new bag, or your money back. If you have it already, please do not drink it.",
    );
    expect(w.stoppedBag(guji, w.whereItIs(o))).toBe(
      "It stays in the shop. If you have it already, please do not drink it",
    );
    // Somebody else drinks a gift.
    const gift = order({ gift: { to: "Min Park", answeredBy: null, asked: null } });
    expect(w.stays(gift).text).toBe(
      "You choose: a new bag, or your money back. If Min has it already, please tell them not to drink it.",
    );
    expect(w.stoppedBag(guji, w.whereItIs(gift))).toBe(
      "It stays in the shop. If Min has it already, please tell them not to drink it",
    );
    const dull = order({ stops: [{ ...stop, kind: "quality" }] });
    expect(w.stays(dull).text).toBe("You choose: a new bag, or your money back.");
    expect(w.stoppedBag({ ...guji, kind: "quality" }, w.whereItIs(dull))).toBe("It stays in the shop");
    expect(w.stoppedBag({ ...guji, fineAgain: true }, w.whereItIs(o))).toBe("It stays in the shop");
  });

  it("says why an order is over that nobody has picked up", () => {
    const over = (o: Partial<Parameters<typeof w.overWithout>[0]>) =>
      w.overWithout({
        isReplaced: true,
        moneyInstead: false,
        newBags: [],
        gotItAt: null,
        shippedAt: null,
        get: "pickup",
        items: [{ stopped: false }],
        stops: [],
        gift: null,
        ...o,
      });
    expect(over({ items: [{ stopped: true }] })?.state).toBe("Stopped");
    expect(over({})).toMatchObject({ state: "Replaced", text: "This one never left the shop." });
    const gotItAt = "2027-04-21T16:02:00Z";
    expect(over({ gotItAt })?.state).toBe("Somebody else has it");
    expect(over({ gotItAt, get: "shipping" })?.state).toBe("It was not there");
    // The mail had it before the shop could keep it. Whoever finds a box at the door must not take it for the new one.
    const left = { get: "shipping", shippedAt: "2027-04-21T22:02:00Z", items: [{ stopped: true }] } as const;
    expect(over({ ...left, stops: [{ kind: "safety", fineAgain: false }] })).toMatchObject({
      state: "The first box comes all the same",
      title: "Please do not drink what is in it",
    });
    expect(over({ ...left, stops: [{ kind: "quality", fineAgain: false }] })?.title).toBe(
      "Keep it, or give it away",
    );
    // A gift is at the door of somebody else.
    const gift = { to: "Min Park" };
    expect(over({ ...left, gift, stops: [{ kind: "safety", fineAgain: false }] })?.title).toBe(
      "Please tell Min not to drink it",
    );
    expect(over({ ...left, gift, stops: [{ kind: "quality", fineAgain: false }] })?.title).toBe(
      "Min can keep it",
    );
    // The other one did not come either.
    expect(over({ moneyInstead: true })).toMatchObject({
      title: "Your money for it went back",
      text: "This one never left the shop.",
    });
    expect(over({ ...left, moneyInstead: true })?.text).toBe("Your money for it went back.");
    // They told us how it tasted, and the shop had forgotten to press.
    expect(over({ isReplaced: false })?.title).toBe("Your money for it went back");
    expect(over({ isReplaced: false, gotItAt })).toBeNull();
  });

  it("speaks of all of them if they bought more than one", () => {
    const two = order({ items: [{ quantity: 2, stopped: true }] });
    expect(w.stays(two)).toEqual({
      title: "These bags stay in the shop",
      text: "You choose: two new bags, or your money back. If you have them already, please do not drink them.",
    });
    const both = { ...guji, bags: 2 };
    expect(w.stoppedBag(both, w.whereItIs(two))).toBe(
      "They stay in the shop. If you have them already, please do not drink them",
    );
    const home = order({ status: "fulfilled", gotItAt: "2027-04-21T16:02:00Z" });
    expect(w.stoppedBag(both, w.whereItIs(home))).toBe(
      "Close them and throw them away. You do not have to bring them back",
    );
    expect(w.stoppedBag({ ...both, kind: "quality" }, w.whereItIs(home))).toBe(
      "Keep them, or give them away. Nothing to send back",
    );
    const money = "$48.00 goes back to Visa ending 6411";
    expect(w.hasChosen("new_bag", { bags: 2, money })).toEqual([
      "You asked for two new bags",
      "They are on their way",
    ]);
    expect(w.hasChosen("new_bag", { bags: 1, money })).toEqual([
      "You asked for a new bag",
      "It is on its way",
    ]);
    expect(w.hasChosenSays("new_bag", { bags: 1, money })).toBe("You asked for a new bag. It is on its way");
    expect(w.hasChosenSays("refund", { bags: 1, money })).toBe(`${money}, in 5 to 10 days`);
    expect(w.hasChosenSays("had_money", { bags: 1, money })).toBe(
      "You have had it back already, so there is nothing to choose",
    );
    expect([w.wantsNew(1, null), w.wantsNew(2, null)]).toEqual(["A new bag", "Two new bags"]);
    expect([w.wantsNew(1, "me"), w.wantsNew(2, "Min")]).toEqual([
      "Send me a new one instead",
      "Send Min two new ones instead",
    ]);
    expect(w.newBagIs({ state: "comes", bags: 2 })).toBe("Two new bags are on their way");
  });

  it("names the new bag that counts", () => {
    const [b, c] = [{ state: "off" } as const, { state: "comes" } as const];
    expect(w.lastNewBag([b, c])).toBe(c);
    expect(w.lastNewBag([c, b])).toBe(c);
    expect(w.lastNewBag([b])).toBe(b);
    expect(w.lastNewBag([])).toBeUndefined();
  });

  it("one of two coffees stayed when they picked up the other one", () => {
    const o = order({ status: "fulfilled", gotItAt: "2027-04-21T16:02:00Z" });
    const quality = { ...guji, kind: "quality" } as const;
    expect(w.stoppedBag(quality, w.whereItStayed(o, { stayed: true }))).toBe("It stays in the shop");
    expect(w.stoppedBag(quality, w.whereItStayed(o, { stayed: false }))).toContain("Keep it");
  });
});
