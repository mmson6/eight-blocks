import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { wire } from "@eightblocks/backend";
import { fakeOutside } from "@eightblocks/backend/testing";
import * as contracts from "@eightblocks/contracts";
import { buildServer } from "./server";

// Writes apps/api/openapi.json, docs/CALLS.md and the light list of calls from the endpoints. No connection is opened: the pool connects on the first
// query, and building the document runs none.
const { app, close } = wire(fakeOutside({ databaseUrl: "postgres://unused" }));
const server = await buildServer({ app, close });
await server.ready();

interface Document {
  paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
  components?: Record<string, unknown>;
}
const { paths, components, ...head } = server.swagger() as unknown as Document;
const { opened } = server;
await server.close();

// Every call says no in the same words, so they stand here once.
const refused = "4XX";
const no = Object.values(paths)
  .flatMap((methods) => Object.values(methods))
  .find((call) => call.responses[refused])?.responses[refused];
for (const call of Object.values(paths).flatMap((methods) => Object.values(methods))) {
  for (const code of [refused, "5XX"]) {
    if (call.responses[code]) call.responses[code] = { $ref: "#/components/responses/No" };
  }
}

// One line for each call: a change of one call is a change of one line.
const calls = Object.entries(paths).map(
  ([address, methods]) =>
    `    ${JSON.stringify(address)}: {\n${Object.entries(methods)
      .map(([method, call]) => `      ${JSON.stringify(method)}: ${JSON.stringify(call)}`)
      .join(",\n")}\n    }`,
);
const top = JSON.stringify({ ...head, components: { ...components, responses: { No: no } } }, null, 2);
const target = path.resolve(import.meta.dirname, "../openapi.json");
await writeFile(target, `${top.slice(0, -2)},\n  "paths": {\n${calls.join(",\n")}\n  }\n}\n`);
console.log(`wrote ${target}: ${calls.length} addresses`);

// The same for people.
const PARTS = [
  { title: "Customers and visitors", start: "/v1/shop" },
  { title: "Businesses that buy 5 lb bags", start: "/v1/wholesale" },
  { title: "A roastery", start: "/v1/roaster" },
  { title: "Whoever claims a page, or comes back from another company", start: "/v1/me/" },
  { title: "Our own pages", start: "/v1/admin" },
  { title: "Programs", start: "/" },
];
const WHO: Readonly<Record<(typeof opened)[number]["door"], string>> = {
  everybody: "Everybody",
  signed_in: "Signed in",
  customer: "The customer, or a guest who paid",
  staff: "Staff, managers, owners",
  manager: "Managers, owners",
  owner: "Owners",
  member: "The whole team",
  numbers: "Owners, managers, accountant",
  us: "Us",
  us_everything: "Us, with every right",
  machine: "Another computer",
};
const partOf = (address: string) => PARTS.find((p) => address.startsWith(p.start))?.title;
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
const often = ({ limit }: (typeof opened)[number]) =>
  limit === undefined
    ? ""
    : limit === "none"
      ? "Always works"
      : `${limit.most} an ${limit.per}`.replace("an day", "a day");
const list = PARTS.map(({ title }) => {
  const mine = opened.filter((e) => partOf(e.path) === title);
  const rows = mine.map(
    (e) =>
      `| \`${e.method} ${e.path}\` | \`${e.id}\` | ${WHO[e.door]} | ${cell(e.what)}${e.once ? " **Once.**" : ""} | ${often(e)} |`,
  );
  return `## ${title}\n\n| Call | Name | Who | What | From one address |\n| --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;
});
const people = path.resolve(import.meta.dirname, "../../../docs/CALLS.md");
await writeFile(
  people,
  `# Every call of the API\n\nMade by \`pnpm openapi\` from \`packages/contracts\`. Do not edit it by hand. What goes in and what comes out stands in \`apps/api/openapi.json\`, and which page needs a call in \`API.md\`.\n\n**Once**: it creates something that must exist once, so it needs an \`Idempotency-Key\`. The last column is the limit of this call, beside those that hold for everything (\`JOBS_AND_MESSAGES.md\`, part 6).\n\n${list.join("\n")}`,
);
console.log(`wrote ${people}: ${opened.length} calls`);

// What a phone keeps of our answers, the next version of its app reads, too, as long as all of them look as they did. After an update at night
// somebody stands at a counter without a signal.
const looks = Object.entries(paths)
  .flatMap(([address, methods]) =>
    Object.entries(methods).map(([method, call]) =>
      JSON.stringify([address, method, call.responses["200"] ?? null]),
    ),
  )
  .sort();
const answers = path.resolve(import.meta.dirname, "../../../packages/contracts/src/answers.ts");
await writeFile(
  answers,
  `// Made by \`pnpm openapi\`. Do not edit it by hand.

/** How all our answers look, in one word. It is another one as soon as one of them looks different. */
export const ANSWERS = "${createHash("sha256").update(looks.join("\n")).digest("hex").slice(0, 12)}";
`,
);
console.log(`wrote ${answers}`);

// And for whoever only calls: a browser and a phone need the address of a call, not the check of what comes back.
const isCall = (x: object): x is contracts.EndpointSpec => "id" in x && "method" in x && "path" in x;
const isList = (x: object): x is { options: readonly string[] } =>
  "options" in x && Array.isArray(x.options) && x.options.every((o) => typeof o === "string");
const light = Object.entries(contracts).flatMap(([name, value]) => {
  if (typeof value !== "object" || value === null) return [];
  if (isCall(value))
    return `export const ${name} = at(${[value.id, value.method, value.path].map((t) => JSON.stringify(t)).join(", ")});`;
  return isList(value)
    ? `export const ${name} = words(${value.options.map((o) => JSON.stringify(o)).join(", ")});`
    : [];
});
const small = path.resolve(import.meta.dirname, "../../../packages/contracts/src/light.ts");
await writeFile(
  small,
  `// Made by \`pnpm openapi\` from the calls beside it. Do not edit it by hand.
//
// What a browser and a phone load instead of \`index.ts\`: \`exports\` in package.json picks it for them. The types still come from there.
// Without this every visitor would get the checks of all calls, and Zod: a third of all scripts, and a tenth of a second of work
// before a phone shows anything (docs/decisions/0029).

export { ANSWERS } from "./answers";
export { ApiError, APP_HEADER, call, pathOf } from "./endpoint";

const at = (id: string, method: string, path: string) => ({ id, method, path });
/** A list of words, and whether one is in it: what comes out of a \`<select>\` is any text. A page needs no more of Zod than this. */
const words = (...options: readonly string[]) => {
  const safeParse = (said: unknown) =>
    options.includes(said as string) ? { success: true, data: said } : { success: false, data: undefined };
  const parse = (said: unknown) => {
    if (!safeParse(said).success) throw new TypeError(\`\${said} is none of \${options.join(", ")}\`);
    return said;
  };
  return { options, parse, safeParse };
};

${light.join("\n")}
`,
);
console.log(`wrote ${small}: ${light.length} names`);
