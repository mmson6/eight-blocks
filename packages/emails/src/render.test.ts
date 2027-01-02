import * as w from "@eightblocks/words";
import { describe, expect, it } from "vitest";
import {
  type Mail,
  newTime,
  nextSteps,
  nobodyCame,
  type OrderInMail,
  ready,
  receipt,
  render,
  shopNewOrder,
  shopQuestion,
  signInCode,
} from "./index";

const look = { webUrl: "https://eightblocks.market", postalAddress: "Eight Blocks LLC, PO Box 100" };
const guji: OrderInMail = {
  number: "EB-1042-A",
  shop: "Blue Door Roasters",
  timeZone: "America/Chicago",
  today: "2027-04-15",
  get: "pickup",
  bags: [
    {
      name: "Ethiopia Guji Hambela",
      size: "12 oz",
      grind: "whole_bean",
      quantity: 1,
      cents: 2200,
      photo: null,
    },
  ],
  roastOn: "2027-04-20",
  roastedOn: null,
  pickupFrom: "2027-04-21T15:00:00Z",
  address: "2451 N Milwaukee Ave",
  neighborhood: "Logan Square",
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
  week: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
  closedDays: [],
  otherDays: [],
  arrives: null,
  changeUntil: "2027-04-19T23:00:00Z",
  holdUntil: "2027-04-28",
  promises: {
    holdDays: 7,
    closedDays: 2,
    readyDays: 7,
    lateDays: 3,
    reportDays: 14,
    shopHours: 24,
    answerHours: 4,
  },
  name: "Dana Kim",
  code: "K7M4",
  url: "https://eightblocks.market/orders/EB-1042-A",
};
const pink: OrderInMail = {
  ...guji,
  number: "EB-1042-B",
  shop: "Cedar & Sons Coffee",
  get: "shipping",
  roastOn: "2027-04-16",
  arrives: { from: "2027-04-19", until: "2027-04-20" },
  changeUntil: "2027-04-15T23:00:00Z",
};

describe("emails", () => {
  it("the receipt says the same as the design, also as plain text", () => {
    const mail = receipt({
      number: "EB-1042",
      firstName: "Dana",
      orders: [guji, pink],
      money: [
        { label: "Coffee", amount: "$64.00" },
        { label: "Paid with Visa ending 6411", amount: "$67.46", kind: "total" },
      ],
      url: "https://eightblocks.market/r/x",
      notMeUrl: "https://eightblocks.market/r/x/not-me",
    });
    expect(mail.subject).toBe("Your coffee is in the next roast (EB-1042)");
    const { text, html } = render(mail, look);
    expect(text).toContain("Roasts Tue, Apr 20. Pick up from Wed, Apr 21, 10:00 am at 2451 N Milwaukee Ave.");
    expect(text).toContain("Roasts Fri, Apr 16. Arrives Apr 19 to 20.");
    expect(text).toContain(
      "You can cancel the Blue Door order until Mon, 6:00 pm and the Cedar & Sons order until 6:00 pm today.",
    );
    expect(text).toContain("Tell us: https://eightblocks.market/r/x/not-me");
    expect(html).toContain("Cedar &amp; Sons Coffee");
    expect(html).toContain("Eight Blocks LLC, PO Box 100");
  });

  it("nothing a person typed can become a tag or a link", () => {
    const evil = { ...guji, name: '<img src=x onerror="alert(1)">' };
    expect(render(ready(evil, "https://maps.example"), look).html).not.toContain("<img src=x");
  });

  it("ready, a new order, a code", () => {
    expect(render(ready(guji, "https://maps.example"), look).text).toContain("Held until: Wed, Apr 28");
    expect(render(ready(guji, "https://maps.example", "wrong_tap"), look).text).toContain("wrong tap");
    const shop = shopNewOrder(guji, { receivesCents: 1695, todayUrl: "https://a", settingsUrl: "https://b" });
    expect(shop.subject).toBe("New order for Tuesday’s roast");
    expect(render(shop, look).text).toContain("Dana K. ordered 1 bag.");
    expect(render(shop, look).text).toContain("You receive: $16.95");
    expect(signInCode("419027").subject).toBe("419 027 is your Eight Blocks code");
  });

  it("a bag from the shelf", () => {
    const shelf = { ...guji, roastOn: null, roastedOn: "2027-04-13", changeUntil: null };
    expect(nextSteps(shelf)).toBe("Roasted Tue, Apr 13. We write when it is set aside for you.");
    expect(shopNewOrder(shelf, { receivesCents: 1, todayUrl: "", settingsUrl: "" }).subject).toBe(
      "New order from your shelf",
    );
  });

  it("only mail that sells something can be stopped", () => {
    const mail = { subject: "x", blocks: [], why: "You follow Blue Door.", stopUrl: "https://stop" };
    expect(render(mail, look).text).toContain("Stop these emails: https://stop");
    expect(render({ subject: "x", blocks: [] }, look).text).not.toContain("Stop");
  });

  it("the short name of a shop", () => {
    expect(w.shortShop("Blue Door Roasters")).toBe("Blue Door");
    expect(w.shortShop("Cedar & Sons Coffee")).toBe("Cedar & Sons");
    expect(w.shortShop("Kedzie Roasting Works")).toBe("Kedzie Roasting");
    expect(w.shortShop("Coffee")).toBe("Coffee");
  });
});

describe("letters that count", () => {
  const two: OrderInMail = { ...guji, bags: guji.bags.map((b) => ({ ...b, quantity: 2 })) };
  const textOf = (mail: Mail) => render(mail, look).text;

  it("say another day when it is another day, and only the hour when it is not", () => {
    const later = (was: string) => textOf(newTime(guji, { was, hasFriend: false }));
    expect(later("2027-04-21T13:00:00Z")).toContain("ready on Wed, Apr 21, 10:00 am, not at 8:00 am.");
    expect(later("2027-04-20T15:00:00Z")).toContain("10:00 am, not on Tue, Apr 20, 10:00 am.");
  });

  it("speak of two bags as two", () => {
    const question = { kind: "not_found", handedOverAt: null, answerBy: "2027-04-22T15:00:00Z", url: "/p" };
    const [one, both] = [guji, two].map((o) => textOf(shopQuestion(o, question)));
    expect(one).toContain("Is this bag on your shelf?");
    expect(one).toContain("gets a new bag");
    expect(both).toContain("Are these bags on your shelf?");
    expect(both).toContain("gets two new bags");
    const over = { receivesCents: 4000, paidOn: "2027-05-03", keepUntil: "2027-05-05", url: "/o" };
    expect(textOf(nobodyCame(two, over))).toContain("After May 5 they are yours.");
  });
});
