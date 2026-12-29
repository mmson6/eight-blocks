import { rmSync } from "node:fs";
import { SCREENS } from "../lists/screens";
import { folder, ONLY_APP, seen, situations } from "./lists";

/**
 * What a phone draws by itself is not in a browser: widgets, the icon, Siri, the order on the lock screen. Small tests look at each word of it
 * (apps/mobile/src/out), and the walk on simulated phones takes a picture of it (apps/mobile/scripts/walk.mjs).
 */
const OUTSIDE = new Set(["15", "134"]);
/** The app for roasteries has tests of its own. */
const ROASTERIES = new Set(["133", "135"]);

/**
 * After all tests of the app: every screen of the design was there, every call that only the app uses was made, and every situation that
 * exists only in the app has a test. With E2E_LISTS=1 a gap fails the run, otherwise it is only told.
 */
export default function checkScreens(): void {
  const had = seen("app screens");
  const here = SCREENS.filter((s) => !("not" in s));
  const missing = here.filter((s) => !had.has(s.id));
  const used = seen("calls");
  const ours = [...seen("all calls")].filter((c) => ONLY_APP.test(c));
  const unused = ours.filter((c) => !used.has(c));
  const tried = seen("situations");
  const untested = situations("app").filter(
    (s) => !tried.has(s.number) && !OUTSIDE.has(s.number) && !ROASTERIES.has(s.number),
  );
  const lines = [
    `Screens of the app: ${here.length - missing.length} of ${here.length} seen.`,
    `Calls that only the app uses: ${ours.length - unused.length} of ${ours.length}.`,
  ];
  rmSync(folder, { recursive: true, force: true });
  const strict = process.env.E2E_LISTS === "1";
  if (strict || process.env.E2E_GAPS === "1")
    lines.push(
      ...missing.map((s) => `Never seen: ${s.id} ${s.name}`),
      ...unused.map((c) => `Never called: ${c}`),
      ...untested.map((s) => `Never tested: ${s.number}. ${s.title}`),
    );
  console.log(`\n${lines.join("\n")}`);
  if (strict && missing.length + unused.length + untested.length > 0)
    throw new Error("The lists have gaps, see above");
}
