import type { RoastPlan } from "@eightblocks/contracts";
import { expect, it } from "vitest";
import { packStamp, planStamp } from "./stamps";

const coffee = (id: string, count: number) => ({
  id,
  greenGrams: 1000,
  batches: { count, eachGrams: 2130 },
  done: [] as object[],
});
const plan = (...coffees: ReturnType<typeof coffee>[]) => ({ coffees }) as unknown as RoastPlan;

it("a paper is old when an amount has changed, and not when a batch gets its tick", () => {
  const printed = planStamp(plan(coffee("guji", 2), coffee("rwanda", 1)));
  expect(planStamp(plan(coffee("rwanda", 1), { ...coffee("guji", 2), done: [{ number: 1 }] }))).toBe(printed);
  expect(planStamp(plan(coffee("guji", 3), coffee("rwanda", 1)))).not.toBe(printed);
  const bag = { item: "i1", bag: 1, size: "12 oz", grind: "drip", name: "Dana K.", packed: null };
  const list = (b: object) => ({ bagsToPack: [b] }) as unknown as RoastPlan;
  expect(packStamp(list({ ...bag, packed: { at: "now" } }))).toBe(packStamp(list(bag)));
  expect(packStamp(list({ ...bag, grind: "espresso" }))).not.toBe(packStamp(list(bag)));
});
