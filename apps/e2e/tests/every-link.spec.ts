import { only } from "../src/lists";
import { US } from "../src/ours";
import { DOOR, GUJI, PINK, RWANDA, TEAM } from "../src/shop";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// A page knows who reads it, and shows no way to a page that is not for them. Here somebody follows every link that they find, page after page. An
// accountant came to "There is no page here." from eight pages, and nobody had seen it, because every test of ours knew where to press.

const BUSINESS = { email: "sam@fullertonstudio.example", name: "Sam Ortiz" };

/** A few orders in every state, a problem, a stopped roast, a business that buys, and a year of numbers. */
async function aFullWorld(given: Given): Promise<void> {
  await given.ask("business");
  await given.ask("wholesale");
  const order = (email: string, name: string, coffee: string, more: object = {}) =>
    given.order({ email, name, lines: [{ coffee }], ...more });
  const dana = await order(DANA, "Dana Kim", GUJI);
  await given.until(dana.number, "handed_over");
  await given.ask("report", { number: dana.number, kind: "torn_bag", note: "One corner was open." });
  const ready = await order(DANA, "Dana Kim", RWANDA);
  await given.until(ready.number, "ready");
  const box = await order("priya@example.com", "Priya Shah", GUJI, { ship: ["blue-door"] });
  await given.until(box.number, "shipped");
  await order(DANA, "Dana Kim", PINK, { everyWeeks: 2 });
  await order("sam@example.com", "Sam Ortiz", RWANDA, { gift: { to: "Lee" } });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "rwanda-nyamasheke",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "This batch did not turn out right.",
  });
}

const BEN = { email: "ben@halstedcoffee.example", name: "Ben Halsted" };
const HALSTED = "halsted-street-coffee";
const KEDZIE = "kedzie-roasting-works";

const LIVES: readonly {
  readonly who: string;
  /** Fewer pages than this, and somebody has lost a way. */
  readonly atLeast: number;
  readonly person: { readonly email: string; readonly name: string; readonly passkey?: boolean } | null;
  readonly from: readonly string[];
  /** Their pages. A link that leads out of these is looked at, and not followed any further. */
  readonly within: RegExp;
  readonly before?: (given: Given, page: Page, url: string) => Promise<unknown>;
  /** Then the world is still at its first day. */
  readonly isFirst?: true;
}[] = [
  { who: "somebody who has just come", atLeast: 40, person: null, from: ["/", "/chicago"], within: /^\// },
  {
    who: "a customer",
    atLeast: 25,
    person: { email: DANA, name: "Dana Kim" },
    from: ["/orders", "/account"],
    within: /^\/(orders|account|regular|points|help)/,
  },
  { who: "a business that buys", atLeast: 12, person: BUSINESS, from: ["/business"], within: /^\/business/ },
  { who: "an owner", atLeast: 130, person: TEAM.ana, from: [DOOR, `${DOOR}/menu`], within: /^\/roaster/ },
  { who: "a manager", atLeast: 130, person: TEAM.mia, from: [DOOR, `${DOOR}/menu`], within: /^\/roaster/ },
  {
    who: "somebody of the staff",
    atLeast: 22,
    person: TEAM.jamie,
    from: [DOOR, `${DOOR}/menu`],
    within: /^\/roaster/,
  },
  {
    who: "somebody of the staff who sees the review",
    atLeast: 23,
    person: TEAM.jamie,
    from: [DOOR, `${DOOR}/menu`],
    within: /^\/roaster/,
    before: (given) => given.ask("change", { ...member("staff"), set: { sees_review: true } }),
  },
  {
    who: "whoever does the taxes",
    atLeast: 40,
    person: TEAM.mia,
    from: [DOOR, `${DOOR}/menu`],
    within: /^\/roaster/,
    before: (given) => given.ask("change", { ...member("manager"), set: { role: "accountant" } }),
  },
  {
    who: "the owner of a shop that only sends boxes",
    atLeast: 120,
    person: TEAM.ana,
    from: [DOOR, `${DOOR}/menu`],
    within: /^\/roaster/,
    before: (given) => given.ask("onlySends"),
  },
  {
    who: "an owner who has only a page",
    atLeast: 10,
    person: BEN,
    from: [`/roaster/${HALSTED}`, `/roaster/${HALSTED}/menu`],
    within: /^\/roaster/,
    before: async (given) => {
      await given.ask("claims", { listing: HALSTED, ...BEN, how: "license" });
      await given.ask("claim", { listing: HALSTED });
    },
  },
  {
    who: "an owner who is about to open",
    atLeast: 20,
    person: BEN,
    from: [`/roaster/${HALSTED}`, `/roaster/${HALSTED}/menu`],
    within: /^\/roaster/,
    before: (given) => given.ask("almostOpen", { listing: HALSTED, ...BEN }),
    isFirst: true,
  },
  {
    who: "one of us who types a shop in",
    atLeast: 8,
    person: { ...US.mike, passkey: true },
    from: [`/roaster/${KEDZIE}`, `/admin/roasteries/${KEDZIE}/prepare`],
    within: /^\/(roaster|admin\/roasteries)\//,
    before: (given) => given.ask("typedIn", { listing: KEDZIE }),
  },
  {
    who: "one of us whom the owner lets look",
    atLeast: 40,
    person: { ...US.mike, passkey: true },
    from: [DOOR, `${DOOR}/menu`],
    within: /^\/roaster/,
    before: async (given, page, url) => {
      await page.context().clearCookies();
      await given.signedIn(page.context(), url, TEAM.ana);
      const yes = await page.request.put(`${url}/v1${DOOR}/numbers/let-us-look`, { data: { yes: true } });
      expect(yes.ok(), await yes.text()).toBe(true);
    },
  },
  {
    who: "one of us",
    atLeast: 50,
    person: { ...US.mike, passkey: true },
    from: ["/admin"],
    within: /^\/admin/,
  },
  {
    who: "one of us who answers customers",
    atLeast: 50,
    person: { ...US.jamie, passkey: true },
    from: ["/admin"],
    within: /^\/admin/,
  },
];
const member = (role: string) => ({ table: "roastery_member", where: { role } });

/** Two orders are the same kind of page. So a page is looked at once for each kind, whatever it is about. */
const kindOf = (to: string): string =>
  to
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "ID")
    .replace(/\d{4}-\d\d(-\d\d)?/g, "DAY")
    .replace(/\b(EB|W|G)-[\w-]+/g, "NUMBER")
    .replace(/\d+/g, "1")
    .replace(/=[^&]*/g, "=");
/** So many pages of one kind that only differ by a name, such as the roasters of a city. */
const OF_ONE_KIND = 6;
const MOST = 400;

/** Follows every link from here. Returns those that lead nowhere, with the page on which they stand. */
async function shutDoors(page: Page, url: string, from: readonly string[], within: RegExp) {
  const { request } = page.context();
  const queue: { readonly to: string; readonly on: string }[] = from.map((to) => ({ to, on: "the start" }));
  const seen = new Set(from.map(kindOf));
  const perFolder = new Map<string, number>();
  const shut: string[] = [];
  let looked = 0;
  for (const { to, on } of queue) {
    if (looked >= MOST) break;
    looked++;
    const answer = await request.get(`${url}${to}`);
    const ended = answer.url().slice(url.length);
    if (answer.status() >= 400) {
      shut.push(`${answer.status()} ${to}, on ${on}`);
      continue;
    }
    if (!within.test(ended) || !(answer.headers()["content-type"] ?? "").includes("text/html")) continue;
    const html = await answer.text();
    for (const [, raw = ""] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      const href = raw.replaceAll("&amp;", "&").replace(url, "").split("#")[0] ?? "";
      if (/undefined|\bnull\b|NaN|\[object/.test(href)) shut.push(`A hole in ${href}, on ${to}`);
      if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/test/")) continue;
      const kind = kindOf(href);
      if (seen.has(kind)) continue;
      seen.add(kind);
      const folder = /^\/(roaster|admin|account|business)\b/.test(href) ? kind : kind.replace(/[^/]+$/, "*");
      const n = (perFolder.get(folder) ?? 0) + 1;
      perFolder.set(folder, n);
      if (n <= OF_ONE_KIND) queue.push({ to: href, on: to });
    }
  }
  return { shut, looked };
}

for (const { who, person, from, within, before, isFirst, atLeast } of LIVES)
  test(`every link that ${who} finds leads somewhere`, {
    annotation: only("Every link on the pages of this person, one after the other."),
  }, async ({ page, given, stand, isMobile }) => {
    test.skip(isMobile, "A page holds what a phone shows and what a computer shows.");
    test.setTimeout(240_000);
    // A regular order needs an account.
    await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
    if (isFirst) await before?.(given, page, stand.url);
    await aFullWorld(given);
    if (!isFirst) await before?.(given, page, stand.url);
    await page.context().clearCookies();
    if (person) await given.signedIn(page.context(), stand.url, person);
    const { shut, looked } = await shutDoors(page, stand.url, from, within);
    expect(shut, `${looked} pages`).toEqual([]);
    expect(looked).toBeGreaterThan(atLeast);
  });
