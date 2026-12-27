import assert from "node:assert/strict";
import test from "node:test";
import { check, renamer } from "./rename.mjs";

const mill = { name: "Sawmill", address: "sawmill.coffee", letters: "SM" };
const pier = { name: "Old Pier", address: "oldpier.market", letters: "OP" };
const lane = { name: "Tin Lane", address: "tinlane.example", letters: "TL" };

test("writes the name the way each place needs it", () => {
  const to = renamer(mill, pier);
  for (const [was, is] of [
    ["New, from Sawmill", "New, from Old Pier"],
    ["your Sawmill orders, a Sawmill order", "your Old Pier orders, an Old Pier order"],
    ["Sawmill <hello@sawmill.coffee>", "Old Pier <hello@oldpier.market>"],
    ["Lena@Sawmill.example", "Lena@OldPier.example"],
    ["https://staging.sawmill.coffee/orders/SM-1042-A", "https://staging.oldpier.market/orders/OP-1042-A"],
    ["coffee.sawmill.web", "market.oldpier.web"],
    ['import { cents } from "@sawmill/core/live";', 'import { cents } from "@oldpier/core/live";'],
    ["people.newFromSawmill", "people.newFromOldPier"],
    ["check (by in ('roastery', 'sawmill'))", "check (by in ('roastery', 'oldpier'))"],
    ["SAWMILL PAYOUT", "OLD PIER PAYOUT"],
    [
      "grant select on orders to sm_app; -- 'SM-' || number",
      "grant select on orders to op_app; -- 'OP-' || number",
    ],
    ["public/sawmill-logo.svg", "public/oldpier-logo.svg"],
  ])
    assert.equal(to(was), is);
});

test("leaves everything else alone", () => {
  const to = renamer(mill, pier);
  // The last one is somebody else's name, which holds ours.
  for (const text of [
    "SMS to somebody",
    "smooth",
    "the mill",
    "<SMark />",
    "an old pier",
    "OLDSAWMILLS, oldsawmills",
  ])
    assert.equal(to(text), text);
  // A lock file is full of random letters.
  const line = "integrity: sha512-a/SM+sm-x==";
  assert.equal(to(line, { isLockFile: true }), line);
  assert.equal(to("'@sawmill/core': link:", { isLockFile: true }), "'@oldpier/core': link:");
});

test("a name of two words can change again", () => {
  const there = renamer(mill, pier);
  const on = renamer(pier, lane);
  const text =
    "a Sawmill order SM-1042, newFromSawmill, 'sawmill', hello@sawmill.coffee, SAWMILL, sm_app, prefix: \"sm\"";
  assert.equal(
    on(there(text)),
    "a Tin Lane order TL-1042, newFromTinLane, 'tinlane', hello@tinlane.example, TIN LANE, tl_app, prefix: \"tl\"",
  );
});

test("takes no name that breaks something", () => {
  check(pier);
  for (const [wrong, what] of [
    [{ ...pier, name: "old pier" }, /capital/],
    [{ ...pier, name: "Pier 9" }, /letters and spaces/],
    [{ ...pier, name: "The Very Long Old Pier Company" }, /22/],
    [{ ...pier, address: "https://oldpier.market" }, /address/],
    [{ ...pier, letters: "OLD" }, /Two capitals/],
    [{}, /A name/],
  ])
    assert.throws(() => check(wrong), what);
});
