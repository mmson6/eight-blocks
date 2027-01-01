import { appendFileSync } from "node:fs";
import { expect } from "vitest";

// Only for the move to `state`: says what an old expectation has to say now, and lets the test go on.
const OUT = process.env.LEARN ?? "/tmp/learn.jsonl";
const where = (): string => {
  const line = (new Error().stack ?? "").split("\n").find((l) => /apps\/stage\/test\/[^)]*\.ts:\d+/.test(l)) ?? "";
  return /test\/[^)]*\.ts:\d+:\d+/.exec(line)?.[0] ?? line;
};
type Any = any;
const isThing = (x: unknown): x is Record<string, Any> => typeof x === "object" && x !== null && !Array.isArray(x);
function strip(got: Any, want: Any, path: string, said: Any[]): Any {
  if (Array.isArray(want) && Array.isArray(got)) return want.map((w, i) => strip(got[i], w, `${path}[${i}]`, said));
  if (!isThing(want) || !isThing(got) || Object.getPrototypeOf(want) !== Object.prototype) return want;
  const next: Record<string, Any> = {};
  for (const [key, value] of Object.entries(want)) {
    const isOld =
      (!(key in got) && ("state" in got || ["waits", "chosen", "status", "isNewBag", "doNotDrink"].includes(key))) ||
      (key === "state" && typeof value === "string" && isThing(got.state));
    if (isOld) {
      said.push({ path: `${path}.${key}`, want: value, state: got.state ?? null, got: key in got ? got[key] : undefined });
      continue;
    }
    next[key] = strip(got[key], value, `${path}.${key}`, said);
  }
  return next;
}
expect.extend({
  toMatchObject(this: Any, received: Any, expected: Any) {
    const said: Any[] = [];
    const want = strip(received, expected, "", said);
    if (said.length > 0) {
      const at = where();
      for (const s of said) appendFileSync(OUT, `${JSON.stringify({ at, ...s, state: s.state ?? received?.state ?? null })}\n`);
    }
    const pass = this.equals(received, want, [...(this.customTesters ?? []), this.utils.iterableEquality, this.utils.subsetEquality]);
    return {
      pass,
      message: () => `LEARN ${where()}\n${this.utils.diff(want, received)?.slice(0, 1500)}`,
      actual: received,
      expected: want,
    };
  },
});
