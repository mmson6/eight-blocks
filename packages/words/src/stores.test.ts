import { describe, expect, it } from "vitest";
import { storeLinks } from "./stores";

const none = { ios: "", android: "" };

describe("where our apps are", () => {
  it("says nothing until one of them is in a store", () => {
    expect(storeLinks("roasters", { customers: none, roasters: none })).toEqual([]);
  });
  it("names only the store in which it is", () => {
    const stores = { customers: none, roasters: { ios: "https://apps.apple.com/app/id1", android: "" } };
    expect(storeLinks("roasters", stores)).toEqual([
      { name: "For iPhone and iPad", to: "https://apps.apple.com/app/id1" },
    ]);
    expect(storeLinks("customers", stores)).toEqual([]);
  });
});
