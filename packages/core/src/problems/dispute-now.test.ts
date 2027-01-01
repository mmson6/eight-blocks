import { expect, it } from "vitest";
import { disputeNow } from "./dispute-now";

const AT = new Date("2027-04-22T17:00:00Z");
const dispute = (d: Partial<Parameters<typeof disputeNow>[0]> = {}) =>
  disputeNow({ status: "open", answeredAt: null, respondBy: AT, costOn: null, ...d });

it.each<[says: string, now: ReturnType<typeof disputeNow>, is: object]>([
  ["it waits for us", dispute(), { is: "open", answerBy: AT }],
  // Until Stripe has our answer. Nobody may send a second one, and no list asks for it.
  ["one of us has answered a moment ago", dispute({ answeredAt: AT }), { is: "answered" }],
  ["the bank decides", dispute({ status: "sent", answeredAt: AT }), { is: "sent" }],
  [
    "we lost, and the roastery was at fault",
    dispute({ status: "lost", costOn: "roastery" }),
    { is: "lost", carriedBy: "roastery" },
  ],
])("a payment that went to the bank: %s", (_, now, is) => {
  expect(now).toEqual(is);
});
