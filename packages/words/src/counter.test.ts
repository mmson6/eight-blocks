import { describe, expect, it } from "vitest";
import { type AtCounter, counterWords } from "./counter";

const about = {
  shop: "Blue Door Coffee Roasters",
  note: "At the end of the bar",
  name: "Dana Kim",
  timeZone: "America/Chicago",
  today: "2027-04-21",
};
const here = (state: AtCounter["state"], more: Partial<AtCounter> = {}): AtCounter => ({
  state,
  opensAt: null,
  rings: true,
  isOpen: true,
  left: 3,
  ...more,
});

describe("the page at the counter", () => {
  it("says no more than is true", () => {
    expect(counterWords(here("told"), about)).toMatchObject({
      title: "We told Blue Door.",
      line: "At the end of the bar. No need to stand in line.",
      mayRing: false,
      mayTake: true,
    });
    expect(counterWords(here("seen"), about)).toMatchObject({ title: "They saw it.", sign: "seen" });
    expect(counterWords(here("say_name"), about)).toMatchObject({
      title: "Say your name.",
      line: "At the end of the bar. Your coffee is under that name.",
      mayRingAgain: true,
    });
  });
  it("rings only where somebody can hear it, and not more often than allowed", () => {
    expect(counterWords(here("quiet"), about).mayRing).toBe(true);
    expect(counterWords(here("quiet", { rings: false }), about)).toMatchObject({
      title: "Say your name.",
      mayRing: false,
      mayRingAgain: false,
    });
    expect(counterWords(here("not_here", { left: 0 }), about)).toMatchObject({
      title: "They looked for you.",
      line: "At the end of the bar. Your coffee is under that name.",
      mayRing: false,
    });
  });
  it("sends nobody to a closed door", () => {
    const night = { isOpen: false, opensAt: "2027-04-22T13:00:00.000Z" };
    expect(counterWords(here("quiet", night), about)).toMatchObject({
      title: "Blue Door is closed now.",
      line: "Open again on Thursday at 8:00 am. Your coffee waits.",
      mayTake: false,
    });
    expect(counterWords(here("opens_soon", { opensAt: "2027-04-21T14:05:00.000Z" }), about).line).toBe(
      "At 9:05 am. Somebody is on the way to the door.",
    );
  });
  it("tells somebody with other letters that the bag has the large name", () => {
    expect(counterWords(here("say_name"), { ...about, note: null, inOtherLetters: true }).line).toBe(
      "It is on the bag just as you see it here.",
    );
  });
});
