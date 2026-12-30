import { rmSync } from "node:fs";
import { ROASTER_SCREENS } from "../lists/roaster-screens";
import { folder, ONLY_ROASTERS, pagesOfTheShopApp, seen } from "./lists";

/** After all tests of the app for roasteries: every screen of its design was there, and every call that only it uses was made. */
export default function checkRoasters(): void {
  const had = seen("roaster screens");
  const here = ROASTER_SCREENS.filter((s) => !("not" in s));
  const missing = here.filter((s) => !had.has(s.id));
  const used = seen("calls");
  const ours = [...seen("all calls")].filter((c) => ONLY_ROASTERS.test(c));
  const unused = ours.filter((c) => !used.has(c));
  const lines = [
    `Screens of the app for roasteries: ${here.length - missing.length} of ${here.length} seen.`,
    `Calls that only it uses: ${ours.length - unused.length} of ${ours.length}.`,
  ];
  const strange = pagesOfTheShopApp().filter((p) => !ROASTER_SCREENS.some((s) => `${s.id} ${s.name}` === p));
  if (strange.length > 0) throw new Error(`No such page of the app, in docs/FLOWS.md: ${strange.join(", ")}`);
  rmSync(folder, { recursive: true, force: true });
  const strict = process.env.E2E_LISTS === "1";
  if (strict || process.env.E2E_GAPS === "1")
    lines.push(
      ...missing.map((s) => `Never seen: ${s.id} ${s.name}`),
      ...unused.map((c) => `Never called: ${c}`),
    );
  console.log(`\n${lines.join("\n")}`);
  if (strict && missing.length + unused.length > 0) throw new Error("The lists have gaps, see above");
}
