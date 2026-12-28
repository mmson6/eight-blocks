import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { cupsOfBrew, type HomeBag, shelfNow } from "./bag";

const d = plainDate;
const bag = (id: string, roastedOn: string, o: Partial<HomeBag> = {}): HomeBag => ({
  id,
  grams: 340,
  roastedOn: d(roastedOn),
  since: d(roastedOn),
  counted: null,
  state: "open",
  frozenOn: null,
  frozenDays: 0,
  best: null,
  ...o,
});

describe("shelfNow", () => {
  // One bag a week: 18 cups in 7 days.
  const look = (today: string, bags: HomeBag[], brewed?: ReadonlyMap<ReturnType<typeof d>, number>) =>
    shelfNow({ bags, answer: 7, today: d(today), ...(brewed ? { brewed } : {}) });

  it("takes a day's cups off a bag that nobody has counted", () => {
    const { bags, allGoneOn, perBag } = look("2027-04-22", [bag("guji", "2027-04-20")]);
    expect(perBag).toBe(7);
    expect(bags.get("guji")).toEqual({
      cups: 12.8,
      runsOutOn: "2027-04-27",
      daysOld: 2,
      best: { from: "2027-04-27", until: "2027-05-18" },
    });
    expect(allGoneOn).toBe("2027-04-27");
  });

  it("believes whoever counted, and goes on from there", () => {
    const counted = { cups: 16, on: d("2027-04-27") };
    const guji = bag("guji", "2027-04-20", { counted });
    expect(look("2027-04-27", [guji]).bags.get("guji")?.cups).toBe(16);
    expect(look("2027-04-28", [guji]).bags.get("guji")?.cups).toBe(13.4);
  });

  it("does not take a cup twice that was made with the timer", () => {
    const guji = bag("guji", "2027-04-20", { counted: { cups: 15, on: d("2027-04-27") } });
    const brewed = new Map([[d("2027-04-27"), 2]]);
    expect(look("2027-04-28", [guji], brewed).bags.get("guji")?.cups).toBe(14.4);
  });

  it("drinks the older roast first, and leaves a frozen bag alone", () => {
    const { bags, allGoneOn } = look("2027-04-27", [
      bag("guji", "2027-04-20", { counted: { cups: 16, on: d("2027-04-27") } }),
      bag("pink", "2027-04-16", { counted: { cups: 15, on: d("2027-04-27") } }),
      bag("ice", "2027-04-10", {
        state: "frozen",
        frozenOn: d("2027-04-20"),
        counted: { cups: 18, on: d("2027-04-20") },
      }),
    ]);
    expect(bags.get("pink")?.runsOutOn).toBe("2027-05-03");
    expect(bags.get("guji")?.runsOutOn).toBe("2027-05-09");
    // Ten days old when it went in, and ten days old when it comes out.
    expect(bags.get("ice")).toMatchObject({ cups: 18, runsOutOn: null, daysOld: 10 });
    expect(allGoneOn).toBe("2027-05-09");
  });

  it("counts the days in the freezer out of its age for good", () => {
    const thawed = bag("ice", "2027-04-10", { frozenDays: 14, counted: { cups: 18, on: d("2027-05-04") } });
    expect(look("2027-05-05", [thawed]).bags.get("ice")).toMatchObject({
      daysOld: 11,
      best: { from: "2027-05-01", until: "2027-05-22" },
    });
  });

  it("takes an empty bag off the shelf after a week", () => {
    // Empty on Apr 27.
    const guji = bag("guji", "2027-04-20");
    expect(look("2027-05-03", [guji]).bags.get("guji")).toMatchObject({ cups: 0, runsOutOn: null });
    expect(look("2027-05-04", [guji]).bags.size).toBe(0);
    // Whoever says that something is in it is right.
    const counted = { cups: 5, on: d("2027-05-04") };
    expect(look("2027-05-04", [{ ...guji, counted }]).bags.get("guji")?.cups).toBe(5);
  });

  it("shows nothing that is over, and learns from it how fast somebody drinks", () => {
    const over = (id: string, on: string, state: HomeBag["state"] = "finished") => bag(id, on, { state });
    // Three bags in four weeks: two of them were drunk until the third came.
    const { bags, perBag } = shelfNow({
      bags: [
        over("a", "2027-03-20"),
        over("b", "2027-04-03"),
        bag("c", "2027-04-17"),
        over("gift", "2027-04-10", "given_away"),
      ],
      answer: 7,
      today: d("2027-04-18"),
    });
    expect([...bags.keys()]).toEqual(["c"]);
    expect(perBag).toBe(14);
  });

  it("takes the best days of the roastery, if it named them", () => {
    const { bags } = look("2027-04-21", [bag("dark", "2027-04-20", { best: { from: 4, until: 20 } })]);
    expect(bags.get("dark")?.best).toEqual({ from: "2027-04-24", until: "2027-05-10" });
  });
});

describe("a brew", () => {
  // The same numbers stand in apps/mobile/src/brew/brew.test.ts.
  it.each([
    [7, 1],
    [15, 1],
    [18, 1],
    [30, 2],
    [60, 3],
    [100, 5],
  ])("with %i g is %i cups", (grams, cups) => {
    expect(cupsOfBrew(grams)).toBe(cups);
  });
});
