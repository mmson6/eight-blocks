import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as full from "./index";
import * as light from "./light";

// A browser and a phone load light.ts and see the types of the full list (docs/decisions/0029). So the compiler does not say when a page
// asks for something that only the full one has. This test does.

interface Words {
  readonly options: readonly string[];
  parse(said: unknown): unknown;
  safeParse(said: unknown): { readonly success: boolean; readonly data?: unknown };
}
const wordsIn = (list: object): ReadonlyMap<string, Words> =>
  new Map(
    Object.entries(list).filter((e): e is [string, Words] => {
      const options: unknown = (e[1] as { options?: unknown } | null)?.options;
      return Array.isArray(options) && options.every((o) => typeof o === "string");
    }),
  );
const [small, whole] = [wordsIn(light), wordsIn(full)];

const APPS = path.resolve(import.meta.dirname, "../../../apps");
/** What runs in a browser or on a phone. The files in `apps/web/app` are read on our server and have the full list. */
const PAGES = [
  "web/src",
  "mobile/src",
  "mobile/app",
  "roasters/src",
  "roasters/app",
  "../packages/phone",
].flatMap((folder) =>
  readdirSync(path.join(APPS, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /^(?!.*node_modules).*\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => path.join(folder, file)),
);

describe("the light list", () => {
  it("has the same words, and knows which one is none", () => {
    expect([...small.keys()].sort()).toEqual([...whole.keys()].sort());
    for (const [name, words] of small) {
      const [first = ""] = words.options;
      expect(words.options, name).toEqual(whole.get(name)?.options);
      expect(words.parse(first), name).toBe(first);
      expect(words.safeParse(first), name).toMatchObject({ success: true, data: first });
      for (const list of [words, whole.get(name)]) {
        expect(list?.safeParse("no such word"), name).toMatchObject({ success: false });
        expect(() => list?.parse("no such word"), name).toThrow();
      }
    }
  });

  it("has everything that a page asks of it", () => {
    const missing = PAGES.flatMap((file) => {
      const text = readFileSync(path.join(APPS, file), "utf8");
      const taken = [...text.matchAll(/import (?:type )?\{([^}]*)\} from "@eightblocks\/contracts"/g)]
        .flatMap((m) => (m[1] ?? "").split(","))
        .map((name) => name.trim());
      return taken.flatMap((name) => {
        const words = small.get(name);
        if (!words) return [];
        return [...text.matchAll(new RegExp(`\\b${name}\\s*\\.\\s*(\\w+)`, "g"))]
          .filter((m) => !Object.hasOwn(words, m[1] ?? ""))
          .map((m) => `${file}: ${name}.${m[1]}`);
      });
    });
    expect(missing).toEqual([]);
  });
});
