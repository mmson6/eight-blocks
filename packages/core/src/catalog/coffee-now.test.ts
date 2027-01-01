import { describe, expect, it } from "vitest";
import { coffeeNow, coffeeSteps } from "./coffee-now";

// It is Tuesday, April 20, 2027. The next roasts are on Thursday and on Tuesday.
const coffee = (o: Partial<Parameters<typeof coffeeNow>[0]> = {}) =>
  coffeeNow({
    status: "published",
    saleState: "on_sale",
    parts: [],
    without: null,
    roasts: ["2027-04-22", "2027-04-27"],
    ...o,
  });
const inside = (name: string, o: object = {}) =>
  ({ name, status: "published", saleState: "on_sale", ...o }) as const;
const out = { on: "2027-04-22", part: null };

describe("how a coffee stands, for its team", () => {
  it.each<[says: string, now: object, is: object, staff?: readonly string[]]>([
    ["on sale", coffee(), { is: "on_sale", next: "2027-04-22" }, ["out_once", "sold_out"]],
    ["on sale, and no roast is planned", coffee({ roasts: [] }), { is: "on_sale", next: null }, ["sold_out"]],
    [
      "sold out for one roast, as long as a tap waits for a signal",
      coffee({ without: out }),
      { is: "out_once", back: "2027-04-27" },
      ["sold_out"],
    ],
    [
      "the same when our server no longer counts that roast",
      coffee({ without: out, roasts: ["2027-04-27"] }),
      { is: "out_once", back: "2027-04-27" },
      ["sold_out"],
    ],
    ["and no other roast is planned", coffee({ without: out, roasts: [] }), { back: null }, ["sold_out"]],
    [
      "sold out, which goes before that",
      coffee({ saleState: "sold_out", without: out }),
      { is: "sold_out" },
      ["on_sale"],
    ],
    ["over", coffee({ saleState: "season_over" }), { is: "season_over" }, ["on_sale", "sold_out"]],
    [
      "a draft, whatever was said about it before",
      coffee({ status: "draft", saleState: "sold_out" }),
      { is: "draft" },
    ],
    [
      "a set with a coffee that is gone. It does not come back by a tap on the set",
      coffee({ parts: [inside("Guji"), inside("Rwanda", { saleState: "season_over" })] }),
      { is: "sold_out", part: "Rwanda" },
      ["sold_out"],
    ],
    [
      "a set with a coffee that is off the page",
      coffee({ parts: [inside("Guji", { status: "draft" })] }),
      { is: "sold_out", part: "Guji" },
      ["sold_out"],
    ],
  ])("%s", (_, now, is, staff) => {
    expect(now).toMatchObject(is);
    if (staff) expect(coffeeSteps(now as ReturnType<typeof coffee>, false)).toEqual(staff);
  });
  it("whoever leads the shop can say that it is over, and take it off the page", () => {
    expect(coffeeSteps(coffee(), true)).toEqual(["out_once", "sold_out", "season_over", "draft"]);
    expect(coffeeSteps(coffee({ saleState: "season_over" }), true)).toEqual(["on_sale", "sold_out", "draft"]);
  });
});
