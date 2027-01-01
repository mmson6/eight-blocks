import { expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { goesToCard, refundNow } from "./refund-now";

// It is Sunday, April 25, 2027.
const TODAY = plainDate("2027-04-25");
const otherWay = { at: new Date("2027-04-24T15:00:00Z"), how: "Check 1042" };
const refund = (
  status: Parameters<typeof refundNow>[0]["status"],
  by = "2027-04-25",
  way: typeof otherWay | null = null,
) => refundNow({ status, statementBy: plainDate(by), otherWay: way }, TODAY);

it.each<[says: string, now: ReturnType<typeof refundNow>, is: object, toCard: boolean]>([
  [
    "we have not sent it, also when its day is over",
    refund("waiting", "2027-04-24"),
    { is: "waiting" },
    true,
  ],
  ["the bank has it, and this is the last day", refund("sent"), { is: "on_its_way", by: "2027-04-25" }, true],
  ["the day on the statement is over", refund("arrived", "2027-04-24"), { is: "there" }, true],
  ["the card is closed", refund("failed", "2027-04-24"), { is: "came_back" }, false],
  [
    "one of us has paid it another way",
    refund("failed", "2027-04-24", otherWay),
    { is: "paid_otherwise", ...otherWay },
    false,
  ],
])("money that goes back: %s", (_, now, is, toCard) => {
  expect(now).toMatchObject(is);
  expect(goesToCard(now)).toBe(toCard);
});
