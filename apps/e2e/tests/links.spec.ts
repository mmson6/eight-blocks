import { workAsUs } from "../src/ours";
import { DOOR, workAs } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// Every link leads somewhere. Goes from a page to each page that it names, and from there on, until there is no new one.
// Pages that differ only in their query are opened twice at most: the filters of a list have thousands of ways to be set.

const SKIP = /^\/(_next|files|v1|picture)\//;

async function everyLinkFrom(page: Page, from: string, within: RegExp): Promise<string[]> {
  const wrong: string[] = [];
  const seen = new Set<string>();
  const sameKind = new Map<string, number>();
  const texts = new Map<string, string>();
  const wait: { url: string; on: string }[] = [{ url: from, on: "the start" }];
  while (wait.length > 0) {
    const { url, on } = wait.shift() as { url: string; on: string };
    const [address = "", hash] = url.split("#");
    if (!seen.has(address)) {
      seen.add(address);
      const [path = ""] = address.split("?");
      const n = (sameKind.get(path) ?? 0) + 1;
      sameKind.set(path, n);
      if (n > 2) continue;
      const answer = await page.request.get(address);
      if (answer.status() !== 200) {
        wrong.push(`${answer.status()} ${address} (on ${on})`);
        continue;
      }
      if (!(answer.headers()["content-type"] ?? "").includes("text/html")) continue;
      const html = await answer.text();
      texts.set(address, html);
      for (const [, raw = ""] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
        const href = raw.replaceAll("&amp;", "&");
        if (href.startsWith("#")) wait.push({ url: `${address}${href}`, on: address });
        else if (href.startsWith("/") && !SKIP.test(href) && within.test(href)) {
          wait.push({ url: href, on: address });
        } else if (href === "" || href === "null" || href.includes("undefined")) {
          wrong.push(`"${href}" (on ${address})`);
        }
      }
    }
    const there = hash ? texts.get(address) : undefined;
    if (
      hash &&
      there &&
      !new RegExp(`\\s(id|name)="${hash.replaceAll(/[.*+?^$()|[\]\\{}]/g, "\\$&")}"`).test(there)
    ) {
      wrong.push(`#${hash} is not on ${address} (on ${on})`);
    }
  }
  expect(seen.size, "the walk found its way").toBeGreaterThan(15);
  return [...new Set(wrong)];
}

// One screen is enough: the address of a link does not depend on it.
test.beforeEach(({ small }) => test.skip(small, "on the computer only"));
test.setTimeout(240_000);

test("every link of the website, for somebody who is not signed in", async ({ page }) => {
  expect(await everyLinkFrom(page, "/", /^\/(?!roaster\/|admin)/)).toEqual([]);
});

test("every link in an account with orders", async ({ page, given, stand }) => {
  const { number } = await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await given.until(number, "handed_over");
  await given.order({
    lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon" }],
    ship: ["cedar-and-sons"],
  });
  await given.signedIn(page.context(), stand.url, { email: "dana@example.com" });
  expect(await everyLinkFrom(page, "/account", /^\/(account|orders|help|bag)/)).toEqual([]);
});

test("every link of a shop", async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana");
  expect(await everyLinkFrom(page, DOOR, /^\/roaster\//)).toEqual([]);
});

test("every link of our own pages", async ({ page, given, stand }) => {
  await workAsUs(page, given, stand.url);
  expect(await everyLinkFrom(page, "/admin", /^\/admin/)).toEqual([]);
});
