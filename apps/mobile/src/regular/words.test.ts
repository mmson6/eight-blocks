import { describe, expect, it } from "vitest";
import { howItStands, nextTurn, regularSays, roastsOn, turnSays } from "./words";

type Turn = NonNullable<ReturnType<typeof nextTurn>>;
const turn = (on: string, more: Partial<Turn> = {}): Turn => ({
  day: on,
  on,
  state: "planned",
  changeUntil: null,
  totalCents: null,
  ...more,
});
const first = turn("2027-04-30", { changeUntil: "2027-04-29T23:00:00Z" });
const order = (turns: Turn[]) => ({
  turns,
  today: "2027-04-27",
  timeZone: "America/Chicago",
  notNow: null,
  backOn: null,
});
const coffee = { shop: { name: "Cedar & Sons Coffee" } } as Parameters<typeof howItStands>[0]["coffee"];
const stands = (more: object) =>
  howItStands({
    state: "active",
    paused: null,
    notNow: null,
    backOn: null,
    lastDay: null,
    turns: [],
    today: "2027-04-27",
    coffee,
    ...more,
  });

describe("a regular order in words", () => {
  it("says how often and how much", () => {
    expect(regularSays({ everyWeeks: 2, quantity: 2 })).toBe("Every two weeks, 2 bags");
    expect(regularSays({ everyWeeks: 1, quantity: 1, state: "paused" })).toBe("Every week, paused, 1 bag");
  });

  it("says below each roast what can still be done", () => {
    const o = order([first, turn("2027-05-14")]);
    expect(o.turns.map((t) => turnSays(o, t))).toEqual(["Change until Thu, 6:00 pm", undefined]);
    const skipped = order([{ ...first, state: "skipped" }, turn("2027-05-14"), turn("2027-05-28")]);
    expect(skipped.turns.map((t) => turnSays(skipped, t))).toEqual(["Skipped", "Next one", undefined]);
    expect(nextTurn(skipped)?.on).toBe("2027-05-14");
    const failed = order([{ ...first, state: "card_failed" }]);
    expect(turnSays(failed, failed.turns[0] as Turn)).toBe("The card did not work");
  });

  it("promises no roast of a shop that is away, or of a coffee that is sold out", () => {
    const turns = [first, turn("2027-05-14"), turn("2027-05-28")];
    const away = { ...order(turns), notNow: "shop_away" as const, backOn: "2027-05-14" };
    expect(turns.map((t) => turnSays(away, t))).toEqual(["They are away", "They are away", undefined]);
    expect(nextTurn(away)?.on).toBe("2027-05-28");
    expect(stands(away)?.title).toBe("Cedar & Sons takes a break until Fri, May 14.");
    // They have not said when they are back.
    const open = { ...away, backOn: null };
    expect(turnSays(open, first)).toBe("If they are back by then");
    expect(stands(open)?.title).toBe("Cedar & Sons takes a break.");
    // They leave, and everybody who counts on this coffee reads it before the last day.
    const leaves = stands({ lastDay: "2027-05-15" });
    expect(leaves?.title).toBe("Cedar & Sons sells here until Sat, May 15.");
    expect(leaves?.text).toContain("nothing more is charged");
    // Nobody can begin again at a shop that has left.
    expect(stands({ state: "stopped" })?.text).toContain("You can start again any time.");
    const left = stands({ state: "stopped", lastDay: "2027-04-20" });
    expect(left?.text).toBe("Cedar & Sons does not sell here anymore. Nothing more is charged.");
    const soldOut = { ...order(turns), notNow: "sold_out" as const };
    expect(turnSays(soldOut, first)).toBe("If they have it by then");
    // Its money is set aside, so this one comes, whatever the shop does with the coffee now.
    const sure = turn("2027-04-30", { state: "set_aside", changeUntil: "2027-04-29T23:00:00Z" });
    for (const notNow of ["sold_out", "gone"] as const) {
      const o = { ...order([sure, turn("2027-05-14")]), notNow };
      expect(nextTurn(o)?.on).toBe("2027-04-30");
      expect(turnSays(o, sure)).toBe("Change until Thu, 6:00 pm");
      expect(turnSays(o, o.turns[1] as Turn)).toMatch(/^(If they have it by then|Only with another coffee)$/);
      expect(stands(o)?.text).toContain("Yours for Fri, Apr 30 still comes.");
    }
    const over = { ...order(turns), notNow: "gone" as const };
    expect(nextTurn(over)).toBeUndefined();
    expect(stands(over)?.does).toBe("coffee");
    expect(stands(over)?.text).toMatch(/Nothing is charged\. Pick another one/);
    // But nobody roasts it while they are away.
    const gone = { ...order([sure]), notNow: "shop_away" as const, backOn: "2027-05-14" };
    expect(turnSays(gone, sure)).toBe("They are away");
  });

  it("names the days of the roasts", () => {
    expect(roastsOn("Cedar & Sons Coffee", ["2027-04-16", "2027-04-30"])).toBe(
      "Cedar & Sons roasts it on Fridays",
    );
    expect(roastsOn("Blue Door Roasters", ["2027-04-20", "2027-04-22"])).toMatch(/^Blue Door roasts it Tue/);
  });

  it("says why nothing comes, and what helps", () => {
    expect(stands({})).toBeNull();
    expect(stands({ state: "paused", paused: { because: "customer", until: "2027-05-28" } })).toMatchObject({
      title: "Paused until Fri, May 28.",
      does: "resume",
    });
    expect(stands({ state: "paused", paused: { because: "customer", until: null } })?.title).toBe("Paused.");
    expect(stands({ state: "paused", paused: { because: "card", until: null } })?.does).toBe("card");
    expect(stands({ state: "paused", paused: { because: "coffee_gone", until: null } })?.does).toBe("coffee");
    expect(stands({ notNow: "sold_out" })?.title).toBe("Sold out right now.");
  });
});
