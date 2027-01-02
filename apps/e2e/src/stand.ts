import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { results } from "./folder";

const here = (to: string) => path.resolve(import.meta.dirname, "../..", to);

/**
 * One stage and one website for each worker, so tests that run at the same time never meet. `app`: the version of our app that runs in a
 * browser stands where the website stands otherwise (playwright.app.config.ts). `roasters`: the one for roasteries.
 */
export async function openStand(worker: number, what: "website" | "app" | "roasters" = "website") {
  // Two runs on one computer, for example in two copies of the repository, stay apart with E2E_PORTS=140.
  const from = Number(process.env.E2E_PORTS ?? 0) + worker + { website: 0, app: 50, roasters: 70 }[what];
  const [api, web] = [4300 + from, 3300 + from];
  const url = `http://localhost:${web}`;
  await isFree(url);
  const logs = path.join(results, "logs");
  mkdirSync(logs, { recursive: true });
  const run = (name: string, cwd: string, args: string[], env: Record<string, string>): ChildProcess => {
    // After a test that failed Playwright opens a new stand. What the old one said is what one wants to read then.
    const out = openSync(path.join(logs, `${name}-${worker}.log`), "a");
    return spawn("pnpm", ["exec", ...args], {
      cwd,
      stdio: ["ignore", out, out],
      detached: true,
      env: { ...process.env, ...env },
    });
  };
  const stage = run("stage", here("stage"), ["tsx", "src/main.ts"], {
    PORT: String(api),
    WEB_URL: url,
    // The worker looks every two seconds, like the real one. So a page is seen before the email is out and the refund is sent.
    WORKER_MS: process.env.WORKER_MS ?? "2000",
  });
  // The same small server that runs on the internet (Dockerfile).
  const website = () =>
    run("web", here("web"), ["node", ".next/standalone/apps/web/server.js"], {
      PORT: String(web),
      HOSTNAME: "0.0.0.0",
      API_URL: `http://127.0.0.1:${api}`,
      WEB_URL: url,
      // Like the one website that everybody may find.
      PUBLIC_SITE: "yes",
      // Except for the page with every piece of the kit.
      GALLERY: "yes",
    });
  const app = () =>
    run("app", here("mobile"), ["node", "scripts/serve.mjs"], {
      PORT: String(web),
      API_URL: `http://127.0.0.1:${api}`,
      APP_FOLDER: here(what === "roasters" ? "roasters" : "mobile"),
    });
  const site = what === "website" ? website() : app();
  /** Waits until both are gone: the next worker opens its own at the same two addresses. */
  const close = async () => {
    await Promise.all(
      [site, stage].map(async (p) => {
        const gone = new Promise<void>((done) => p.once("exit", () => done()));
        if (p.exitCode !== null || p.signalCode !== null) return;
        send(p, "SIGTERM");
        await Promise.race([gone, new Promise((later) => setTimeout(later, 5000))]);
        // Whatever it started and left behind.
        send(p, "SIGKILL");
      }),
    );
  };
  await Promise.all([
    answers(`http://127.0.0.1:${api}/test/problems`),
    answers(what === "website" ? `${url}/eightblocks-logo-horizontal.svg` : `${url}/index.html`),
  ]).catch(async (error) => {
    await close();
    throw error;
  });
  return { url, api: `http://127.0.0.1:${api}`, close };
}
export type Stand = Awaited<ReturnType<typeof openStand>>;

/** The server of another run would answer the tests of this one, and they would fail about pages that nobody knows here. */
async function isFree(url: string): Promise<void> {
  for (let tries = 0; tries < 20; tries++) {
    // The one that a worker leaves behind may need a moment.
    if (
      !(await fetch(url).then(
        () => true,
        () => false,
      ))
    )
      return;
    await new Promise((later) => setTimeout(later, 500));
  }
  throw new Error(`Another run stands at ${url}. Give this one other ports: E2E_PORTS=140`);
}

function send(p: ChildProcess, signal: "SIGTERM" | "SIGKILL"): void {
  try {
    if (p.pid) process.kill(-p.pid, signal);
  } catch {
    // It has ended by itself.
  }
}

async function answers(url: string): Promise<void> {
  for (let i = 0; i < 240; i++) {
    const ok = await fetch(url).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await new Promise((later) => setTimeout(later, 250));
  }
  throw new Error(
    `${url} does not answer. See ${path.join(results, "logs")}, and run "pnpm build" first, or "pnpm --filter @eightblocks/mobile browser", or the same with "roasters".`,
  );
}
