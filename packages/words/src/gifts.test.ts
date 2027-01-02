import { describe, expect, it } from "vitest";
import * as w from "./index";

const today = "2027-04-15";
const timeZone = "America/Chicago";

describe("a gift", () => {
  it("asks for an answer until orders close, and says what happens later", () => {
    const g = { answerBy: "2027-04-19T23:00:00Z", timeZone, today, roastOn: "2027-04-20" };
    expect(w.pleaseAnswer(g)).toBe(
      "Please answer by Mon, Apr 19, 6:00 pm, so it makes Tuesday’s roast. Later is fine too, then it goes in the next one.",
    );
    expect(w.pleaseAnswer({ ...g, roastOn: null })).toBe("Please answer by Mon, Apr 19, 6:00 pm.");
    expect(w.withoutAnswer("Min")).toBe(
      "If Min does not answer in time, the bag waits for the next roast. After 14 days you get your money back.",
    );
  });

  it("says when it comes, as far as anybody knows it", () => {
    const arrives = { from: "2027-04-23", until: "2027-04-24" };
    expect(w.giftComes({ roastOn: "2027-04-20", arrives, today })).toBe(
      "It roasts Tue, Apr 20 and arrives Apr 23 to 24.",
    );
    expect(w.giftComes({ roastOn: "2027-04-20", arrives, today: "2027-04-21" })).toBe(
      "It arrives Apr 23 to 24.",
    );
    expect(w.giftComes({ roastOn: null, arrives: null, today })).toBe(
      "We write to you when it is on its way.",
    );
  });

  it("names no day that is over", () => {
    const arrives = { from: "2027-04-23", until: "2027-04-24" };
    expect(w.giftComes({ roastOn: "2027-04-20", arrives, today: "2027-04-26" })).toBe(
      "We write to you when it is on its way.",
    );
  });

  it("asks for a machine, and knows every grind that a shop can have", () => {
    for (const key of Object.keys(w.GRINDS)) expect(w.howTheyBrew(key)).toBe(w.HOW_THEY_BREW[key as "drip"]);
    expect(w.howTheyBrew("turkish")).toBe("Turkish");
  });

  it("stands in the history of an order in words", () => {
    const happened = { what: "moved", by: null, cents: null };
    expect(w.happened({ ...happened, detail: "gift_waits" })).toBe(
      "No address yet, so it waits for the next roast",
    );
    expect(w.happened({ ...happened, detail: null })).toBe("The roast moved");
  });
});
