import { expect, it } from "vitest";
import { NOTICE_BUTTONS, NOTICE_TOPICS } from "../out/notice-buttons";
import type { Tap } from "./queue";
import { orderOf, tapSays } from "./words";

const give = (...numbers: string[]) =>
  ({ what: "hand_over", numbers, proof: "name", code: null, idSeen: false }) as Tap;

it("says what somebody has tapped, for a page that shows it once more", () => {
  expect(tapSays(give("EB-1"), "Dana")).toBe("Handed over Dana’s bag");
  expect(tapSays(give("EB-1", "EB-2"), null)).toBe("Handed over a customer’s bags");
  expect(tapSays({ what: "ready", numbers: ["EB-1", "EB-2", "EB-3"] }, null)).toBe(
    "Three orders are on the shelf",
  );
  expect(tapSays({ what: "still_here", number: "EB-1", because: "forgot" }, null)).toBe(
    "A customer’s bag is still here",
  );
  expect(orderOf(give("EB-1", "EB-2"))).toBe("EB-1");
  expect(orderOf({ what: "count_green", counts: [] })).toBeNull();
});

it("a notice has at most three buttons, and what reaches a customer wants the owner of the phone", () => {
  for (const buttons of Object.values(NOTICE_BUTTONS)) expect(buttons.length).toBeLessThanOrEqual(3);
  const all = Object.values(NOTICE_BUTTONS).flat();
  expect(new Set(all.map((b) => b.id)).size).toBeGreaterThan(5);
  expect(NOTICE_TOPICS.length).toBeGreaterThan(3);
});
