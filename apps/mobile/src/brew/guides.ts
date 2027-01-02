import type { BrewedAs, BrewVerdict, ShelfBag } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { BREW_NAME, type Brew, brewSeconds } from "../shop/brews";

// How to make a cup (App 6.9 to 6.13). A recipe of the roastery comes first, and these general ones are for everything else.

/** What to do from this second on. */
export interface Step {
  /** Seconds after the first pour. */
  readonly at: number;
  /** Null: until somebody says that it is done. */
  readonly until: number | null;
  /** Below the ring: "Bloom", "150 g". Null: it still belongs to the one before. */
  readonly mark: string | null;
  readonly title: string;
  readonly help: string | null;
}

export interface Guide {
  /** Two of the same method have two keys: the shop's own and ours. */
  readonly key: string;
  readonly method: BrewedAs;
  readonly name: string;
  /** "Blue Door": it is their own recipe. */
  readonly by: string | null;
  readonly coffeeGrams: number;
  readonly waterGrams: number;
  /** "18 g in, 36 g out": the scale stands under the cup. */
  readonly isOut: boolean;
  readonly fahrenheit: number | null;
  /** "medium" */
  readonly grind: string;
  /** Before the clock runs. */
  readonly ready: { readonly mark: string; readonly help: string };
  readonly steps: readonly Step[];
  /** What to do when the time is over. */
  readonly end: { readonly title: string; readonly help: string | null };
  /** So long it takes. Null: nobody has said it, or it is overnight. */
  readonly seconds: number | null;
  readonly overnight: boolean;
}

/** The word for the grind that people usually begin with. */
const GRIND: Readonly<Record<BrewedAs, string>> = {
  pour_over: "medium",
  v60: "medium",
  chemex: "medium",
  drip: "medium",
  aeropress: "medium fine",
  french_press: "coarse",
  espresso: "fine",
  cold_brew: "coarse",
};

const PAPER = { mark: "Rinse", help: "Rinse the filter." };
const READY: Readonly<Record<BrewedAs, Guide["ready"]>> = {
  pour_over: PAPER,
  v60: PAPER,
  chemex: PAPER,
  aeropress: PAPER,
  drip: { mark: "Fill", help: "Rinse the filter, and fill in fresh water." },
  french_press: { mark: "Warm up", help: "Warm the press with hot water first." },
  espresso: { mark: "Press", help: "Press it flat and even." },
  cold_brew: { mark: "Stir", help: "Stir until all of it is wet." },
};

const fahrenheit = (celsius: number): number => Math.round(celsius * 1.8 + 32);
/** "Blue Door’s own", "Cedar & Sons’ own" */
const ownOf = (shop: string): string => `${shop}${shop.endsWith("s") ? "’" : "’s"} own`;

/** Ways that are the same thing for whoever stands in the kitchen. */
export const sameWay = (a: BrewedAs, b: BrewedAs): boolean => a === b || (isPour(a) && isPour(b));
const isPour = (m: BrewedAs): boolean => m === "pour_over" || m === "v60";
const hasPaper = (m: BrewedAs): boolean => isPour(m) || m === "chemex";

const OURS: readonly Guide[] = [
  {
    key: "pour_over",
    method: "pour_over",
    name: BREW_NAME.pour_over,
    by: null,
    coffeeGrams: 15,
    waterGrams: 250,
    isOut: false,
    fahrenheit: 203,
    grind: GRIND.pour_over,
    ready: PAPER,
    steps: [
      { at: 0, until: 40, mark: "Bloom", title: "Pour 45 g and wait", help: "Bubbles mean it is fresh." },
      { at: 40, until: 75, mark: "150 g", title: "Pour slowly to 150 g", help: "Begin in the middle." },
      {
        at: 75,
        until: 105,
        mark: "250 g",
        title: "Pour slowly to 250 g",
        help: "Small circles, away from the wall.",
      },
      { at: 105, until: 165, mark: null, title: "Let it run through", help: "Swirl it once." },
    ],
    end: { title: "Take the filter off", help: "The water should be through by now." },
    seconds: 165,
    overnight: false,
  },
  {
    key: "french_press",
    method: "french_press",
    name: BREW_NAME.french_press,
    by: null,
    coffeeGrams: 30,
    waterGrams: 500,
    isOut: false,
    fahrenheit: 200,
    grind: GRIND.french_press,
    ready: READY.french_press,
    steps: [
      { at: 0, until: 30, mark: "500 g", title: "Pour all 500 g", help: "Every ground should get wet." },
      { at: 30, until: 240, mark: "Wait", title: "Put the lid on and wait", help: "Do not press yet." },
    ],
    end: { title: "Press down slowly", help: "Then pour all of it. It goes on brewing in the press." },
    seconds: 240,
    overnight: false,
  },
  {
    key: "espresso",
    method: "espresso",
    name: BREW_NAME.espresso,
    by: null,
    coffeeGrams: 18,
    waterGrams: 36,
    isOut: true,
    fahrenheit: 200,
    grind: GRIND.espresso,
    ready: READY.espresso,
    steps: [
      {
        at: 0,
        until: 8,
        mark: "Start",
        title: "Start the pump",
        help: "The first drops take a few seconds.",
      },
      { at: 8, until: 28, mark: "36 g", title: "Watch the scale", help: "Stop when 36 g are in the cup." },
    ],
    end: { title: "Stop at 36 g", help: "Much earlier or later? Then the grind is off." },
    seconds: 28,
    overnight: false,
  },
  {
    key: "cold_brew",
    method: "cold_brew",
    name: BREW_NAME.cold_brew,
    by: null,
    coffeeGrams: 60,
    waterGrams: 700,
    isOut: false,
    fahrenheit: null,
    grind: GRIND.cold_brew,
    ready: READY.cold_brew,
    steps: [],
    end: { title: "Strain it now", help: "It keeps in the fridge for three days." },
    seconds: null,
    overnight: true,
  },
];

/** "Done. Swirl and wait two minutes" → what to do large, and the rest small. */
export function inTwo(text: string): { readonly title: string; readonly help: string | null } {
  const [, title, rest] = /^(.*?[.!?])\s+(\S.*)$/s.exec(text.trim()) ?? [];
  if (!title || !rest) return { title: text.trim().replace(/\.$/, ""), help: null };
  return { title: title.replace(/\.$/, ""), help: /[.!?]$/.test(rest) ? rest : `${rest}.` };
}

const HOUR = 3600;
/** The recipe of a roastery as a timer. A last line without grams is the end of it. A pour is not: nobody knows how long it runs. */
export function guideOf(b: Brew, shop: string): Guide {
  const last = b.steps.at(-1);
  const hasEnd = last !== undefined && last.toGrams === null && b.steps.length > 1;
  const inIt = hasEnd ? b.steps.slice(0, -1) : b.steps;
  const total = brewSeconds(b);
  const overnight = b.method === "cold_brew" || total >= HOUR;
  const bloom = hasPaper(b.method) && inIt.length > 1 && (inIt[0]?.toGrams ?? 0) > 0;
  return {
    key: `own:${b.method}`,
    method: b.method,
    name: BREW_NAME[b.method],
    by: w.shortShop(shop),
    coffeeGrams: b.coffeeGrams,
    waterGrams: b.waterGrams,
    isOut: b.method === "espresso",
    fahrenheit: b.waterCelsius === null ? null : fahrenheit(b.waterCelsius),
    grind: b.grind ? b.grind.replaceAll("_", " ") : GRIND[b.method],
    ready: READY[b.method],
    steps: overnight
      ? []
      : inIt.map((s, i) => {
          const { title, help } = inTwo(s.text);
          return {
            at: s.at,
            until: b.steps[i + 1]?.at ?? null,
            mark:
              i === 0 && bloom
                ? "Bloom"
                : s.toGrams === null
                  ? (title.split(" ")[0] ?? "")
                  : `${s.toGrams} g`,
            title,
            help: help ?? (i === 0 && bloom ? "Bubbles mean it is fresh." : null),
          };
        }),
    end: hasEnd && last ? inTwo(last.text) : { title: "Done", help: null },
    seconds: overnight || !hasEnd || total === 0 ? null : total,
    overnight,
  };
}

/** What the page of the guides shows: the shop's own first, then ours for every other way. */
export function guidesFor(bag?: Pick<ShelfBag, "recipes" | "roaster">): readonly Guide[] {
  const own = (bag?.recipes ?? []).map((r) => guideOf(r, bag?.roaster ?? ""));
  return [...own, ...OURS.filter((g) => !own.some((o) => sameWay(o.method, g.method)))];
}
export const guideByKey = (guides: readonly Guide[], key: string): Guide | undefined =>
  guides.find((g) => g.key === key);

/** The one that begins right away with "Brew": how this bag was made last, how they always do it, or the way of the shop. */
export function guideFor(bag: Pick<ShelfBag, "recipes" | "roaster" | "brew">, usual: BrewedAs | null): Guide {
  const all = guidesFor(bag);
  const wants = bag.brew?.method ?? usual;
  return ((wants && all.find((g) => sameWay(g.method, wants))) || all[0]) as Guide;
}

/** "15 g, 250 g, 2:45. Blue Door’s own" */
export function guideSays(g: Guide): string {
  const time = g.overnight ? "overnight" : g.seconds === null ? null : w.minutesAndSeconds(g.seconds);
  const [a, b] = g.isOut
    ? [`${g.coffeeGrams} g in`, `${g.waterGrams} g out`]
    : [`${g.coffeeGrams} g`, `${g.waterGrams} g`];
  return `${[a, b, time].filter(Boolean).join(", ")}${g.by ? `. ${ownOf(g.by)}` : ""}`;
}
/** "15 g coffee, 250 g water, 2:45" */
export const guideInWords = (g: Guide): string =>
  [
    `${g.coffeeGrams} g coffee`,
    g.isOut ? `${g.waterGrams} g in the cup` : `${g.waterGrams} g water`,
    g.overnight ? "overnight" : g.seconds === null ? null : w.minutesAndSeconds(g.seconds),
  ]
    .filter(Boolean)
    .join(", ");

// ---- What the last cup says about the next one (6.13) --------------------------------------------

/** What to change. Ground coffee cannot be ground finer, so there the water has to do it. */
export function nextTime(verdict: BrewVerdict, isWhole: boolean, method: BrewedAs): string {
  if (verdict === "right") return isWhole ? "Same grind" : "The same again";
  const sour = verdict === "sour";
  if (isWhole) return sour ? "One step finer" : "One step coarser";
  if (method === "espresso") return sour ? "Let it run longer" : "Stop it earlier";
  if (method === "cold_brew") return sour ? "Two hours longer" : "Two hours less";
  return sour ? "Hotter water" : "Cooler water";
}

/** Before the clock runs: what goes in, and what was wrong the last time. */
export function readyWords(
  g: Guide,
  last: { readonly verdict: BrewVerdict | null; readonly isWhole: boolean } | null,
): { readonly title: string; readonly help: string } {
  const change = last?.verdict && last.verdict !== "right" ? last.verdict : null;
  const advice = change && last ? nextTime(change, last.isWhole, g.method).toLowerCase() : null;
  const isGrind = Boolean(advice && last?.isWhole);
  return {
    title: `${g.coffeeGrams} g coffee, ${isGrind ? advice : `${g.grind} grind`}`,
    help: [
      change ? `Last time it was ${change}${isGrind ? "." : `: ${advice}.`}` : null,
      g.fahrenheit ? `Water at ${g.fahrenheit}°F.` : g.overnight ? `${g.waterGrams} g cold water.` : null,
      g.ready.help,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** So many cups come off a bag for one brew, as the server counts them (packages/core/src/shelf/bag.ts). An espresso is a cup, too. */
export const cupsOf = (coffeeGrams: number): number => Math.max(1, Math.round(coffeeGrams / 18.9));
