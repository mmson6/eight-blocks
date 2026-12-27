import { startControl } from "./control";

const adminUrl = process.env.DATABASE_URL;
if (!adminUrl) throw new Error("The stage needs DATABASE_URL, a login that may create databases");
const port = Number(process.env.PORT ?? 4000);
const control = await startControl({
  adminUrl,
  port,
  workerMs: Number(process.env.WORKER_MS ?? 0),
  webUrl: process.env.WEB_URL ?? "http://localhost:3000",
});
console.log(`The stage is open on http://127.0.0.1:${port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void control.close().finally(() => process.exit(0)));
}
