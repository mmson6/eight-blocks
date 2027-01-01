import type { z } from "zod";

// Made-up things, to ask an old and a new piece of code the same: 200,000 orders in every mixture that the contract allows, also in ones that
// cannot happen. They come from the contract itself, so nobody has to describe an order a second time.

/** Numbers that look thrown, and are the same for the same seed (mulberry32). */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What stands in fields with such a name, where anything else would only make the code stop. The first one that fits counts. */
export type Words = readonly (readonly [field: RegExp, values: readonly unknown[]])[];
const USUAL: Words = [
  [/^timeZone$/, ["America/Chicago"]],
  [/^today$/, ["2027-04-22"]],
  [/^now$/, ["2027-04-22T14:00:00.000Z", "2027-04-22T18:00:00.000Z", "2027-04-22T22:30:00.000Z"]],
  [/^weekday$/, [1, 2, 3, 4, 5, 6, 7]],
  [/^opens$/, [420, 480, 600]],
  [/^closes$/, [900, 1020, 1200]],
  [/[cC]ents$/, [0, 1, 99, 450, 2200, 2682, 123456]],
  [/[bB]ps$/, [0, 290, 1000, 2000]],
  [/^(lat|lng)$/, [41.9]],
  [/[eE]mail$/, ["joon@example.com"]],
  [/^(shop|roaster|roastery)(Name)?$/, ["Blue Door Roasters", "Cedar & Sons Coffee"]],
  [/^(name|to|who|first)$/, ["Dana Kim", "Min", "Ethiopia Guji Hambela", "Blue Door Roasters"]],
];
const DAY = 86_400_000;

interface Def {
  readonly type: string;
  readonly format?: string;
  readonly shape?: Readonly<Record<string, z.ZodType>>;
  readonly element?: z.ZodType;
  readonly innerType?: z.ZodType;
  readonly options?: readonly z.ZodType[];
  readonly entries?: Readonly<Record<string, string>>;
  readonly values?: readonly unknown[];
  readonly keyType?: z.ZodType;
  readonly valueType?: z.ZodType;
}

/** A thing of this kind. The same number makes the same thing again. */
export function madeUp<S extends z.ZodType>(kind: S, seed: number, words: Words = []): z.infer<S> {
  const next = dice(seed);
  const one = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)] as T;
  const fields = [...words, ...USUAL];
  const day = (): string =>
    new Date(Date.parse("2027-04-22T12:00:00Z") + one([-30, -8, -3, -2, -1, 0, 0, 1, 2, 4, 9, 40]) * DAY)
      .toISOString()
      .slice(0, 10);
  const make = (of: z.ZodType, field: string): unknown => {
    const def = of._zod.def as unknown as Def;
    const asked = fields.find(([name]) => name.test(field))?.[1];
    switch (def.type) {
      case "nullable":
        return next() < 0.4 ? null : make(def.innerType as z.ZodType, field);
      case "optional":
      case "default":
        return next() < 0.4 ? undefined : make(def.innerType as z.ZodType, field);
      case "object": {
        const made = Object.fromEntries(
          Object.entries(def.shape ?? {}).map(([name, of]) => [name, make(of, name)]),
        );
        const { from, until } = made;
        // No days end before they begin.
        return typeof from === "string" && typeof until === "string" && from > until
          ? { ...made, from: until, until: from }
          : made;
      }
      case "array":
        return Array.from({ length: one([0, 1, 1, 2, 3]) }, () => make(def.element as z.ZodType, field));
      case "record": {
        const names = (def.keyType?._zod.def as Def | undefined)?.entries;
        const keys = names ? Object.values(names) : ["a", "b"];
        return Object.fromEntries(keys.map((k) => [k, make(def.valueType as z.ZodType, k)]));
      }
      case "union":
        return make(one(def.options ?? []), field);
      case "enum":
        return one(Object.values(def.entries ?? {}));
      case "literal":
        return one(def.values ?? []);
      case "boolean":
        return next() < 0.5;
      case "null":
        return null;
      case "number":
        return one(asked ?? [0, 1, 1, 2, 3, 7, 12, 340]);
      case "string":
        if (asked) return one(asked);
        if (def.format === "date") return day();
        if (def.format === "datetime")
          return `${day()}T${one(["03:10", "13:30", "15:00", "17:45", "21:30"])}:00.000Z`;
        return one([`${field} one`, `${field} two`]);
      case "unknown":
        return null;
      default:
        throw new Error(`Nobody has said how "${def.type}" is made up`);
    }
  };
  return make(kind, "") as z.infer<S>;
}

/** Asks both the same about so many made-up things. What they say differently comes back: each pair once, with the number that makes it again. */
export function differences<T>(o: {
  readonly make: (seed: number) => T;
  readonly before: (thing: T) => unknown;
  readonly after: (thing: T) => unknown;
  readonly times?: number;
}): { readonly answers: number; readonly stops: number; readonly found: readonly string[] } {
  const sorted = (_: string, of: unknown): unknown =>
    of && typeof of === "object" && !Array.isArray(of) ? Object.fromEntries(Object.entries(of).sort()) : of;
  const says = (ask: (thing: T) => unknown, thing: T): string => {
    try {
      return JSON.stringify(ask(thing), sorted) ?? "nothing";
    } catch (error) {
      return `stops: ${(error as Error).message}`;
    }
  };
  const answers = new Set<string>();
  const found = new Map<string, string>();
  for (let seed = 0; seed < (o.times ?? 200_000); seed++) {
    const thing = o.make(seed);
    const before = says(o.before, thing);
    const after = says(o.after, thing);
    answers.add(before);
    if (before !== after && !found.has(`${before}${after}`))
      found.set(`${before}${after}`, `${seed}\n  before: ${before}\n  after:  ${after}`);
  }
  const stops = [...answers].filter((a) => a.startsWith("stops: ")).length;
  return { answers: answers.size, stops, found: [...found.values()] };
}
