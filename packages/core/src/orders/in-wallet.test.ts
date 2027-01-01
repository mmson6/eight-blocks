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
const coming: WalletOrder = {
  state: { is: "in_a_roast", on: "2027-04-20", isOver: false, isOpen: false },
  get: "pickup",
  pickupFrom: at("2027-04-21T10:00:00"),
  holdUntil: null,
};
const ready: WalletOrder = {
  ...coming,
  state: { is: "ready", isLastDay: false },
  holdUntil: plainDate("2027-04-28"),
};

describe("a pickup in a wallet", () => {
  it("names the day and the hours before the bag is there", () => {
    expect(walletShows(coming, shop, at("2027-04-19T13:00:00"))).toEqual({
      face: { is: "coming", from: at("2027-04-21T10:00:00") },
      open: { day: WED, windows: [{ opens: 600, closes: 900 }] },
      keptUntil: null,
      turns: at("2027-04-21T10:00:00"),
    });
  });

  it("promises nothing anymore once the hour has passed without a word from the shop", () => {
    expect(walletShows(coming, shop, at("2027-04-21T10:00:00"))).toMatchObject({
      face: { is: "coming", from: null },
      open: null,
    });
  });

  it("has the hours of the whole day while it is open, and those of the next one after that", () => {
    expect(walletShows(ready, shop, at("2027-04-21T11:00:00"))).toEqual({
      face: { is: "ready" },
      open: { day: WED, windows: [{ opens: 480, closes: 900 }] },
      keptUntil: "2027-04-28",
      turns: at("2027-04-21T15:00:00"),
    });
    // Closed since three. On Thursday they have a break.
    expect(walletShows(ready, shop, at("2027-04-21T15:00:00")).open).toEqual({
      day: "2027-04-22",
      windows: [
        { opens: 480, closes: 720 },
        { opens: 780, closes: 900 },
      ],
    });
    // Friday is a day off, and Saturday to Monday they are closed anyway.
    expect(walletShows(ready, shop, at("2027-04-22T16:00:00")).open?.day).toBe("2027-04-27");
  });

  it("goes on for the week in which the shop keeps it after its last day", () => {
    const late = { ...ready, state: { is: "still_there", until: "2027-05-06" } } as const;
    expect(walletShows(late, shop, at("2027-04-30T09:00:00"))).toMatchObject({
      face: { is: "ready" },
      keptUntil: "2027-05-06",
    });
  });

  it("is over when nobody has to come anymore", () => {
    const face = (o: Partial<WalletOrder>) =>
      walletShows({ ...ready, ...o }, shop, at("2027-04-22T09:00:00")).face;
    const gone = { is: "never_had_it", because: "never_left", bags: 1 } as const;
    expect(face({ state: { ...gone, instead: "new_bag" } })).toEqual({ is: "over", how: "replaced" });
    expect(face({ state: { ...gone, instead: "money" } })).toEqual({ is: "over", how: "cancelled" });
    expect(face({ get: "shipping", state: { is: "roasted" } })).toEqual({ is: "over", how: "by_mail" });
    expect(face({ state: { is: "stays_in_shop", isTold: true } })).toEqual({ is: "over", how: "stopped" });
  });
});
