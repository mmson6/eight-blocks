import { describe, expect, it } from "vitest";
import { patternOf, saidBy, withoutValues } from "./mistake";

describe("what a program said, without whom it hit", () => {
  it.each([
    ["TypeError: Cannot read properties of undefined (reading 'name')", null],
    ['duplicate key value violates unique constraint "orders_number_key"', null],
    ['invalid input syntax for type uuid: "Dana Kim"', "invalid input syntax for type uuid: (text)"],
    ["no account for dana.kim+coffee@example.com, sorry", "no account for (email), sorry"],
    ["fetch https://eightblocks.market/orders/EB-1042?key=abc failed", "fetch (address) failed"],
    ["no order 3fkd93kfjw03kfie83kd", "no order (key)"],
    ["card 4242424242424242 was refused", "card (number) was refused"],
    ["two\n  lines\tof it", "two lines of it"],
  ])("%s", (text, kept) => {
    expect(withoutValues(text)).toBe(kept ?? text);
  });

  it("is one short line", () => {
    const said = withoutValues("na ".repeat(400));
    expect(said).toHaveLength(240);
    expect(said.endsWith("…")).toBe(true);
  });

  it("names the kind of error, and the code of a database once", () => {
    expect(saidBy(new RangeError("too far"))).toBe("RangeError: too far");
    expect(saidBy(Object.assign(new Error("deadlock detected"), { code: "40P01" }))).toBe(
      "Error: deadlock detected (40P01)",
    );
    expect(saidBy(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(
      "Error: connect ECONNREFUSED",
    );
    expect(saidBy(Object.assign(new Error("odd"), { code: "with a space" }))).toBe("Error: odd");
    expect(saidBy({ email: "dana@example.com" })).toBe("Something was thrown that is no error: object");
  });
});

describe("the pattern of a page", () => {
  it("puts the name of each part in the place of its value", () => {
    expect(
      patternOf("/chicago/roasters/blue-door/coffees/guji?size=12", {
        market: "chicago",
        slug: "blue-door",
        coffee: "guji",
      }),
    ).toBe("/[market]/roasters/[slug]/coffees/[coffee]");
    expect(patternOf("/help/a/b", { rest: ["a", "b"], none: undefined })).toBe("/help/[rest]/[rest]");
  });

  it("keeps no key, also when nobody said which part is one", () => {
    expect(patternOf("/stop/eyJhbGciOi.J9x-3f")).toBe("/stop/…");
    expect(patternOf("/orders/EB-1042-A/report")).toBe("/orders/…/report");
    expect(patternOf(`/hi/${"abcdefghij".repeat(5)}`)).toBe("/hi/…");
    expect(patternOf("/dana@example.com")).toBe("/…");
    expect(patternOf("/%F0%9F%98%80")).toBe("/…");
  });

  it("takes the pattern of the server as it is", () => {
    const pattern = "/roaster/[slug]/numbers/[[...rest]]";
    expect(patternOf(pattern)).toBe(pattern);
    expect(patternOf("")).toBe("/");
  });

  it("is never endless", () => {
    expect(patternOf("/a".repeat(100)).split("/")).toHaveLength(13);
  });
});
