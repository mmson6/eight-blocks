import { describe, expect, it } from "vitest";
import { type AtCounter, counterWords, friendWaits } from "./counter";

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

describe("the page of a friend who picks it up", () => {
  const p = {
    state: "waits" as const,
    from: "Dana",
    shop: "Blue Door Coffee Roasters",
    pickupFrom: "2027-04-21T15:00:00.000Z",
    newTime: false,
    now: "2027-04-20T14:00:00.000Z",
    timeZone: "America/Chicago",
  };
  const text = (more: Partial<Parameters<typeof friendWaits>[0]>) => friendWaits({ ...p, ...more }).text;
  it("says when it is there, and never an hour that is over", () => {
    expect(text({})).toContain("It is not ready yet. We expect it Wed, Apr 21, 10:00 am.");
    expect(text({ newTime: true })).toContain("Blue Door needs a little longer. We expect it Wed,");
    expect(text({ now: "2027-04-21T15:40:00.000Z" })).toContain(
      "It is not ready yet. We expected it at 10:00 am, and have asked Blue Door.",
    );
    expect(text({ now: "2027-04-22T15:40:00.000Z", newTime: true })).toContain(
      "It is not ready yet. We expected it on Wed, Apr 21, and have asked Blue Door.",
    );
  });
  it("sends nobody there for a bag that cannot be made, or that stays in the shop", () => {
    expect(friendWaits({ ...p, state: "asks" }).title).toBe("Please do not go there yet");
    expect(text({ state: "asks" })).not.toContain("10:00");
    expect(friendWaits({ ...p, state: "stays" }).title).toBe("Please do not go there today");
  });
});
