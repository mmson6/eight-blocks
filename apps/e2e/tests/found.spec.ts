import type { Page } from "@playwright/test";
import { only } from "../src/lists";
import { workAs } from "../src/shop";
import { expect, test } from "../src/test";

// What a search engine and a shared link read (docs/ARCHITECTURE.md, "Being found"): one test for each row of its table.

const head = async (page: Page, path: string) => {
  const answer = await page.goto(path);
  const get = (selector: string, attribute: string) =>
    page
      .locator(selector)
      .first()
      .getAttribute(attribute, { timeout: 1000 })
      .catch(() => null);
  const inPage = await get('meta[name="robots"]', "content");
  const picture = await get('meta[property="og:image"]', "content");
  const address = await get('link[rel="canonical"]', "href");
  return {
    status: answer?.status(),
    title: await page.title(),
    /** In search engines: neither the header nor the page says no. */
    found: !/noindex/.test(`${answer?.headers()["x-robots-tag"] ?? ""} ${inPage ?? ""}`),
    address: address === null ? null : address.replace(/^https?:\/\/[^/]+/, "") || "/",
    says: await get('meta[name="description"]', "content"),
    picture: picture?.replace(/^https?:\/\/[^/]+/, "") ?? null,
  };
};

const GUJI = "/chicago/coffee/blue-door/ethiopia-guji-hambela";
const FOUND = [
  ["the first page", "/", "Fresh coffee from Chicago roasters, with the roast date | Eight Blocks", "/"],
  ["a coffee", GUJI, "Ethiopia Guji Hambela by Blue Door Roasters, $22 | Eight Blocks", GUJI],
  [
    "a roastery",
    "/chicago/roasters/blue-door",
    "Blue Door Roasters, Logan Square: coffees and roast days | Eight Blocks",
    "/chicago/roasters/blue-door",
  ],
  [
    "a roastery that has not joined",
    "/chicago/roasters/halsted-street-coffee",
    "Halsted Street Coffee, Lincoln Park: hours, prices, website | Eight Blocks",
    "/chicago/roasters/halsted-street-coffee",
  ],
  [
    "a neighborhood",
    "/chicago/near/logan-square",
    "Coffee roasters in Logan Square, Chicago | Eight Blocks",
    "/chicago/near/logan-square",
  ],
  [
    "a taste",
    "/chicago/coffee?taste=fruity_bright",
    "Fruity and bright coffee from Chicago roasters | Eight Blocks",
    "/chicago/coffee?taste=fruity_bright",
  ],
  ["every coffee", "/chicago/coffee", "Fresh coffee from Chicago roasters | Eight Blocks", "/chicago/coffee"],
  [
    "every roaster",
    "/chicago/roasters",
    "Coffee roasters in Chicagoland | Eight Blocks",
    "/chicago/roasters",
  ],
] as const;

test("every public page can be found, with a title, one address, and a picture to share", {
  annotation: only("Title, address and picture of every public page."),
}, async ({ page }) => {
  for (const [what, path, title, address] of FOUND) {
    const h = await head(page, path);
    expect(h, what).toMatchObject({ status: 200, title, address, found: true });
    // Results stay old for weeks, so no date stands in them.
    expect(h.says ?? "", what).not.toMatch(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d/);
    expect((h.says ?? "").length, what).toBeGreaterThan(40);
    const picture = await page.request.get(h.picture ?? "/none");
    expect([picture.status(), picture.headers()["content-type"]], `${what}: ${h.picture}`).toEqual([
      200,
      "image/png",
    ]);
  }
  for (const path of ["/how-it-works", "/help", "/for-roasteries", "/refunds", "/terms", "/privacy"]) {
    expect((await head(page, path)).found, path).toBe(true);
  }
});

test("another name of our server leads to the one address", {
  annotation: only("Only one address of the site is found, and webhooks still arrive at the others."),
}, async ({ stand }) => {
  const other = stand.url.replace("localhost", "127.0.0.1");
  const answer = await fetch(`${other}/chicago/coffee?ready=1`, { redirect: "manual" });
  expect(answer.status).toBe(308);
  expect(answer.headers.get("location")).toBe(`${stand.url}/chicago/coffee?ready=1`);
  // The host looks at this one under a name of its own, and wants an answer there.
  expect((await fetch(`${other}/robots.txt`, { redirect: "manual" })).status).toBe(200);
  // What a company sends us is taken where it arrives.
  expect((await fetch(`${other}/v1/shop/status`, { redirect: "manual" })).status).toBe(200);
});

test("a list with filters names the list without them, and stays out", {
  annotation: only("Search engines do not get one list a hundred times."),
}, async ({ page }) => {
  for (const path of [
    "/chicago/coffee?when=ready",
    "/chicago/coffee?taste=fruity_bright&when=week",
    "/chicago/roasters?view=map",
  ]) {
    const h = await head(page, path);
    expect(h.found, path).toBe(false);
    expect(h.address, path).toBe(path.split("?")[0]);
  }
  // The short address on a bag of the shop leads people, and names the real page.
  expect(await head(page, "/bluedoor")).toMatchObject({
    found: false,
    address: "/chicago/roasters/blue-door",
  });
  expect((await head(page, "/chicago/search?q=guji")).found).toBe(false);
});

test("what belongs to somebody is in no search engine", {
  annotation: only("No page of a person is offered to a search engine."),
}, async ({ page, given, stand }) => {
  for (const path of [
    "/bag",
    "/orders/find",
    "/signin",
    "/admin/signin",
    "/claim",
    "/help/talk",
    "/stop/x",
  ]) {
    expect((await head(page, path)).found, path).toBe(false);
  }
  await workAs(page, given, stand.url, "ana", "/coffees");
  expect((await head(page, "/roaster/blue-door/coffees")).found).toBe(false);
});

test("the list for search engines holds what is on sale, and nothing else", {
  annotation: only("Nothing that is not on sale stands in the list for search engines."),
}, async ({ page, given }) => {
  const list = async () => (await (await page.request.get("/sitemap.xml")).text()).match(/<loc>[^<]+/g) ?? [];
  const has = (all: readonly string[], path: string) => all.some((l) => l.endsWith(path));
  const before = await list();
  expect(has(before, GUJI)).toBe(true);
  expect(has(before, "/chicago/roasters/halsted-street-coffee")).toBe(true);
  expect(has(before, "/chicago/near/logan-square")).toBe(true);
  expect(before.some((l) => /admin|orders|roaster\/|bag/.test(l))).toBe(false);
  // Each of them is a page that wants to be found.
  for (const address of before.map((l) => l.replace("<loc>", ""))) {
    const answer = await page.request.get(address);
    expect([answer.status(), answer.headers()["x-robots-tag"]], address).toEqual([200, undefined]);
  }
  await given.ask("change", {
    table: "product",
    where: { slug: "ethiopia-guji-hambela" },
    set: { status: "archived" },
  });
  expect(has(await list(), GUJI)).toBe(false);
  const gone = await head(page, GUJI);
  expect(gone.found).toBe(false);
  const robots = await (await page.request.get("/robots.txt")).text();
  expect(robots).toContain("/sitemap.xml");
  expect(robots).toContain("Disallow: /v1/");
});

test("a browser, a phone and an email find our mark", {
  annotation: only("The pictures of our mark are where others look for them."),
}, async ({ page }) => {
  await page.goto("/");
  const named = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((all) => all.map((l) => (l as HTMLLinkElement).href));
  expect(named).toHaveLength(3);
  for (const address of [...named, "/email-logo.png"]) {
    const answer = await page.request.get(address);
    expect([answer.status(), answer.headers()["content-type"]?.split("+")[0]], address).toEqual([
      200,
      address.includes(".svg") ? "image/svg" : "image/png",
    ]);
  }
});
