// pnpm load https://staging.eightblocks.market 50 60
//
// So many people look around for so many seconds, each a page a second, like somebody who is looking for coffee: the first page,
// a list, a coffee from it, the roasters, one of them. Then it says how long they waited. It only looks and never buys, and it
// belongs on staging (docs/DEPLOY.md, part 7).

import { pathToFileURL } from "node:url";

/** The time under which so many of a hundred pages came. */
export const under = (times, share) => {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * share) / 100))] ?? 0;
};

const linksIn = (page, pattern) => [...new Set([...page.matchAll(pattern)].map((m) => m[1]))];
const oneOf = (all) => all[Math.floor(Math.random() * all.length)];

export async function walkAround(site, people, seconds, { pause = 1000 } = {}) {
  const end = Date.now() + seconds * 1000;
  const times = [];
  const wrong = [];
  const look = async (to) => {
    const began = performance.now();
    try {
      const answer = await fetch(`${site}${to}`, { headers: { "user-agent": "eightblocks-load-test" } });
      const text = await answer.text();
      times.push(performance.now() - began);
      if (!answer.ok) wrong.push(`${answer.status} ${to}`);
      return text;
    } catch (error) {
      wrong.push(`${error instanceof Error ? error.message : error} ${to}`);
      return "";
    }
  };
  const person = async (n) => {
    // Not everybody comes in the same second.
    await new Promise((later) => setTimeout(later, (pause * n) / people));
    while (Date.now() < end) {
      const first = await look("/");
      const lists = linksIn(first, /href="(\/[a-z-]+\/(?:coffee|roasters))"/g);
      for (const list of lists) {
        await new Promise((later) => setTimeout(later, pause));
        const page = await look(list);
        const one = oneOf(linksIn(page, /href="(\/[a-z-]+\/(?:coffee\/[a-z0-9-]+|roasters)\/[a-z0-9-]+)"/g));
        await new Promise((later) => setTimeout(later, pause));
        if (one) await look(one);
        if (Date.now() >= end) return;
      }
      await new Promise((later) => setTimeout(later, pause));
    }
  };
  await Promise.all(Array.from({ length: people }, (_, n) => person(n)));
  return { times, wrong };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [site = "", people = "50", seconds = "60"] = process.argv.slice(2);
  if (!/^https?:\/\//.test(site)) {
    console.error("Usage: pnpm load https://staging.eightblocks.market 50 60");
    process.exit(1);
  }
  const { times, wrong } = await walkAround(site.replace(/\/$/, ""), Number(people), Number(seconds));
  const ms = (share) => `${Math.round(under(times, share))} ms`;
  console.log(`${times.length} pages, ${(times.length / Number(seconds)).toFixed(1)} each second`);
  console.log(`Half of them in ${ms(50)}, 95 of 100 in ${ms(95)}, 99 of 100 in ${ms(99)}`);
  console.log(
    wrong.length === 0 ? "No error" : `${wrong.length} errors, for example: ${wrong.slice(0, 3).join("; ")}`,
  );
  if (wrong.length > 0) process.exit(1);
}
