import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { startControl } from "./control";

// `pnpm demo`: the whole product to click through. No account and no key is needed, only a PostgreSQL. `pnpm demo:app` and `pnpm demo:roasters`
// make the version of an app that runs in a browser first. Once that is there, it is always part of the demo.

const adminUrl = process.env.DATABASE_URL ?? "postgres://eightblocks:eightblocks@localhost:5432/eightblocks";
const [api, web] = [4000, 3000];
const control = await startControl({ adminUrl, port: api, webUrl: `http://localhost:${web}` });
const next = spawn("pnpm", ["dev"], {
  cwd: path.resolve(import.meta.dirname, "../../web"),
  stdio: "inherit",
  env: { ...process.env, API_URL: `http://127.0.0.1:${api}`, WEB_URL: `http://localhost:${web}` },
});
const here = Object.values(networkInterfaces())
  .flatMap((all) => all ?? [])
  .find((one) => one.family === "IPv4" && !one.internal)?.address;
const mobile = path.resolve(import.meta.dirname, "../../mobile");
const apps = [
  { name: "The app:   ", folder: mobile, port: 3100 },
  { name: "Roasteries:", folder: path.resolve(mobile, "../roasters"), port: 3200 },
].filter((a) => existsSync(path.join(a.folder, "dist/browser/index.html")));
const servers = apps.map(({ folder, port }) =>
  spawn(process.execPath, ["scripts/serve.mjs"], {
    cwd: mobile,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      API_URL: `http://127.0.0.1:${api}`,
      PORT: String(port),
      APP_FOLDER: folder,
      DEMO: "yes",
    },
  }),
);
const ofTheApps = apps.map(
  ({ name, port }) =>
    `\n${name} http://localhost:${port}/phones      beside each other${here ? `. On a phone or a tablet in the same Wi-Fi: http://${here}:${port}` : ""}`,
);
console.log(`
The shop:  http://localhost:${web}
The desk:  http://localhost:${web}/test/demo   be a customer, an owner or one of us, move the clock, read the emails${ofTheApps.join("")}

It is Thursday, April 15, 2027 there, 9:12 am in Chicago.
Pay with 4242 4242 4242 4242, or see the bank say no with 4000 0000 0000 0002.
`);
const stop = () => {
  next.kill();
  for (const server of servers) server.kill();
  void control.close().finally(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
next.once("exit", stop);
