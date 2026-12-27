import { spawn } from "node:child_process";
import path from "node:path";
import { startControl } from "./control";

// `pnpm demo`: the whole product to click through. No account and no key is needed, only a PostgreSQL.

const adminUrl = process.env.DATABASE_URL ?? "postgres://eightblocks:eightblocks@localhost:5432/eightblocks";
const [api, web] = [4000, 3000];
const control = await startControl({ adminUrl, port: api, webUrl: `http://localhost:${web}` });
const next = spawn("pnpm", ["dev"], {
  cwd: path.resolve(import.meta.dirname, "../../web"),
  stdio: "inherit",
  env: { ...process.env, API_URL: `http://127.0.0.1:${api}`, WEB_URL: `http://localhost:${web}` },
});
console.log(`
The shop:  http://localhost:${web}
The desk:  http://localhost:${web}/test/demo   be a customer, an owner or one of us, move the clock, read the emails

It is Thursday, April 15, 2027 there, 9:12 am in Chicago.
Pay with 4242 4242 4242 4242, or see the bank say no with 4000 0000 0000 0002.
`);
const stop = () => {
  next.kill();
  void control.close().finally(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
next.once("exit", stop);
