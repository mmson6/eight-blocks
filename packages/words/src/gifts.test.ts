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

  describe("on the page of whoever gets it", () => {
    const g = {
      state: "on_the_way" as const,
      from: "Dana",
      to: "Min Park",
      first: null,
      byGiver: false,
      byHand: false,
      shop: { name: "Blue Door Roasters" },
      coffee: { best: { from: "2027-04-27", until: "2027-05-18" } },
      roastOn: "2027-04-20",
      arrives: { from: "2027-04-23", until: "2027-04-24" },
      box: { status: "in_transit", expectedOn: null },
      today: "2027-04-22",
    };
    const says = (more: Partial<w.GiftInWords>) => {
      const { title, text } = w.giftSays({ ...g, ...more });
      return `${title} / ${text}`;
    };

    it("says where the box is, and never a day that is over", () => {
      expect(says({})).toBe("Arrives Apr 23 to 24 / Blue Door Roasters gave it to USPS.");
      expect(says({ box: { status: "in_transit", expectedOn: "2027-04-24" } })).toContain(
        "Arrives Sat, Apr 24",
      );
      expect(says({ today: "2027-04-26" })).toBe(
        "It is late / It was to be there by Sat, Apr 24, and USPS still has it. The coffee is fine, it rests for a week after roasting anyway.",
      );
      expect(says({ box: { status: "late", expectedOn: "2027-04-28" } })).toBe(
        "Now it arrives Wed, Apr 28 / USPS needs longer. The coffee is fine, it rests for a week after roasting anyway.",
      );
    });
    it("says that the mail brings it back, and who picks it up then", () => {
      expect(says({ state: "back", box: { status: "returning", expectedOn: null } })).toBe(
        "The mail could not bring it / It is on its way back to Blue Door. Dana knows it and says what happens now.",
      );
      expect(says({ state: "back", box: { status: "returned", expectedOn: null } })).toContain(
        "It is back at Blue Door.",
      );
      expect(says({ state: "answered", byHand: true })).toBe(
        "Dana picks it up for you / The mail could not bring it to you, so it waits for Dana at Blue Door.",
      );
      expect(says({ state: "there", byHand: true })).toBe(
        "Dana has your coffee / It was picked up at Blue Door. It tastes best from Apr 27 to May 18.",
      );
    });
    it("says why another bag comes, and whether the first one is theirs, too", () => {
      const another = { state: "answered" as const, box: null };
      expect(says({ ...another, first: { why: "late", state: "on_the_way" } })).toBe(
        "Another bag comes for it / The first one takes too long, so another bag comes. If it still turns up, both are yours. It arrives Apr 23 to 24.",
      );
      expect(says({ ...another, first: { why: "late", state: "there" } })).toContain("Both are yours.");
      expect(says({ ...another, first: { why: "never_came", state: "over" } })).toContain(
        "The first one never got to you",
      );
      expect(says({ ...another, first: { why: "not_right", state: "there" } })).toContain(
        "Something was not right with the first one",
      );
      // A roast that was only not right. If it was not safe, the page says nothing but that.
      expect(says({ ...another, first: { why: "roast", state: "there" } })).toContain("It is safe to drink,");
      expect(says({ ...another, first: { why: "roast", state: "over" } })).not.toContain("safe to drink");
    });
    it("promises no day while the giver decides", () => {
      expect(says({ state: "held", box: null })).toBe(
        "It takes longer than planned / Something came up at Blue Door, and it has not left yet. Dana knows it and says what happens now.",
      );
    });
    it("says that nothing was sent only if that is so", () => {
      expect(says({ state: "over", box: null })).toContain("Nothing was sent, and there is nothing to do.");
      expect(says({ state: "over", box: { status: "returned", expectedOn: null } })).toContain(
        "/ There is nothing to do.",
      );
    });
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
