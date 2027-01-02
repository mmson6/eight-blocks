// Both apps and the package that they share take the same copy of everything. With two copies of React in one app nothing works, and a
// part in Swift or Kotlin would be registered twice. pnpm makes a second copy as soon as a version or a neighbor differs.
// Run with `pnpm lint`. Exits 1 and lists every package that exists twice.

import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const shared = path.join(root, "packages/phone");
/** Every folder of an app that is built on it. */
const apps = readdirSync(path.join(root, "apps"))
  .map((name) => path.join(root, "apps", name))
  .filter((dir) => {
    const file = path.join(dir, "package.json");
    return (
      existsSync(file) && "@eightblocks/phone" in (JSON.parse(readFileSync(file, "utf8")).dependencies ?? {})
    );
  });

const { peerDependencies } = JSON.parse(readFileSync(path.join(shared, "package.json"), "utf8"));
const place = (dir, name) => {
  const at = path.join(dir, "node_modules", name);
  return existsSync(at) ? realpathSync(at) : null;
};
const problems = apps.flatMap((app) =>
  Object.keys(peerDependencies).flatMap((name) => {
    const [theirs, ours] = [place(app, name), place(shared, name)];
    const who = path.relative(root, app);
    if (theirs === null)
      return [`${who} needs "${name}" in its package.json, or a phone does not get its native part`];
    return theirs === ours ? [] : [`${who} and packages/phone have two copies of "${name}"`];
  }),
);
if (problems.length > 0) {
  console.error(`Copies check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Copies check passed (${Object.keys(peerDependencies).length} packages, ${apps.length} apps).`);
