import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { startControl } from "./control";

// `pnpm demo`: the whole product to click through. No account and no key is needed, only a PostgreSQL. `pnpm demo:app` makes the version of
// our app that runs in a browser first, and once that is there, it is always part of the demo.

const adminUrl = process.env.DATABASE_URL ?? "postgres://eightblocks:eightblocks@localhost:5432/eightblocks";
const [api, web, phones] = [4000, 3000, 3100];
const control = await startControl({ adminUrl, port: api, webUrl: `http://localhost:${web}` });
const next = spawn("pnpm", ["dev"], {
  cwd: path.resolve(import.meta.dirname, "../../web"),
  stdio: "inherit",
  env: { ...process.env, API_URL: `http://127.0.0.1:${api}`, WEB_URL: `http://localhost:${web}` },
});
const mobile = path.resolve(import.meta.dirname, "../../mobile");
const app = existsSync(path.join(mobile, "dist/browser/index.html"))
  ? spawn(process.execPath, ["scripts/serve.mjs"], {
      cwd: mobile,
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, API_URL: `http://127.0.0.1:${api}`, PORT: String(phones), DEMO: "yes" },
    })
  : null;
const here = Object.values(networkInterfaces())
  .flatMap((all) => all ?? [])
  .find((one) => one.family === "IPv4" && !one.internal)?.address;
const ofTheApp = app
  ? `
The app:   http://localhost:${phones}/phones      both phones beside each other${here ? `. On a phone in the same Wi-Fi: http://${here}:${phones}` : ""}`
  : "";
console.log(`
The shop:  http://localhost:${web}
The desk:  http://localhost:${web}/test/demo   be a customer, an owner or one of us, move the clock, read the emails${ofTheApp}

It is Thursday, April 15, 2027 there, 9:12 am in Chicago.
Pay with 4242 4242 4242 4242, or see the bank say no with 4000 0000 0000 0002.
`);
const stop = () => {
  next.kill();
  app?.kill();
  void control.close().finally(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
next.once("exit", stop);
