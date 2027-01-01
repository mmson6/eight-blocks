import { expect, it } from "vitest";
import { canBeRoasted, roastNow } from "./roast-now";

// The roast of Tuesday, April 20, 2027. Orders for it close on Monday at 6:00 pm in Chicago.
const roast = (now: string, today: string, o: Partial<Parameters<typeof roastNow<string>>[0]> = {}) =>
  roastNow<string>({
    on: "2027-04-20",
    orderBy: new Date("2027-04-19T23:00:00.000Z"),
    isClosed: false,
    roastedAt: null,
    now: new Date(now),
    today,
    ...o,
  });
const closed = { isClosed: true };

it.each<[says: string, now: ReturnType<typeof roast>, is: object, canBeRoasted: boolean]>([
  ["people order for it", roast("2027-04-19T22:59:00.000Z", "2027-04-19"), { is: "open" }, false],
  [
    "orders close late, on the day itself: whoever wants to begin closes them first",
    roast("2027-04-20T12:00:00.000Z", "2027-04-20", {
      orderBy: new Date("2027-04-20T13:00:00.000Z"),
    }),
    { is: "open", isToday: true },
    false,
  ],
  [
    "its orders were closed by hand on the day itself: the regular ones are not in it yet",
    roast("2027-04-20T13:00:30.000Z", "2027-04-20", { orderBy: new Date("2027-04-20T13:00:00.000Z") }),
    { is: "closing", takesLong: false },
    false,
  ],
  [
    "the minute in which the regular orders come in",
    roast("2027-04-19T23:00:00.000Z", "2027-04-19"),
    { is: "closing" },
    false,
  ],
  [
    "it takes long, and its day has begun",
    roast("2027-04-20T14:00:00.000Z", "2027-04-20"),
    { is: "closing", takesLong: true },
    true,
  ],
  [
    "a day early: orders were closed by hand",
    roast("2027-04-19T15:00:00.000Z", "2027-04-19", closed),
    { is: "closed", isOver: false },
    true,
  ],
  [
    "its day is over, and nobody has said it",
    roast("2027-04-21T14:00:00.000Z", "2027-04-21", closed),
    { is: "closed", isOver: true },
    true,
  ],
  [
    "roasted, also when somebody has said it too early",
    roast("2027-04-19T15:00:00.000Z", "2027-04-19", { roastedAt: "2027-04-19T14:00:00.000Z" }),
    { is: "roasted", at: "2027-04-19T14:00:00.000Z" },
    false,
  ],
])("%s", (_, now, is, can) => {
  expect(now).toMatchObject(is);
  expect(canBeRoasted(now)).toBe(can);
});
