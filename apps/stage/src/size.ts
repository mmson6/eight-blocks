import { readFileSync } from "node:fs";
import { JOBS } from "@eightblocks/backend";
import { BLUE_DOOR, CEDAR, NORTH_BRANCH } from "@eightblocks/backend/testing";
import * as contracts from "@eightblocks/contracts";
import { sql } from "kysely";
import { openStage } from "./stage";

// `pnpm size`: two years of orders, then every call that reads is asked once warm, and every timed job runs once. It fails for a page that
// takes longer than a second and for a job that takes longer than ten. GitHub runs it each night (`weekly.yml`).
//
//   pnpm size                       100,000 orders in 30 shops
//   ORDERS=1000000 SHOPS=100 pnpm size
//   ONLY=payments pnpm size         only the calls and jobs whose name has this in it

const ORDERS = Number(process.env.ORDERS ?? 100_000);
const SHOPS = Number(process.env.SHOPS ?? 30);
const USERS = Math.ceil(ORDERS / 7);
const ONLY = (process.env.ONLY ?? "").toLowerCase();
const MOST_MS = { page: 1_000, job: 10_000 } as const;

const stage = await openStage({
  adminUrl: process.env.DATABASE_URL ?? "postgres://eightblocks:eightblocks@localhost:5432/eightblocks",
  webUrl: "http://localhost:3000",
});
const samples = [BLUE_DOOR, NORTH_BRANCH, CEDAR];
for (let i = samples.length; i < SHOPS; i++) {
  const sample = samples[i % samples.length] ?? BLUE_DOOR;
  await stage.world.shop(sample, { as: `${sample.slug}-${i}` });
}
await stage.settle();
const began = performance.now();
const fill = readFileSync(new URL("size.sql", import.meta.url), "utf8")
  .replaceAll(":orders", `${ORDERS}`)
  .replaceAll(":shops", `${SHOPS}`)
  .replaceAll(":users", `${USERS}`)
  .replaceAll(":views", `${ORDERS * 3}`);
await stage.world.db.connection().execute((one) => sql.raw(fill).execute(one));
console.log(
  `${ORDERS} orders in ${SHOPS} shops, filled in ${Math.round((performance.now() - began) / 1000)} s`,
);

const one = async (query: string): Promise<string> =>
  (await sql.raw<{ it: string }>(`select (${query})::text as it`).execute(stage.world.db)).rows[0]?.it ?? "";
const ofShop = (table: string) =>
  `from ${table} x join roastery r on r.id = x.roastery_id and r.slug = 'blue-door'`;
const newest = "and x.status = 'fulfilled' order by x.placed_at desc limit 1";
const number = {
  theirs: await one(`select x.number from orders x where x.user_id = 'big0' ${newest}`),
  ofTheShop: await one(`select x.number ${ofShop("orders")} ${newest}`),
};
const report = await one(
  `select p.id from problem_report p join orders x on x.id = p.order_id join roastery r on r.id = x.roastery_id where r.slug = 'blue-door' limit 1`,
);
const coffee = await one(`select x.id ${ofShop("product")} and x.slug = 'ethiopia-guji-hambela'`);

/** What stands for `:id` in the address of a call. */
const IDS: Readonly<Record<string, string>> = {
  getCoffeeNumbers: coffee,
  getShopCoffee: coffee,
  whatItKeeps: coffee,
  getCustomer: "big0",
  getCheckout: await one(
    "select x.id from checkout x where x.user_id = 'big0' and x.status = 'paid' limit 1",
  ),
  getStatement: await one(`select x.id ${ofShop("payout")} order by x.period_start desc limit 1`),
  getShopProblem: report,
  getOurProblem: report,
};
const ASKS: Readonly<Record<string, string>> = {
  search: "?market=chicago&q=guji",
  listCoffees: "?market=chicago",
  listRoasters: "?market=chicago",
  listAreas: "?market=chicago",
  listPayments: "?q=Person%2012",
  listShopOrders: "?q=Person%2012",
  whatItKeeps: "?grams=340&cents=2200",
  getLedger: `?month=${await one("select to_char(max(x.placed_at), 'YYYY-MM') from orders x")}`,
};
const WORDS: Readonly<Record<string, string>> = {
  shop: "blue-door",
  slug: "blue-door",
  coffee: "ethiopia-guji-hambela",
  on: "next",
  year: "2026",
};

interface Call {
  readonly id: string;
  readonly door: string;
  readonly method: string;
  readonly path: string;
}
const CALLS = Object.values<unknown>(contracts).filter(
  (x): x is Call => typeof x === "object" && x !== null && "door" in x && "path" in x,
);
/** The cookies of somebody who is signed in. */
const as = async (email: string, passkey = false): Promise<string> =>
  (await stage.given.signedIn({ email, passkey })).cookies.map((c) => `${c.name}=${c.value}`).join("; ");
const customer = [await as("big0@example.com"), number.theirs] as const;
const team = [await as("ana@bluedoorroasters.example"), number.ofTheShop] as const;
/** Who knocks, and the order that they ask for. Every door that is not here belongs to a shop. */
const DOORS: Readonly<Record<string, readonly [string, string]>> = {
  everybody: ["", ""],
  customer,
  signed_in: customer,
  us: [await as("mike@eightblocks.example", true), number.ofTheShop.replace(/-A$/, "")],
};

const tooSlow: string[] = [];
const notAsked: string[] = [];
const took = (what: string, ms: number, most: number) => {
  const line = `${`${Math.round(ms)}`.padStart(6)} ms  ${what}`;
  if (ms > most) tooSlow.push(line);
  if (ms > most / 4 || ONLY) console.log(line);
};
for (const call of CALLS) {
  if (call.method !== "GET" || !call.id.toLowerCase().includes(ONLY)) continue;
  const [cookie, order] = DOORS[call.door] ?? team;
  const path = call.path.replace(
    /:(\w+)/g,
    (_, name: string) => (name === "id" ? IDS[call.id] : name === "number" ? order : WORDS[name]) ?? ":",
  );
  const ask = async () => {
    const at = performance.now();
    const answer = await stage.server.inject({
      method: "GET",
      url: path + (ASKS[call.id] ?? ""),
      headers: { cookie },
    });
    return { status: answer.statusCode, ms: performance.now() - at };
  };
  const first = path.includes(":") ? null : await ask();
  // Nobody may be turned away here. Otherwise a broken sign-in would read as "fast enough".
  if (first?.status === 401 || first?.status === 403) tooSlow.push(`   shut      ${call.id}`);
  else if (first?.status !== 200 && first?.status !== 500) notAsked.push(call.id);
  // The first time the database reads from its disk. A page of ours that is slow only then is not slow.
  else took(call.id, first.ms > MOST_MS.page ? (await ask()).ms : first.ms, MOST_MS.page);
}
for (const job of JOBS) {
  if (!job.name.includes(ONLY)) continue;
  const at = performance.now();
  await job.run(stage.app);
  took(`the job ${job.name}`, performance.now() - at, MOST_MS.job);
}
console.log(`Not asked, because nothing here stands for what is in the address: ${notAsked.join(", ")}`);
for (const p of stage.problems) console.log(p);
const isFine = tooSlow.length === 0 && stage.problems.length === 0;
console.log(isFine ? "Nothing takes too long." : `Too long:\n${tooSlow.join("\n")}`);
await stage.close();
process.exit(isFine ? 0 : 1);
