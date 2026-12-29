import { describe, expect, it, vi } from "vitest";

vi.mock("@eightblocks/phone/api/site", () => ({ SITE: "https://eightblocks.market" }));
const { fromOutside } = await import("./from-outside");

describe("a link from outside", () => {
  it("opens the page of the app, and a page of the website in the browser", () => {
    expect(fromOutside("https://eightblocks.market/orders/EB-1042?from=mail")).toEqual({
      open: "/order/EB-1042",
    });
    expect(fromOutside("/orders/EB-1042")).toEqual({ open: "/order/EB-1042" });
    expect(fromOutside("https://eightblocks.market/account/emails?x=1")).toEqual({
      web: "/account/emails?x=1",
    });
  });

  it("gives the bank back to the card sheet, and leaves what is not ours", () => {
    expect(fromOutside("eightblocks://stripe?redirect_status=succeeded")).toEqual({
      stripe: "eightblocks://stripe?redirect_status=succeeded",
    });
    const tool = "exp+eightblocks://expo-development-client/?url=http%3A%2F%2F10.0.0.2";
    expect(fromOutside(tool)).toEqual({ tool });
    expect(fromOutside("com.googleusercontent.apps.123:/oauth2redirect?code=4")).toEqual({
      nothing: true,
    });
  });

  it("opens what a widget, the search of the phone, the menu behind the icon and Siri ask for", () => {
    const opened = (page: string) => fromOutside(`eightblocks://open${page}`);
    expect(opened("/orders/EB-1042")).toEqual({ open: "/order/EB-1042" });
    expect(opened("/orders")).toEqual({ open: "/orders" });
    expect(opened("/shelf/again/blue-door/ethiopia-guji-hambela")).toEqual({
      open: "/buy-again?shop=blue-door&coffee=ethiopia-guji-hambela",
    });
    expect(opened("/shelf/bag_1")).toEqual({ open: "/shelf-bag/bag_1" });
    expect(opened("/shelf")).toEqual({ open: "/shelf" });
    expect(opened("/brew")).toEqual({ open: "/brew-now" });
    expect(opened("/scan")).toEqual({ open: "/scan" });
    expect(opened("/search")).toEqual({ open: "/search" });
    expect(opened("/")).toEqual({ open: "/" });
    expect(opened("")).toEqual({ open: "/" });
  });

  it("begins at the first page for words that are no address", () => {
    expect(fromOutside("http://[")).toEqual({ open: "/" });
  });
});
