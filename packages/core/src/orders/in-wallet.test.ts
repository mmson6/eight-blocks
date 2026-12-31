import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type WalletOrder, walletShows } from "./in-wallet";

const CHICAGO = "America/Chicago";
const at = (text: string) => new Date(`${text}-05:00`);
const WED = plainDate("2027-04-21");
/** Tuesday to Saturday, 8:00 to 3:00, with a break at noon on Thursday. */
const shop = {
  timeZone: CHICAGO,
  hours: [
    { weekday: 2, opens: 480, closes: 900 },
    { weekday: 3, opens: 480, closes: 900 },
    { weekday: 4, opens: 480, closes: 720 },
    { weekday: 4, opens: 780, closes: 900 },
    { weekday: 5, opens: 480, closes: 900 },
  ],
  daysOff: [plainDate("2027-04-23")],
  otherDays: [],
};
const order = (o: Partial<WalletOrder>): WalletOrder => ({
  fulfillment: "pickup",
  status: "scheduled",
  statusSince: at("2027-04-19T12:00:00"),
  changeUntil: at("2027-04-18T18:00:00"),
  pickupFrom: at("2027-04-21T10:00:00"),
  holdUntil: null,
  ...o,
});
const ready = order({
  status: "ready",
  statusSince: at("2027-04-21T09:50:00"),
  holdUntil: plainDate("2027-04-28"),
});

describe("a pickup in a wallet", () => {
  it("names the day and the hours before the bag is there", () => {
    expect(walletShows(order({}), shop, false, at("2027-04-19T13:00:00"))).toEqual({
      face: { is: "coming", from: at("2027-04-21T10:00:00") },
      open: { day: WED, windows: [{ opens: 600, closes: 900 }] },
      keptUntil: null,
      turns: at("2027-04-21T10:00:00"),
    });
  });

  it("promises nothing anymore once the hour has passed without a word from the shop", () => {
    expect(walletShows(order({}), shop, false, at("2027-04-21T10:00:00"))).toMatchObject({
      face: { is: "coming", from: null },
      open: null,
    });
  });

  it("has the hours of the whole day while it is open, and those of the next one after that", () => {
    expect(walletShows(ready, shop, false, at("2027-04-21T11:00:00"))).toEqual({
      face: { is: "ready" },
      open: { day: WED, windows: [{ opens: 480, closes: 900 }] },
      keptUntil: "2027-04-28",
      turns: at("2027-04-21T15:00:00"),
    });
    // Closed since three. On Thursday they have a break.
    expect(walletShows(ready, shop, false, at("2027-04-21T15:00:00")).open).toEqual({
      day: "2027-04-22",
      windows: [
        { opens: 480, closes: 720 },
        { opens: 780, closes: 900 },
      ],
    });
    // Friday is a day off, and Saturday to Monday they are closed anyway.
    expect(walletShows(ready, shop, false, at("2027-04-22T16:00:00")).open?.day).toBe("2027-04-27");
  });

  it("goes on for the week in which the shop keeps it after its last day", () => {
    const late = { ...ready, status: "expired" as const, statusSince: at("2027-04-29T02:00:00") };
    expect(walletShows(late, shop, false, at("2027-04-30T09:00:00"))).toMatchObject({
      face: { is: "ready" },
      keptUntil: "2027-05-06",
    });
    expect(walletShows(late, shop, false, at("2027-05-08T09:00:00")).face).toEqual({
      is: "over",
      how: "given_up",
    });
  });

  it("is over when nobody has to come anymore", () => {
    const now = at("2027-04-22T09:00:00");
    const how = (o: Partial<WalletOrder>, isStopped = false) =>
      walletShows({ ...ready, ...o }, shop, isStopped, now).face;
    expect(how({ status: "fulfilled" })).toEqual({ is: "over", how: "picked_up" });
    expect(how({ status: "fulfilled", neverLeft: true })).toEqual({ is: "over", how: "replaced" });
    expect(how({ status: "fulfilled", neverLeft: true, newBagIsOff: true })).toEqual({
      is: "over",
      how: "cancelled",
    });
    expect(how({ status: "cancelled" })).toEqual({ is: "over", how: "cancelled" });
    expect(how({ status: "refunded" })).toEqual({ is: "over", how: "cancelled" });
    expect(how({ fulfillment: "shipping", status: "roasted" })).toEqual({ is: "over", how: "by_mail" });
    expect(how({}, true)).toEqual({ is: "over", how: "stopped" });
  });
});
