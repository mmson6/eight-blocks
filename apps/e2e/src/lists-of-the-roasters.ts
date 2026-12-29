import { rmSync } from "node:fs";
import { ROASTER_SCREENS } from "../lists/roaster-screens";
import { folder, seen } from "./lists";

/** What only the app for roasteries asks for: tablets of the shop, the phones of the team, and taps that have waited for a signal. */
const ONLY_HERE =
  /^\w+ \/v1\/(roaster-devices|roaster-phone|roaster-vacation|shop\/me\/its-me)\b|^\w+ \/v1\/roaster\/:shop\/(device|taps|phone-alerts|off-today|notes|web-link|here)\b/;

/** After all tests of the app for roasteries: every screen of its design was there, and every call that only it uses was made. */
export default function checkRoasters(): void {
  const had = seen("roaster screens");
  const here = ROASTER_SCREENS.filter((s) => !("not" in s));
  const missing = here.filter((s) => !had.has(s.id));
  const used = seen("calls");
  const ours = [...seen("all calls")].filter((c) => ONLY_HERE.test(c));
  const unused = ours.filter((c) => !used.has(c));
  const lines = [
    `Screens of the app for roasteries: ${here.length - missing.length} of ${here.length} seen.`,
    `Calls that only it uses: ${ours.length - unused.length} of ${ours.length}.`,
  ];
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
