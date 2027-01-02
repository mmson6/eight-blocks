import { describe, expect, it } from "vitest";
import { fromOutside } from "./from-outside";

describe("a link from outside of the app", () => {
  it("opens a page behind a widget, and the shop that it is about", () => {
    expect(fromOutside("eightblocksroasters://open/roast?shop=blue-door")).toEqual({
      open: "/roast",
      shop: "blue-door",
    });
    expect(fromOutside("eightblocksroasters://open/scan")).toEqual({ open: "/scan" });
    expect(fromOutside("eightblocksroasters://open/something-old")).toEqual({ open: "/" });
  });
  it("leads from a notice to the same page in here", () => {
    expect(fromOutside("/roaster/blue-door/orders/EB-1042")).toEqual({
      open: "/order/EB-1042",
      shop: "blue-door",
    });
    expect(fromOutside("https://eightblocks.market/roaster/blue-door/payouts")).toEqual({
      open: "/payouts",
      shop: "blue-door",
    });
  });
  it("leaves alone what belongs to another part of the app", () => {
    expect(fromOutside("com.googleusercontent.apps.1:/oauth2redirect?code=4")).toEqual({ nothing: true });
    expect(fromOutside("msauth://back")).toEqual({ nothing: true });
  });
});
