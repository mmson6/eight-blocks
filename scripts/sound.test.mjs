import assert from "node:assert/strict";
import test from "node:test";
import { findings, kindOf, missingReview, oldTests, raised, tooMuch } from "./sound.mjs";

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

test("names each old test that a change takes away, writes anew or only bends a little, and no new one", () => {
  const before = `const PRICES = [
  [440, 0],
];
test("a refund", () => {
  expect(refund).toBe(440);
});
  it.each(DAYS)(
    "is late after %s", () => {
  });
test("nobody has touched this one", () => {});`;
  const diff = `--- /dev/null
+++ b/new.test.ts
@@ -0,0 +1 @@
+test("in a new file", () => {});
--- a/a.test.ts
+++ b/a.test.ts
@@ -2 +1,0 @@ const PRICES = [
-  [440, 0],
@@ -5 +4 @@ test("a refund", () => {
-  expect(refund).toBe(440);
+  expect(refund).toBe(880);
@@ -9 +8,0 @@ test("a refund", () => {
-  });
@@ -10,0 +10 @@ test("nobody has touched this one", () => {});
+test("a new one", () => {});`;
  assert.deepEqual(
    oldTests(diff, (file) => assert.equal(file, "a.test.ts") ?? before),
    ["a.test.ts: above its first test", "a.test.ts: a refund", "a.test.ts: is late after %s"],
  );
});

test("nobody raises a limit or takes one out on the way", () => {
  const before = { productLines: 400, testLines: 60 };
  assert.deepEqual(raised(before, { testLines: 60, productLines: 300 }), []);
  assert.equal(raised(before, { testLines: 60, productLines: 401 }).length, 1);
  assert.equal(raised(before, { productLines: 400 }).length, 1);
  assert.deepEqual(raised({}, before), []); // the day on which the limits come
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
