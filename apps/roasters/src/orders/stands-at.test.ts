import type { ShopOrder, WorkLine } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { doneSays } from "./done-says";
import { standsAt } from "./stands-at";

// The first thing on the page of an order, and its line in the list of those that are over.

const zone = "America/Chicago";
const order = (more: object = {}): ShopOrder =>
  ({
    today: "2027-04-21",
    now: "2027-04-21T15:14:00Z",
    status: "placed",
    get: "pickup",
    called: "Dana Kim",
    customer: { name: "Dana Kim" },
    gift: null,
    asks: null,
    items: [{ stopped: false }],
    roastOn: "2027-04-22",
    roastedOn: null,
    pickupFrom: "2027-04-23T12:00:00Z",
    leavesOn: null,
    arrives: null,
    box: null,
    holdUntil: null,
    keptUntil: null,
    readyAt: null,
    replaces: null,
    newBagState: null,
    isReplaced: false,
    moneyInstead: false,
    stop: null,
    problems: [],
    history: [],
    can: [],
    money: null,
    ...more,
  }) as unknown as ShopOrder;
const says = (more: object = {}) => standsAt(order(more), zone).map((l) => [l.title, l.sub]);

describe("where an order stands", () => {
  it("names a day once, and says when a promise is over", () => {
    expect(says()).toEqual([
      ["Roasts tomorrow, Apr 22", "Ready Fri, Apr 23, 7:00 am"],
      ["Dana can still change it", "Until orders for this roast close"],
    ]);
    expect(says({ roastOn: "2027-05-04" })[0]?.[0]).toBe("Roasts Tue, May 4");
    const late = { roastOn: "2027-04-20", pickupFrom: "2027-04-21T12:00:00Z" };
    expect(says(late)).toEqual([
      ["It should have been roasted Tue, Apr 20", "Promised for Wed, Apr 21, 7:00 am"],
    ]);
    expect(says({ get: "shipping", status: "roasted", leavesOn: "2027-04-20" })[0]?.[1]).toBe(
      "The box should have left Tue, Apr 20",
    );
  });

  it("asks the one who gave a gift, and says what silence means", () => {
    const asks = {
      kind: "moved",
      answerBy: "2027-04-22T23:00:00Z",
      withoutAnswer: "refund",
      chosen: null,
    };
    const gift = { asks, gift: { to: "Min Park", waits: false }, called: "Min Park" };
    expect(says(gift)).toEqual([
      ["We asked Dana what to do", "Until Thu, 6:00 pm. Without an answer the money goes back"],
    ]);
  });

  it("all of it was stopped, or only one of two", () => {
    const [bad, good] = [{ stopped: true }, { stopped: false }];
    const stop = { id: "1", told: true, choice: null };
    expect(says({ status: "ready", items: [bad], stop })).toEqual([
      [
        "Its roast was stopped",
        "Nobody hands it over or mails it. Dana knows it, and chooses: a new bag or the money",
      ],
    ]);
    // For safety we look first, and nobody has written to them yet.
    expect(says({ status: "ready", items: [bad], stop: { ...stop, told: false } })[0]?.[1]).toBe(
      "Nobody hands it over or mails it. We look at this roast first, and then we write to Dana",
    );
    expect(says({ status: "ready", items: [bad, good], holdUntil: "2027-04-28" })[0]?.[0]).toBe(
      "On the shelf until Wed, Apr 28",
    );
    // They have chosen. Nothing about it is open anymore.
    const over = { status: "fulfilled", items: [bad], newBagState: "comes", isReplaced: true };
    expect(says(over)).toEqual([["They get another bag for it", "This one stays with you"]]);
  });

  it("does not say that they have it when we believed them that they do not", () => {
    const history = [
      { what: "handed_over", at: "2027-04-21T14:00:00Z", by: "Ana", proof: "name", note: null },
    ];
    expect(says({ status: "fulfilled", history })).toEqual([
      ["Dana picked it up at 9:00 am", "By Ana, by name"],
    ]);
    const problems = [{ kind: "given_to_someone_else", status: "approved" }];
    expect(says({ status: "fulfilled", history, problems, isReplaced: true, newBagState: "there" })).toEqual([
      ["Somebody else picked it up", "They got another bag for it"],
    ]);
  });

  it("names money only to whoever may see it, and pays nobody for a new bag", () => {
    const refunded = { status: "refunded", money: { receiveCents: 1695 } };
    expect(says(refunded)[0]?.[1]).toBe("That is on us. You are paid all the same");
    expect(says({ ...refunded, money: null })[0]?.[1]).toBe("This order is over");
    const nobody = { status: "expired", keptUntil: "2027-04-20" };
    expect(says(nobody)).toEqual([["Nobody came. It is yours now", "You are paid. This order is over"]]);
    expect(says({ ...nobody, replaces: "EB-1000" })[0]?.[1]).toBe("This order is over");
  });
});

describe("a line in the list of those that are over", () => {
  const line = (more: object = {}): WorkLine =>
    ({
      status: "fulfilled",
      get: "pickup",
      handed: null,
      neverLeft: false,
      moneyInstead: false,
      ...more,
    }) as never;
  const done = (more?: object) => doneSays(line(more), zone, "2027-04-21");
  it("says how it left, or that it never did", () => {
    const at = "2027-04-21T18:32:00Z";
    expect(done({ handed: { at, by: "Ana", how: "name" } })).toBe("1:32 pm, by name");
    expect(done({ handed: { at, by: null, how: "count" } })).toBe("Sometime on that day, by the count");
    expect(done({ neverLeft: true })).toBe("They get another bag for it");
    expect(done({ neverLeft: true, moneyInstead: true })).toBe("The money went back");
    expect(done({ get: "shipping" })).toBe("Delivered");
    const box = {
      get: "shipping",
      status: "shipped",
      arrives: { from: "2027-04-19", until: "2027-04-20" },
      box: { status: "in_transit", expectedOn: null },
    };
    expect(done(box)).toBe("Late in the mail. We look for it");
    expect(done({ ...box, box: { status: "late", expectedOn: "2027-04-23" } })).toBe(
      "Late. It arrives Fri, Apr 23 now",
    );
  });
});
