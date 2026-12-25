import { describe, expect, it } from "vitest";
import { type News, oneADay } from "./one-a-day";

const NOW = new Date("2027-04-15T13:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
const news = (kind: News["kind"], until: Date | null, email = "dana@example.com"): News => ({
  kind,
  until,
  email,
});

describe("one message a day", () => {
  it("sends the one with the nearer date, whichever comes first in the list", () => {
    const tonight = news("roasts", at(10));
    const friday = news("coffees", at(30));
    expect(oneADay([friday, tonight], NOW)).toEqual([tonight]);
    expect(oneADay([tonight, friday], NOW)).toEqual([tonight]);
  });
  it("lets a question wait for everything that has a date", () => {
    expect(oneADay([news("again", null), news("coffees", at(90))], NOW)).toEqual([news("coffees", at(90))]);
  });
  it("asks about a problem before it asks about a coffee, and says what is ready before it asks", () => {
    expect(oneADay([news("again", null), news("all_right", null)], NOW)[0]?.kind).toBe("all_right");
    expect(oneADay([news("all_right", null), news("coffees", null)], NOW)[0]?.kind).toBe("coffees");
  });
  it("drops what is over", () => {
    expect(oneADay([news("roasts", at(0)), news("again", null)], NOW)).toEqual([news("again", null)]);
    expect(oneADay([news("roasts", at(-1))], NOW)).toEqual([]);
  });
  it("counts people by their address, however it is written", () => {
    const all = [
      news("roasts", at(5), "Dana@Example.com"),
      news("coffees", at(6)),
      news("again", null, "sam@example.com"),
    ];
    expect(oneADay(all, NOW).map((n) => [n.email, n.kind])).toEqual([
      ["Dana@Example.com", "roasts"],
      ["sam@example.com", "again"],
    ]);
  });
});
