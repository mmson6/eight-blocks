import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PAGES } from "../lists/pages";

// Lists that say what a full run must have touched: every situation of docs/FLOWS.md, every page and email of the
// designs, every email that the code can send, and every call of the API. A page that is built and not on a list is as
// wrong as one that is on it and not tested (docs/PRINCIPLES.md, part 4).

type What =
  | "pages"
  | "screens"
  | "app screens"
  | "roaster screens"
  | "situations"
  | "calls"
  | "all calls"
  | "mails"
  | "all mails";

export const folder = path.resolve(import.meta.dirname, "../../../test-results/seen");
const file = (what: What) => path.join(folder, `${what}.txt`);

export function note(what: What, ...lines: readonly string[]): void {
  if (lines.length === 0) return;
  mkdirSync(folder, { recursive: true });
  appendFileSync(file(what), lines.map((l) => `${l}\n`).join(""));
}
export const seen = (what: What): Set<string> =>
  new Set(existsSync(file(what)) ? readFileSync(file(what), "utf8").split("\n").filter(Boolean) : []);

/** Those of part 9 that have pages on the website, or only in our apps. A test says with a tag which ones it goes through: `@s13`. */
export function situations(
  where: "website" | "app" | "anywhere",
): { readonly number: string; readonly title: string }[] {
  const flows = readFileSync(path.resolve(import.meta.dirname, "../../../docs/FLOWS.md"), "utf8");
  return flows
    .slice(flows.indexOf("\n## 9."))
    .split(/^#### /m)
    .slice(1)
    .filter((part) => where === "anywhere" || part.includes("**Website:**") === (where === "website"))
    .map((part) => /^(\d+)\. (.+)$/m.exec(part))
    .flatMap((m) => (m?.[1] && m[2] ? [{ number: m[1], title: m[2] }] : []));
}

/** The pages of the app for roasteries that part 9 names, as they stand there: "3.9 One order". */
export function pagesOfTheShopApp(): readonly string[] {
  const flows = readFileSync(path.resolve(import.meta.dirname, "../../../docs/FLOWS.md"), "utf8");
  return [...flows.matchAll(/^- \*\*Shop app:\*\* (.+)$/gm)].flatMap((m) => m[1]?.split(" → ") ?? []);
}

/** Other companies call these, so no browser does. They are tested in apps/stage. */
const FROM_OUTSIDE = /^POST \/v1\/shop\/webhooks\//;
/** What only the app asks for: its phone, its notices, the shelf. The run of the app has to use each of them. */
export const ONLY_APP = /^\w+ \/v1\/shop\/me\/((device|notices|shelf|brews)\b|following\/:shop\/about$)/;

/** What only the app for roasteries asks for: tablets of the shop, the phones of the team, and taps that have waited for a signal. */
export const ONLY_ROASTERS =
  /^\w+ \/v1\/(roaster-devices|roaster-phone|roaster-vacation|shop\/me\/its-me)\b|^\w+ \/v1\/roaster\/:shop\/(device|taps|phone-alerts|off-today|notes|web-link|send-to-me|here)\b/;

const NOT_HERE = (call: string): boolean =>
  FROM_OUTSIDE.test(call) || ONLY_APP.test(call) || ONLY_ROASTERS.test(call);

/** After all tests. With E2E_LISTS=1 a gap fails the run, otherwise it is only told. */
export default function checkLists(): void {
  const screens = seen("screens");
  const here = PAGES.filter((p) => !("only" in p) || screens.has(p.only));
  const pages = seen("pages");
  const missing = here.filter((p) => !pages.has(p.id));
  const unknown = [...pages].filter((id) => !PAGES.some((p) => p.id === id));
  const known = situations("website");
  const untested = known.filter((s) => !seen("situations").has(s.number));
  const everywhere = situations("anywhere");
  const strange = [...seen("situations")].filter((n) => !everywhere.some((s) => s.number === n));
  const gaps = (all: What, used: What) => {
    const had = seen(used);
    return [...seen(all)].filter((x) => !had.has(x) && !NOT_HERE(x));
  };
  const calls = gaps("all calls", "calls");
  const mails = gaps("all mails", "mails");
  const of = (all: What, left: readonly string[]) => {
    const n = [...seen(all)].filter((x) => !NOT_HERE(x)).length;
    return `${n - left.length} of ${n}`;
  };
  const lines = [
    `Situations: ${known.length - untested.length} of ${known.length} tested.`,
    ...(strange.length > 0 ? [`No situation in FLOWS.md: ${strange.join(", ")}`] : []),
    `Pages and emails of the designs: ${here.length - missing.length} of ${here.length} seen.`,
    ...(unknown.length > 0 ? [`On no list: ${unknown.join(", ")}`] : []),
    `Calls: ${of("all calls", calls)} used.`,
    `Emails: ${of("all mails", mails)} sent.`,
  ];
  rmSync(folder, { recursive: true, force: true });
  const strict = process.env.E2E_LISTS === "1";
  if (strict) {
    lines.push(
      ...untested.map((s) => `Never tested: ${s.number}. ${s.title}`),
      ...missing.map((p) => `Never seen: ${p.id} ${p.name}`),
      ...calls.map((r) => `Never called: ${r}`),
      ...mails.map((m) => `Never sent: ${m}`),
    );
  }
  console.log(`\n${lines.join("\n")}`);
  const gapsOfAll = [untested, strange, missing, unknown, calls, mails];
  if (strict && gapsOfAll.some((x) => x.length > 0)) throw new Error("The lists have gaps, see above");
}
