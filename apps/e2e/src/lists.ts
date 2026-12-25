import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PAGES } from "../lists/pages";

// Three lists say what a full run must have touched: every page of the designs, every email, every call of the API.
// A page that is built and not on a list is as wrong as one that is on it and not tested (docs/PRINCIPLES.md, part 4).

const folder = path.resolve(import.meta.dirname, "../../../test-results/seen");
const file = (what: "pages" | "routes") => path.join(folder, `${what}.txt`);

export function note(what: "pages" | "routes", line: string): void {
  mkdirSync(folder, { recursive: true });
  appendFileSync(file(what), `${line}\n`);
}
const seen = (what: "pages" | "routes"): Set<string> =>
  new Set(existsSync(file(what)) ? readFileSync(file(what), "utf8").split("\n").filter(Boolean) : []);

/** After all tests. With E2E_LISTS=1 a gap fails the run, otherwise it is only told. */
export default function checkLists(): void {
  const pages = seen("pages");
  const missing = PAGES.filter((p) => !pages.has(p.id));
  const unknown = [...pages].filter((id) => !PAGES.some((p) => p.id === id));
  const routes = seen("routes");
  const called = [...routes].filter((r) => r.startsWith("called ")).map((r) => r.slice(7));
  const never = [...routes]
    .filter((r) => r.startsWith("open "))
    .map((r) => r.slice(5))
    .filter((r) => !called.includes(r));
  rmSync(folder, { recursive: true, force: true });
  const lines = [
    `Pages and emails: ${PAGES.length - missing.length} of ${PAGES.length} seen.`,
    ...(unknown.length > 0 ? [`On no list: ${unknown.join(", ")}`] : []),
    `Calls: ${called.length} of ${called.length + never.length} used.`,
  ];
  const strict = process.env.E2E_LISTS === "1";
  if (strict) {
    lines.push(
      ...missing.map((p) => `Never seen: ${p.id} ${p.name}`),
      ...never.map((r) => `Never called: ${r}`),
    );
  }
  console.log(`\n${lines.join("\n")}`);
  if (strict && missing.length + unknown.length + never.length > 0) {
    throw new Error("The lists have gaps, see above");
  }
}
