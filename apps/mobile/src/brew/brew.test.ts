import type { ShelfBag } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { describe, expect, it } from "vitest";
import {
  coldUntil,
  isOld,
  marksOf,
  momentAt,
  paused,
  ringSays,
  secondsAt,
  started,
  timeSays,
  whatComes,
} from "./clock";
import {
  cupsOf,
  guideFor,
  guideInWords,
  guideOf,
  guideSays,
  guidesFor,
  inTwo,
  nextTime,
  readyWords,
} from "./guides";
import { inUnits } from "./units";

const BLUE_DOOR: ShelfBag["recipes"][number] = {
  method: "v60",
  coffeeGrams: 15,
  waterGrams: 250,
  waterCelsius: 95,
  grind: null,
  steps: [
    { at: 0, toGrams: 45, text: "Pour 45 g and stir once" },
    { at: 40, toGrams: 150, text: "Pour slowly to 150 g" },
    { at: 80, toGrams: 250, text: "Pour to 250 g" },
    { at: 165, toGrams: null, text: "Done. Swirl and wait two minutes" },
  ],
};
const bag = { recipes: [BLUE_DOOR], roaster: "Blue Door Roasters", brew: null };

describe("the guides", () => {
  it("begin with the recipe of the shop, and ours fill in the other ways", () => {
    expect(guidesFor(bag).map((g) => [g.name, guideSays(g)])).toEqual([
      ["Pour-over", "15 g, 250 g, 2:45. Blue Door’s own"],
      ["French press", "30 g, 500 g, 4:00"],
      ["Espresso", "18 g in, 36 g out, 0:28"],
      ["Cold brew", "60 g, 700 g, overnight"],
    ]);
    expect(guidesFor().map(guideSays)[0]).toBe("15 g, 250 g, 2:45");
    expect(guideSays(guideOf(BLUE_DOOR, "Cedar & Sons Coffee"))).toContain("Cedar & Sons’ own");
  });

  it("every one of ours is whole: no gap in its time, and all of its water is poured", () => {
    for (const g of guidesFor()) {
      if (g.overnight) continue;
      expect(g.steps[0]?.at).toBe(0);
      expect(g.steps.at(-1)?.until).toBe(g.seconds);
      for (const [i, s] of g.steps.entries()) if (i > 0) expect(s.at).toBe(g.steps[i - 1]?.until);
      expect(g.steps.map((s) => `${s.title} ${s.help}`).join(" ")).toContain(`${g.waterGrams} g`);
    }
  });

  it("starts the way they made this bag last, then how they always do it, then the way of the shop", () => {
    expect(guideFor(bag, null).key).toBe("own:v60");
    expect(guideFor(bag, "espresso").key).toBe("espresso");
    expect(guideFor({ ...bag, brew: { method: "french_press", verdict: null } }, "espresso").key).toBe(
      "french_press",
    );
    // "pour-over" on the taste page is the recipe for a V60.
    expect(guideFor(bag, "pour_over").key).toBe("own:v60");
    expect(guideInWords(guideFor(bag, "espresso"))).toBe("18 g coffee, 36 g in the cup, 0:28");
  });

  it("turns the recipe of a shop into steps", () => {
    const g = guideOf(BLUE_DOOR, "Blue Door Roasters");
    expect(g.seconds).toBe(165);
    expect(g.fahrenheit).toBe(203);
    expect(g.steps).toEqual([
      {
        at: 0,
        until: 40,
        mark: "Bloom",
        title: "Pour 45 g and stir once",
        help: "Bubbles mean it is fresh.",
      },
      { at: 40, until: 80, mark: "150 g", title: "Pour slowly to 150 g", help: null },
      { at: 80, until: 165, mark: "250 g", title: "Pour to 250 g", help: null },
    ]);
    expect(g.end).toEqual({ title: "Done", help: "Swirl and wait two minutes." });
  });

  it("does not call a pour the end: nobody knows how long that one runs", () => {
    const g = guideOf({ ...BLUE_DOOR, steps: BLUE_DOOR.steps.slice(0, 3) }, "Blue Door Roasters");
    expect(g.seconds).toBeNull();
    expect(g.steps.at(-1)).toMatchObject({ at: 80, until: null });
    expect(momentAt(g, 900, true)).toMatchObject({ is: "step", at: 2 });
    expect(guideSays(g)).toBe("15 g, 250 g. Blue Door’s own");
  });

  it("knows that some of them take a night", () => {
    const g = guideOf(
      {
        ...BLUE_DOOR,
        method: "cold_brew",
        steps: [
          { at: 0, toGrams: 700, text: "Pour" },
          { at: 57_600, toGrams: null, text: "Strain" },
        ],
      },
      "Blue Door Roasters",
    );
    expect(g).toMatchObject({ overnight: true, steps: [], seconds: null, end: { title: "Strain" } });
    expect(guideSays(g)).toBe("15 g, 250 g, overnight. Blue Door’s own");
  });

  it("splits what a shop wrote into large and small", () => {
    expect(inTwo("Stir.")).toEqual({ title: "Stir", help: null });
    expect(inTwo("Stir. Wait")).toEqual({ title: "Stir", help: "Wait." });
    expect(inTwo("Pour to 1.5 cups")).toEqual({ title: "Pour to 1.5 cups", help: null });
  });
});

describe("the clock", () => {
  const at = (seconds: number) => new Date(Date.UTC(2027, 3, 27, 13) + seconds * 1000);
  const none = { guide: "x", bag: null, shop: null, coffee: null, since: null, ran: 0, until: null };
  const g = guideOf(BLUE_DOOR, "Blue Door Roasters");

  it("goes on while nobody looks, and stands still during a pause", () => {
    const one = started(none, at(0));
    expect(secondsAt(one, at(27))).toBe(27);
    const two = paused(one, at(30));
    expect(secondsAt(two, at(500))).toBe(30);
    expect(secondsAt(started(two, at(600)), at(610))).toBe(40);
    // The phone corrects its clock: never below zero.
    expect(secondsAt(one, at(-5))).toBe(0);
    expect(isOld(one, at(3000))).toBe(false);
    expect(isOld(one, at(4000))).toBe(true);
  });

  it.each([
    [0, false, "Rinse", "in all", undefined],
    [0, true, "Bloom", "of 0:40", "Pour 45 g and stir once"],
    [27, true, "Bloom", "of 0:40", "Pour 45 g and stir once"],
    [40, true, "150 g", "until 1:20", "Pour slowly to 150 g"],
    [86, true, "250 g", "until 2:45", "Pour to 250 g"],
    [165, true, "250 g", "of 2:45", undefined],
    [190, true, "250 g", "of 2:45", undefined],
  ])("at %s seconds (begun: %s): %s, %s", (seconds, hasBegun, mark, ring, title) => {
    const m = momentAt(g, seconds, hasBegun);
    const { names, on } = marksOf(g, m);
    expect(names).toEqual(["Rinse", "Bloom", "150 g", "250 g"]);
    expect(names[on]).toBe(mark);
    expect(ringSays(g, m, w.minutesAndSeconds)).toBe(ring);
    expect(m.is === "step" ? m.step.title : undefined).toBe(title);
  });

  it("our pour-over runs through without a mark of its own", () => {
    const ours = guidesFor()[0];
    if (!ours) throw new Error("no guide");
    const m = momentAt(ours, 120, true);
    expect(m).toMatchObject({ is: "step", step: { title: "Let it run through" } });
    expect(marksOf(ours, m)).toEqual({ names: ["Rinse", "Bloom", "150 g", "250 g"], on: 3 });
  });

  it("tells the phone only what is still to come", () => {
    expect(whatComes(g, 50).map((s) => [s.in, s.title])).toEqual([
      [30, "Pour to 250 g"],
      [115, "Done"],
    ]);
    expect(whatComes(g, 170)).toEqual([]);
  });

  it.each([
    [168, 165, "Right on time."],
    [152, 165, "Right on time."],
    [200, 165, "A bit slow."],
    [120, 165, "A bit fast."],
    [22, 28, "A bit fast."],
    [30, 28, "Right on time."],
    [200, null, null],
  ])("%s seconds instead of %s: %s", (took, planned, says) => {
    expect(timeSays(took, planned)).toBe(says);
  });

  it.each([
    // In the evening for the morning, and nothing in the middle of the night.
    [20, 28, 10],
    [9, 28, 8],
    [12, 28, 8],
    [6, 27, 20],
  ])("cold brew from %s:00 is ready on the %s at %s:00", (hour, day, then) => {
    expect(coldUntil(new Date(2027, 3, 27, hour))).toEqual(new Date(2027, 3, day, then));
  });
});

// The same numbers stand in packages/core/src/shelf/bag.test.ts: the page says before what the server takes off after.
it.each([
  [7, 1],
  [15, 1],
  [18, 1],
  [30, 2],
  [60, 3],
  [100, 5],
])("%s g of coffee are %s cups off the bag", (grams, cups) => {
  expect(cupsOf(grams)).toBe(cups);
});

describe("another scale", () => {
  it("weighs in ounces and measures in Celsius, also what a shop wrote", () => {
    const us = { ounces: false, celsius: false };
    expect(inUnits("Pour 45 g at 203°F", us)).toBe("Pour 45 g at 203°F");
    expect(inUnits("Pour slowly to 150 g", { ...us, ounces: true })).toBe("Pour slowly to 5.3 oz");
    expect(inUnits("700 g cold water", { ...us, ounces: true })).toBe("25 oz cold water");
    expect(inUnits("Water at 203°F. Rinse the filter.", { ...us, celsius: true })).toBe(
      "Water at 95°C. Rinse the filter.",
    );
    // No number stands before this g.
    expect(inUnits("Begin slowly", { ounces: true, celsius: true })).toBe("Begin slowly");
  });
});

describe("what a cup says about the next one", () => {
  const g = guideOf(BLUE_DOOR, "Blue Door Roasters");
  it("changes the grind, or the water if it was ground in the shop", () => {
    expect(nextTime("right", true, "v60")).toBe("Same grind");
    expect(nextTime("sour", true, "v60")).toBe("One step finer");
    expect(nextTime("bitter", false, "v60")).toBe("Cooler water");
    expect(nextTime("sour", false, "espresso")).toBe("Let it run longer");
  });
  it("stands there the next time before the clock runs", () => {
    expect(readyWords(g, null)).toEqual({
      title: "15 g coffee, medium grind",
      help: "Water at 203°F. Rinse the filter.",
    });
    expect(readyWords(g, { verdict: "right", isWhole: true })).toEqual(readyWords(g, null));
    expect(readyWords(g, { verdict: "sour", isWhole: true })).toEqual({
      title: "15 g coffee, one step finer",
      help: "Last time it was sour. Water at 203°F. Rinse the filter.",
    });
    expect(readyWords(g, { verdict: "bitter", isWhole: false })).toEqual({
      title: "15 g coffee, medium grind",
      help: "Last time it was bitter: cooler water. Water at 203°F. Rinse the filter.",
    });
  });
});
