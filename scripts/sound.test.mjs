import assert from "node:assert/strict";
import test from "node:test";
import { findings, kindOf, limitsIn, missingReview, oldTests, raised, tooMuch } from "./sound.mjs";

test("knows product code, tests, and what nobody writes by hand", () => {
  const kinds = {
    "packages/core/src/orders/bag.ts": "product",
    "db/migrations/0001_start.sql": "product",
    "packages/core/src/orders/bag.test.ts": "test",
    "packages/core/src/testing/clock.ts": "test",
    "apps/stage/src/given-shop.ts": "test",
    "packages/adapters/src/postgres/schema.ts": null,
    "docs/FLOWS.md": null,
  };
  for (const [file, kind] of Object.entries(kinds)) assert.equal(kindOf(file), kind, file);
});

test("one change: how much it may add", () => {
  const allowed = { productLines: 400, testLines: 60 };
  const cases = [
    [{ product: 400, test: 400 }, 0],
    [{ product: 401, test: 0 }, 1],
    [{ product: 5, test: 60 }, 0], // a small repair with its one test
    [{ product: 5, test: 61 }, 1],
    [{ product: -900, test: -300 }, 0],
  ];
  for (const [added, problems] of cases)
    assert.equal(tooMuch(added, allowed).length, problems, JSON.stringify(added));
});

test("names the old tests that a change takes away or writes anew, and no new ones", () => {
  const diff = `-test("a bag waits seven days", () => {
-  it.each(DAYS)("is late after %s", () => {
+test("a bag waits nine days", () => {
-  const test = 1;`;
  assert.deepEqual(oldTests(diff), ["a bag waits seven days", "is late after %s"]);
});

test("nobody raises a limit or takes one out on the way", () => {
  const biome = (screens, rest) =>
    `"maxAllowedComplexity": ${rest} "maxLines": 500 "maxAllowedComplexity": ${screens}`;
  const quality = JSON.stringify({ oneChange: { productLines: 400 } });
  const before = limitsIn(quality, biome(15, 25));
  assert.equal(before.length, 4);
  assert.deepEqual(raised(before, limitsIn(quality, biome(12, 25))), []);
  assert.equal(raised(before, limitsIn(quality, biome(16, 25))).length, 1);
  assert.ok(raised(before, limitsIn(quality, "")).length > 0);
  assert.deepEqual(raised(limitsIn("", ""), before), []); // the day on which the limits come
});

test("one reviewer for each change, and two where it is about money or who may what", () => {
  const change = { isReviewed: true, verdicts: 1, touches: ["apps/web/app/page.tsx"], risky: ["db/"] };
  assert.equal(missingReview(change), null);
  assert.match(missingReview({ ...change, isReviewed: false }), /No commit/);
  assert.match(missingReview({ ...change, touches: ["db/migrations/0002_points.sql"] }), /second reviewer/);
  assert.equal(missingReview({ ...change, touches: ["db/migrations/0002_points.sql"], verdicts: 2 }), null);
});

test("reads both lists of findings", () => {
  const text = "# Findings\n\n## Important\n\n- one\n\n## Nits\n\nAt most 30.\n\n- two\n- three\n";
  const { important, nits } = findings(text);
  assert.deepEqual([important.length, nits.length], [1, 2]);
});
