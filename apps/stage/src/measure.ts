import { get } from "node:http";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { BLUE_DOOR, CEDAR, NORTH_BRANCH } from "@eightblocks/backend/testing";
import { listCoffees, pathOf } from "@eightblocks/contracts";
import { openStage } from "./stage";

// `pnpm --filter @eightblocks/stage measure 100`: how many calls a second one API answers in a city with so many open shops.
// The database and the visitors sit on the same computer. The visitors look around like somebody with the app: the first page,
// a list, a coffee from it, its roaster, all roasters. By hand, not in CI: a busy computer would say something else each time.

const PORT = 4100;
const SECONDS = 10;

async function visitors(coffees: readonly { shop: string; slug: string }[]) {
  const look = (path: string) =>
    new Promise<number>((done, broke) => {
      const began = performance.now();
      get({ host: "127.0.0.1", port: PORT, path }, (answer) => {
        answer.resume();
        answer.once("end", () =>
          answer.statusCode === 200
            ? done(performance.now() - began)
            : broke(new Error(`${answer.statusCode} ${path}`)),
        );
      }).once("error", broke);
    });
  const end = performance.now() + SECONDS * 1000;
  const times: number[] = [];
  await Promise.all(
    Array.from({ length: 4 }, async (_, n) => {
      for (let i = n; performance.now() < end; i += 7) {
        const { shop = "", slug = "" } = coffees[i % coffees.length] ?? {};
        for (const path of [
          "/v1/shop/home?market=chicago",
          "/v1/shop/coffees?market=chicago",
          `/v1/shop/roasters/${shop}/coffees/${slug}`,
          `/v1/shop/roasters/${shop}`,
          "/v1/shop/roasters?market=chicago",
        ])
          times.push(await look(path));
      }
    }),
  );
  times.sort((a, b) => a - b);
  const under = (share: number) => Math.round(times[Math.floor((times.length - 1) * share)] ?? 0);
  return { aSecond: Math.round(times.length / SECONDS), half: under(0.5), most: under(0.95) };
}

if (isMainThread) {
  const shops = Number(process.argv[2] ?? 100);
  const adminUrl =
    process.env.DATABASE_URL ?? "postgres://eightblocks:eightblocks@localhost:5432/eightblocks";
  const stage = await openStage({
    adminUrl,
    webUrl: "http://localhost:3000",
    env: { KEEP_MENU_SECONDS: process.env.KEEP_MENU_SECONDS ?? "10" },
  });
  const samples = [BLUE_DOOR, NORTH_BRANCH, CEDAR];
  for (let i = samples.length; i < shops; i++) {
    const sample = samples[i % samples.length] ?? BLUE_DOOR;
    await stage.world.shop(sample, { as: `${sample.slug}-${i}` });
  }
  await stage.server.listen({ port: PORT, host: "127.0.0.1" });
  // The clock of the stage stands still, and the ten seconds of the kept menu have to go by.
  const began = Date.now();
  const at = stage.outside.clock.now().getTime();
  const ticking = setInterval(() => stage.outside.clock.set(new Date(at + Date.now() - began)), 250);
  const { json } = await stage.server.inject({
    method: "GET",
    url: pathOf(listCoffees, { query: { market: "chicago", count: 60 } }),
  });
  const { coffees, total } = json<{ total: number; coffees: { slug: string; shop: { slug: string } }[] }>();
  const looking = new Worker(new URL(import.meta.url), {
    execArgv: ["--import", "tsx"],
    workerData: coffees.map((c) => ({ shop: c.shop.slug, slug: c.slug })),
  });
  const said = await new Promise<Awaited<ReturnType<typeof visitors>>>((done, broke) => {
    looking.once("message", done).once("error", broke);
  });
  clearInterval(ticking);
  console.log(
    `${shops} open shops, ${total} coffees: ${said.aSecond} calls a second. Half came within ${said.half} ms, 95 of 100 within ${said.most} ms.`,
  );
  await stage.close();
} else {
  parentPort?.postMessage(await visitors(workerData as { shop: string; slug: string }[]));
}
