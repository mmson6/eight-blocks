import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { PAGES } from "../lists/pages";
import { results } from "./folder";

// Lists that say what a full run must have touched: every situation of docs/FLOWS.md, every page of the designs, every call of the API, and
// every email that the code can send. A page that is built and not on a list is as wrong as one that is on it and not tested
// (docs/PRINCIPLES.md, part 4).

type What =
  | "pages"
  | "screens"
  | "app screens"
  | "roaster screens"
  | "situations"
  | "calls"
  | "all calls"
  | "mails"
  | "all mails"
  | "by test"
  | "only here";

export const folder = path.join(results, "seen");
const file = (what: What) => path.join(folder, `${what}.txt`);

function note(what: What, ...lines: readonly string[]): void {
  if (lines.length === 0) return;
  mkdirSync(folder, { recursive: true });
  appendFileSync(file(what), lines.map((l) => `${l}\n`).join(""));
}
/** A test that goes only where others have been says what only it shows. */
export const only = (shows: string) => ({ type: "only here", description: shows });

const nameOf = (): string => test.info().titlePath.join(", ");
/** This test has been there: a page, a situation, a call, an email. */
export function touch(what: What, ...things: readonly string[]): void {
  note(what, ...things);
  note("by test", ...things.map((t) => `${nameOf()}\t${what} ${t}`));
}
type Used = Record<"calls" | "mails", { readonly all: readonly string[]; readonly used: readonly string[] }>;
/** What was used behind the pages since somebody last asked. */
const used = (api: string): Promise<Used> => fetch(`${api}/test/used`).then((r) => r.json()) as Promise<Used>;

/** Each link of a page is followed by whichever test comes there first. What lies behind it counts as seen, and belongs to none of them. */
export async function forNobody(api: string, look: () => Promise<void>): Promise<void> {
  const own = await used(api);
  touch("calls", ...own.calls.used);
  touch("mails", ...own.mails.used);
  await look();
  const theirs = await used(api);
  note("calls", ...theirs.calls.used);
  note("mails", ...theirs.mails.used);
}
/** At the end of each test: what it has used behind the pages, and whether it says why it is there. */
export async function endOfTest(api: string): Promise<void> {
  const { calls, mails } = await used(api);
  if (!existsSync(file("all calls"))) {
    note("all calls", ...calls.all);
    note("all mails", ...mails.all);
  }
  const { status, tags, annotations, project } = test.info();
  if (status !== "skipped") note("by test", `${nameOf()}\t`);
  touch("calls", ...calls.used);
  touch("mails", ...mails.used);
  note("screens", project.use.isMobile ? "phone" : "computer");
  if (status === "passed") touch("situations", ...tags.map((t) => t.slice(2)));
  if (annotations.some((a) => a.type === "only here" && a.description)) note("only here", nameOf());
}
/** Tests that have touched nothing that no other one touches, and do not say what only they show (`.claude/rules/tests.md`). */
export function repeats(): readonly string[] {
  const all = [...seen("by test")].map((line) => line.split("\t") as [string, string]);
  const times = new Map<string, number>();
  for (const [, thing] of all) times.set(thing, (times.get(thing) ?? 0) + 1);
  const own = new Set(all.filter(([, thing]) => times.get(thing) === 1).map(([name]) => name));
  const says = seen("only here");
  return [...new Set(all.map(([name]) => name))].filter((name) => !own.has(name) && !says.has(name)).sort();
}
export const seen = (what: What): Set<string> =>
  new Set(existsSync(file(what)) ? readFileSync(file(what), "utf8").split("\n").filter(Boolean) : []);

type Where = "website" | "app" | "shop app";
/** What has pages on the website is tested there, and only the rest in an app. */
const whereIs = (part: string): Where =>
  part.includes("**Website:**") ? "website" : part.includes("**App:**") ? "app" : "shop app";
/** Those of part 9. A test says with a tag which ones it goes through: `@s13`. */
export function situations(where: Where | "anywhere"): { readonly number: string; readonly title: string }[] {
  const flows = readFileSync(path.resolve(import.meta.dirname, "../../../docs/FLOWS.md"), "utf8");
  return flows
    .slice(flows.indexOf("\n## 9."))
    .split(/^#### /m)
    .slice(1)
    .filter((part) => where === "anywhere" || whereIs(part) === where)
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
/**
 * What only the app asks for: its phone, its notices, the shelf, the card on the lock screen, and the phone of a guest who is paying. The run of
 * the app has to use each of them.
 */
export const ONLY_APP =
  /^\w+ \/v1\/shop\/(me\/((device|notices|shelf|brews)\b|following\/:shop\/about$)|lock-screen$|orders\/:number\/lock-screen$|checkouts\/:id\/phone$)/;
/** The card on the lock screen and the widgets ask for these by themselves, so no browser does. They are tested in apps/stage. */
const ONLY_NATIVE = /^\w+ \/v1\/shop\/lock-screen\/(address|taps)$/;
/** Version 1.0 of the app sends the code to a friend with this one. Everything newer gives them a link (`makeFriendLink`). */
const OLD_APP = /^POST \/v1\/shop\/orders\/:number\/pass$/;

/** What only the app for roasteries asks for: tablets of the shop, the phones of the team, and taps that have waited for a signal. */
export const ONLY_ROASTERS =
  /^\w+ \/v1\/(roaster-devices|roaster-phone|roaster-vacation|shop\/me\/its-me)\b|^\w+ \/v1\/roaster\/:shop\/(device|taps|phone-alerts|off-today|notes|web-link|send-to-me|here|talks|roast-order|code|shown-code)\b/;

const NOT_HERE = (call: string): boolean =>
  [FROM_OUTSIDE, ONLY_APP, ONLY_NATIVE, OLD_APP, ONLY_ROASTERS].some((x) => x.test(call));

/**
 * No email goes out for these. The first five are only a notice on a phone (docs/JOBS_AND_MESSAGES.md, part 5), and the last two begin on a tablet
 * of the shop. The apps have tests for them, and apps/stage for each word.
 */
const NOT_AN_EMAIL_HERE = new Set([
  "runs_out",
  "at_its_best",
  "opens_soon",
  "not_here_yet",
  "friend_at_closed_door",
  "is_it_you_code",
  "go_on_here",
]);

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
  // A page asks for the same on each screen, and the same emails go out. So they are counted once.
  const once = (all: What) => (screens.has("computer") ? [...seen(all)] : []);
  const allCalls = once("all calls").filter((x) => !NOT_HERE(x));
  const used = seen("calls");
  const calls = allCalls.filter((x) => !used.has(x));
  const allMails = once("all mails").filter((x) => !NOT_AN_EMAIL_HERE.has(x));
  const sent = seen("mails");
  const mails = allMails.filter((x) => !sent.has(x));
  const lines = [
    `Situations: ${known.length - untested.length} of ${known.length} tested.`,
    ...(strange.length > 0 ? [`No situation in FLOWS.md: ${strange.join(", ")}`] : []),
    `Pages of the designs: ${here.length - missing.length} of ${here.length} seen.`,
    ...(unknown.length > 0 ? [`On no list: ${unknown.join(", ")}`] : []),
    `Calls: ${allCalls.length - calls.length} of ${allCalls.length} used.`,
    `Emails: ${allMails.length - mails.length} of ${allMails.length} sent.`,
  ];
  const again = repeats();
  rmSync(folder, { recursive: true, force: true });
  const strict = process.env.E2E_LISTS === "1";
  if (strict) {
    lines.push(
      ...untested.map((s) => `Never tested: ${s.number}. ${s.title}`),
      ...missing.map((p) => `Never seen: ${p.id} ${p.name}`),
      ...calls.map((r) => `Never called: ${r}`),
      ...mails.map((m) => `Never sent: ${m}`),
      ...again.map((t) => `Only repeats others: ${t}`),
    );
  }
  console.log(`\n${lines.join("\n")}`);
  const gapsOfAll = [untested, strange, missing, unknown, calls, mails, again];
  if (strict && gapsOfAll.some((x) => x.length > 0)) throw new Error("The lists have gaps, see above");
}
