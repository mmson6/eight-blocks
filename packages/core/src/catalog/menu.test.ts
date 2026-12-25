import { describe, expect, it } from "vitest";
import { type PlainDate, plainDate } from "../shared/plain-date";
import { type InAList, inOrder, oneFromEach } from "./in-order";
import type { FlavorFamily } from "./publish";
import {
  closeInTaste,
  likes,
  type RoastLevel,
  type Tasted,
  tasteFromWords,
  tasteOfAName,
  yourTaste,
} from "./taste";

// The 14 coffees of the drawn pages, on Thursday, April 15, 2027, seen from Logan Square.
type Coffee = InAList & Tasted & { readonly id: string };
const MILES: Record<string, number> = { blue_door: 0.8, north_branch: 3.1, cedar: 4.2 };
const coffee = (
  id: string,
  roasteryId: string,
  place: number,
  ready: string | null,
  next: string,
  flavorFamily: FlavorFamily,
  roastLevel: RoastLevel,
  country: string,
  notes: string,
  dollars: number,
): Coffee => ({
  id,
  roasteryId,
  place,
  readyRoastedOn: ready ? plainDate(ready) : null,
  nextRoastOn: plainDate(next),
  miles: MILES[roasteryId] ?? null,
  flavorFamily,
  roastLevel,
  country,
  notes: notes.split(", "),
  decaf: id.startsWith("decaf"),
  priceCents: dollars * 100,
});
const F = "fruity_bright";
const C = "chocolate_nutty";
const B = "bold_dark";
const MENU: Coffee[] = [
  coffee("yirg", "north_branch", 3, null, "2027-04-22", F, "light", "Ethiopia", "lemon, bergamot, honey", 23),
  coffee("nyeri", "north_branch", 2, null, "2027-04-22", F, "light", "Kenya", "blackcurrant, grapefruit", 24),
  coffee(
    "huehue",
    "north_branch",
    1,
    "2027-04-14",
    "2027-04-22",
    C,
    "medium",
    "Guatemala",
    "cocoa, orange, almond",
    19,
  ),
  coffee(
    "chiapas",
    "north_branch",
    4,
    null,
    "2027-04-22",
    B,
    "dark",
    "Mexico",
    "walnut, baker’s chocolate",
    20,
  ),
  coffee("guji", "blue_door", 1, null, "2027-04-20", F, "light", "Ethiopia", "jasmine, peach, black tea", 22),
  coffee(
    "house",
    "blue_door",
    2,
    null,
    "2027-04-22",
    B,
    "dark",
    "Brazil",
    "dark chocolate, cherry, walnut",
    18,
  ),
  coffee("brazil", "blue_door", 3, null, "2027-04-22", C, "medium", "Brazil", "hazelnut, cocoa, toffee", 17),
  coffee(
    "marcala",
    "blue_door",
    4,
    "2027-04-13",
    "2027-04-20",
    C,
    "medium",
    "Honduras",
    "honey, almond, plum",
    20,
  ),
  coffee(
    "rwanda",
    "blue_door",
    5,
    null,
    "2027-04-20",
    F,
    "light",
    "Rwanda",
    "orange, black tea, brown sugar",
    23,
  ),
  coffee(
    "decaf-peru",
    "blue_door",
    6,
    "2027-04-13",
    "2027-04-20",
    C,
    "medium",
    "Peru",
    "caramel, apple, cocoa",
    19,
  ),
  coffee("pink", "cedar", 1, null, "2027-04-16", F, "light", "Colombia", "raspberry, cane sugar, lime", 21),
  coffee("tarrazu", "cedar", 2, null, "2027-04-16", F, "medium", "Costa Rica", "honey, orange, almond", 22),
  coffee(
    "decaf-huila",
    "cedar",
    3,
    null,
    "2027-04-16",
    C,
    "medium",
    "Colombia",
    "caramel, red apple, cocoa",
    20,
  ),
  coffee("peru", "cedar", 4, null, "2027-04-16", C, "medium", "Peru", "milk chocolate, pecan, fig", 21),
];
const ids = (list: readonly Coffee[]) => list.map((c) => c.id).join(" ");
const one = (id: string) => MENU.find((c) => c.id === id) as Coffee;
const without = (id: string) => inOrder(MENU).filter((c) => c.id !== id);

describe("inOrder", () => {
  it("is the order of the page All coffee (Web 1.3)", () => {
    expect(ids(inOrder(MENU))).toBe(
      "huehue marcala decaf-peru pink tarrazu decaf-huila peru guji rwanda house brazil nyeri yirg chiapas",
    );
  });
  it("puts a coffee without a day last, and works when nobody said where they are", () => {
    const far = MENU.map((c) => ({ ...c, miles: null, readyRoastedOn: null }));
    const none = {
      ...one("guji"),
      id: "none",
      nextRoastOn: null as PlainDate | null,
      miles: null,
      readyRoastedOn: null,
    };
    expect(ids(inOrder([none, ...far])).startsWith("pink tarrazu decaf-huila peru guji marcala")).toBe(true);
    expect(inOrder([none, ...far]).at(-1)?.id).toBe("none");
  });
  it("puts a shop that was late too often behind the others, and keeps its own order", () => {
    const late = MENU.map((c) => (c.roasteryId === "blue_door" ? { ...c, behind: true } : c));
    expect(ids(inOrder(late))).toBe(
      "huehue pink tarrazu decaf-huila peru nyeri yirg chiapas marcala decaf-peru guji rwanda house brazil",
    );
  });
  it("shows one from each roaster in “Three for you” (App 1.11)", () => {
    expect(
      ids(
        oneFromEach(
          MENU.filter((c) => c.flavorFamily === F),
          3,
        ),
      ),
    ).toBe("pink guji nyeri");
  });
});

describe("closeInTaste", () => {
  it("finds what is like Guji: the same tea, then the same country, then the closest price (Web 1.17)", () => {
    expect(ids(closeInTaste(one("guji"), without("guji"))).startsWith("rwanda yirg pink nyeri")).toBe(true);
  });
  it("offers decaf only for decaf", () => {
    expect(ids(closeInTaste(one("decaf-peru"), without("decaf-peru")))).toBe("decaf-huila");
    expect(ids(closeInTaste(one("brazil"), without("brazil")))).not.toContain("decaf");
  });
  it("has something to say about a famous name that nobody sells here (Web 1.18)", () => {
    const geisha = tasteOfAName("Geisha");
    expect(geisha && ids(closeInTaste(geisha, inOrder(MENU))).startsWith("guji yirg pink")).toBe(true);
    expect(tasteOfAName("mug")).toBeNull();
  });
});

describe("tasteFromWords", () => {
  it("reads the taste of every coffee whose words decide it", () => {
    for (const c of MENU.filter((x) => x.id !== "tarrazu")) {
      expect([c.id, tasteFromWords(c.notes.join(", "), c.roastLevel)]).toEqual([c.id, c.flavorFamily]);
    }
  });
  it("asks when the words say nothing or pull both ways (Web 8.5)", () => {
    expect(tasteFromWords("Our best seller. Great any time of day.", null)).toBeNull();
    expect(tasteFromWords("Orange and almond", null)).toBeNull();
  });
});

describe("likes", () => {
  it("starts with the answer, learns from bags, and never goes below nothing (App 8.8)", () => {
    expect(likes(F, [])).toEqual({ fruity_bright: 1, chocolate_nutty: 0, bold_dark: 0 });
    const bags = [
      { flavorFamily: F, again: true },
      { flavorFamily: C, again: true },
      { flavorFamily: C, again: null },
      { flavorFamily: B, again: false },
    ] as const;
    expect(likes(F, bags)).toEqual({ fruity_bright: 1, chocolate_nutty: 3 / 5, bold_dark: 0 });
  });
  it("draws the three bars of App 8.8 from the answer and eight bags", () => {
    const bag = (flavorFamily: typeof F | typeof C | typeof B, again: boolean | null) => ({
      flavorFamily,
      again,
    });
    const eight = [
      ...[bag(F, true), bag(F, true), bag(F, null), bag(F, null)],
      ...[bag(C, true), bag(C, null), bag(C, null), bag(B, null)],
    ];
    const { fruity_bright, chocolate_nutty, bold_dark } = likes(F, eight);
    expect(fruity_bright).toBe(1);
    expect(chocolate_nutty).toBeCloseTo(0.44, 2);
    expect(bold_dark).toBeCloseTo(0.11, 2);
  });
});

describe("yourTaste", () => {
  const F = "fruity_bright" as const;
  const N = "chocolate_nutty" as const;
  const B = "bold_dark" as const;
  const bag = (flavorFamily: typeof F | typeof N | typeof B, again: boolean | null = null) => ({
    flavorFamily,
    again,
  });
  it("is their answer, until what they buy says something else", () => {
    expect(yourTaste(F, [])).toEqual({ family: F, from: "answers" });
    expect(yourTaste(F, [bag(N)])).toEqual({ family: F, from: "answers" });
    expect(yourTaste(F, [bag(F), bag(N)])).toEqual({ family: F, from: "both" });
    // Three bags are as much as the answer, and then the answer still counts.
    expect(yourTaste(F, [bag(N), bag(N), bag(N)])).toEqual({ family: F, from: "answers" });
    expect(yourTaste(F, [bag(N), bag(N), bag(N), bag(N)])).toEqual({ family: N, from: "orders" });
  });
  it("comes from two bags without an answer, and from one bag not at all", () => {
    expect(yourTaste(null, [])).toBeNull();
    expect(yourTaste(null, [bag(B)])).toBeNull();
    expect(yourTaste(null, [bag(B), bag(N)])).toEqual({ family: B, from: "orders" });
    expect(yourTaste(null, [bag(B), bag(N), bag(N)])).toEqual({ family: N, from: "orders" });
  });
  it("is not what they did not like", () => {
    expect(yourTaste(null, [bag(B, false), bag(N)])).toEqual({ family: N, from: "orders" });
    expect(yourTaste(null, [bag(B, false), bag(B, false)])).toBeNull();
    expect(yourTaste(F, [bag(F, false)])).toEqual({ family: F, from: "answers" });
    expect(yourTaste(F, [bag(F, false), bag(F, false), bag(F, false)])).toBeNull();
  });
});
