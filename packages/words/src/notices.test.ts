import { describe, expect, it } from "vitest";
import { shorten } from "./base";
import { notices, type OrderInNotice } from "./notices";

const order: OrderInNotice = {
  number: "EB-1042",
  shop: "Blue Door Roasters",
  timeZone: "America/Chicago",
  today: "2027-04-20",
  get: "pickup",
  bags: [{ name: "Ethiopia Guji Hambela", quantity: 1 }],
  roastOn: "2027-04-20",
  roastedOn: "2027-04-20",
  pickupFrom: "2027-04-21T15:00:00.000Z",
  arrives: null,
  holdUntil: "2027-04-28",
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
  closedDays: [],
};
const box: OrderInNotice = {
  ...order,
  get: "shipping",
  bags: [{ name: "Colombia Pink Bourbon", quantity: 2 }],
  pickupFrom: null,
  arrives: { from: "2027-04-22", until: "2027-04-23" },
};
const two = { ...order, bags: [...order.bags, ...box.bags] };
const NOON = new Date("2027-04-21T17:00:00Z");

describe("a notice about an order", () => {
  it.each([
    [
      notices.order_in([order, box]),
      "Order in",
      "Guji Hambela roasts Tue, Apr 20. Pink Bourbon roasts Tue, Apr 20.",
    ],
    [notices.order_in([two]), "Order in", "Guji Hambela and Pink Bourbon roast Tue, Apr 20."],
    [notices.order_in([{ ...order, roastOn: null }]), "Order in", "Blue Door sets your Guji Hambela aside."],
    [
      notices.just_roasted(order),
      "Just roasted",
      // Read on the next morning, "tomorrow" would be the wrong day.
      "Your Guji Hambela is ready Wednesday from 10:00 am.",
    ],
    [
      notices.just_roasted({ ...box, roastedOn: "2027-04-19" }),
      "Just roasted",
      "Your Pink Bourbon leaves with the mail and arrives Apr 22 to 23.",
    ],
    [
      notices.ready({ ...order, today: "2027-04-21" }, NOON),
      "Ready to pick up",
      "Your Guji Hambela is on the shelf. Blue Door is open until 3:00 pm.",
    ],
    // On Sunday evening. On Mondays and Tuesdays they are closed.
    [
      notices.ready({ ...two, today: "2027-04-25" }, new Date("2027-04-25T23:00:00Z")),
      "Ready to pick up",
      "Your coffee is on the shelf. Blue Door opens Wednesday at 8:00 am.",
    ],
    // The same evening, and they have Wednesday and Thursday off.
    [
      notices.ready(
        { ...two, today: "2027-04-25", closedDays: [{ from: "2027-04-28", until: "2027-04-29" }] },
        new Date("2027-04-25T23:00:00Z"),
      ),
      "Ready to pick up",
      "Your coffee is on the shelf. Blue Door opens Friday at 8:00 am.",
    ],
    [
      notices.ready(order, NOON, "longer"),
      "You have more time",
      "Blue Door keeps your Guji Hambela until Wednesday, April 28.",
    ],
    [
      notices.last_day(order, 900),
      "Last day to pick up",
      "Blue Door holds your Guji Hambela until 3:00 pm today.",
    ],
    [
      notices.picked_up(order, "2027-04-21T15:12:00Z"),
      "Picked up",
      "Blue Door handed over your Guji Hambela at 10:12 am. Was that you?",
    ],
    [
      notices.roast_moved({ ...order, roastOn: "2027-04-27" }),
      "New date from the roaster",
      "Blue Door roasts your Guji Hambela on Tuesday, April 27. Does that work for you?",
    ],
    [
      notices.box_late(box, { on: "2027-04-26", choose: false, goesBack: false }),
      "Your box is late",
      "Your Pink Bourbon arrives Monday.",
    ],
    // Days that are over say nothing.
    [
      notices.just_roasted({ ...order, today: "2027-04-23", isOverdue: true }),
      "Just roasted",
      "Your Guji Hambela is late. You hear from us when it is on the shelf.",
    ],
    [
      notices.just_roasted({ ...box, today: "2027-04-23", arrives: null, isOverdue: true }),
      "Just roasted",
      "Your Pink Bourbon is late. You hear from us when it leaves.",
    ],
    [
      notices.not_ready({ ...box, arrives: null }),
      "Your coffee is late",
      "It has not left Blue Door yet. Choose what happens now.",
    ],
    [notices.shipped(box, "2027-04-22"), "On its way", "Your Pink Bourbon arrives Thursday."],
    [
      notices.shipped(box, "2027-04-26", true),
      "On its way",
      "Your Pink Bourbon arrives Monday. That is later than planned.",
    ],
    // A gift is not a surprise for whoever sent it, and its note stays between the two.
    [
      notices.shipped({ ...box, gift: { to: "Min Park" } }),
      "On its way",
      "Your gift for Min arrives Apr 22 to 23.",
    ],
  ])("%j", (words, title, body) => {
    expect(words).toEqual({ title, body });
  });
});

describe("a notice about the shelf and the roasters", () => {
  const roast = { on: "2027-04-16", orderBy: "2027-04-15T23:00:00Z" };
  const low = {
    coffee: "Colombia Pink Bourbon",
    on: "2027-04-18",
    today: "2027-04-15",
    other: null,
    shop: "Cedar & Sons Coffee",
    timeZone: "America/Chicago",
    roast,
  };
  const day = { shop: "Blue Door Roasters", roastOn: "2027-04-16", timeZone: "America/Chicago" };
  it.each([
    [
      notices.runs_out(low),
      "Your Pink Bourbon runs out Sunday",
      "Cedar & Sons roasts it Friday. Order by 6:00 pm today.",
    ],
    [
      notices.runs_out({ ...low, other: "Ethiopia Guji Hambela", roast: null }),
      "Your Pink Bourbon runs out Sunday",
      "Cedar & Sons has Guji Hambela ready.",
    ],
    [
      notices.at_its_best({ coffee: "Ethiopia Guji Hambela", daysOld: 7 }),
      "Your Guji Hambela is at its best",
      "It rested for seven days. Make a cup today.",
    ],
    [
      notices.roast_day({ today: "2027-04-15", roasts: [{ ...day, orderBy: roast.orderBy }] }),
      "Blue Door roasts Friday",
      "Order by 6:00 pm today.",
    ],
    [
      notices.roast_day({
        today: "2027-04-15",
        roasts: [
          { ...day, orderBy: roast.orderBy },
          { ...day, shop: "Cedar & Sons Coffee", orderBy: "2027-04-15T17:00:00Z" },
        ],
      }),
      "2 roasters you follow roast Friday",
      "Blue Door and Cedar & Sons. The first orders close 12:00 pm today.",
    ],
    [
      notices.roast_day({
        today: "2027-04-15",
        roasts: [
          { ...day, orderBy: roast.orderBy },
          { ...day, roastOn: "2027-04-17", shop: "Cedar & Sons Coffee", orderBy: "2027-04-16T17:00:00Z" },
        ],
      }),
      "2 roasters you follow roast next",
      "Blue Door and Cedar & Sons. The first orders close 6:00 pm today.",
    ],
    [
      notices.coffee_news([{ name: "Ethiopia Yirgacheffe", shop: "North Branch Roasting", how: "new" }]),
      "New at North Branch",
      "Ethiopia Yirgacheffe.",
    ],
  ])("%j", (words, title, body) => {
    expect(words).toEqual({ title, body });
  });
});

it("a line that is too long ends after a word", () => {
  expect(shorten("Just off the drum: a washed Kenya.", 40)).toBe("Just off the drum: a washed Kenya.");
  expect(shorten("Just off the drum: a washed Kenya.", 20)).toBe("Just off the drum…");
  expect(shorten("  two \n lines ", 40)).toBe("two lines");
});
