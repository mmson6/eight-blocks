import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { STEPS, type Step, type StepAnswer, type StepKind, threeThings } from "./steps";

const MONDAY = plainDate("2027-04-12");
const step = (kind: StepKind, about: string, due: string | null, dollars: number | null = null): Step => ({
  kind,
  about,
  due: due ? plainDate(due) : null,
  worthCents: dollars === null ? null : cents(dollars * 100),
});
const answer = (
  kind: StepKind,
  about: string,
  said: "done" | "not_now",
  on: string,
  again: string | null = null,
): StepAnswer => ({
  kind,
  about,
  answer: said,
  on: plainDate(on),
  showAgainOn: again ? plainDate(again) : null,
});
const FOUND = [
  step("raise_price", "decaf", null, 40),
  step("page_date", "rwanda", "2027-04-28"),
  step("menu_order", "", null),
  step("sales_tax", "", "2027-04-20"),
  step("raise_price", "guji", null, 90),
  step("quiet_regulars", "", null, 160),
  step("order_green", "guji", "2027-04-19", 0),
  step("renewal", "insurance", "2027-07-01"),
];
const kinds = (steps: readonly Step[]) => steps.map((s) => (s.about ? `${s.kind} ${s.about}` : s.kind));

describe("threeThings", () => {
  it("puts what has a date first, the soonest first (Web 15.1 and 5.59)", () => {
    expect(kinds(threeThings(FOUND, [], MONDAY))).toEqual([
      "order_green guji",
      "sales_tax",
      "page_date rwanda",
    ]);
  });
  it("then the tips that are worth the most, never two of a kind", () => {
    const tips = FOUND.filter((s) => s.due === null);
    expect(kinds(threeThings(tips, [], MONDAY))).toEqual([
      "quiet_regulars",
      "raise_price guji",
      "menu_order",
    ]);
  });
  it("leaves alone what is too far away", () => {
    expect(threeThings([step("renewal", "insurance", "2027-07-01")], [], MONDAY)).toEqual([]);
  });
  it("keeps away for four weeks what got a “Not now”, or until the day the owner named", () => {
    const tip = [step("coffee_set", "", null, 50)];
    const notNow = [answer("coffee_set", "", "not_now", "2027-04-12")];
    expect(threeThings(tip, notNow, plainDate("2027-05-09"))).toEqual([]);
    expect(threeThings(tip, notNow, plainDate("2027-05-10"))).toHaveLength(1);
    const june = [answer("bill_jumped", "power", "not_now", "2027-04-12", "2027-06-01")];
    expect(threeThings([step("bill_jumped", "power", null)], june, plainDate("2027-05-31"))).toEqual([]);
  });
  it("a thing that is not done comes back every Monday, also when its day is over", () => {
    expect(kinds(threeThings([step("sales_tax", "", "2027-04-20")], [], plainDate("2027-04-26")))).toEqual([
      "sales_tax",
    ]);
  });
  it("an answer about one coffee says nothing about another", () => {
    const done = [answer("order_green", "guji", "done", "2027-04-12")];
    const both = [step("order_green", "guji", "2027-04-19"), step("order_green", "brazil", "2027-04-30")];
    expect(kinds(threeThings(both, done, plainDate("2027-04-19")))).toEqual(["order_green brazil"]);
  });
  it("only things that have to happen anyway are answered with “done”", () => {
    const done = Object.entries(STEPS).filter(([, s]) => s.quiet === "done");
    expect(done.map(([kind]) => kind)).toEqual([
      "order_green",
      "sales_tax",
      "income_tax",
      "tax_rate",
      "license",
    ]);
  });
});
