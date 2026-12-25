import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import path from "node:path";

const here = (to: string) => path.resolve(import.meta.dirname, "../..", to);

/** One stage and one website for each worker, so tests that run at the same time never meet. */
export async function openStand(worker: number) {
  // Two runs on one computer, for example in two copies of the repository, stay apart with E2E_PORTS=20.
  const from = Number(process.env.E2E_PORTS ?? 0) + worker;
  const [api, web] = [4300 + from, 3300 + from];
  const url = `http://localhost:${web}`;
  const logs = here("../test-results/logs");
  mkdirSync(logs, { recursive: true });
  const run = (name: string, cwd: string, args: string[], env: Record<string, string>): ChildProcess => {
    const out = openSync(path.join(logs, `${name}-${worker}.log`), "w");
    return spawn("pnpm", ["exec", ...args], {
      cwd,
      stdio: ["ignore", out, out],
      detached: true,
      env: { ...process.env, ...env },
    });
  };
  const stage = run("stage", here("stage"), ["tsx", "src/main.ts"], { PORT: String(api), WEB_URL: url });
  const site = run("web", here("web"), ["next", "start", "--port", String(web)], {
    API_URL: `http://127.0.0.1:${api}`,
    WEB_URL: url,
    // Like the one website that everybody may find.
    PUBLIC_SITE: "yes",
  });
  const close = () => {
    for (const p of [site, stage]) {
      try {
        if (p.pid) process.kill(-p.pid, "SIGTERM");
      } catch {
        // It has ended by itself.
      }
    }
  };
  await Promise.all([
    answers(`http://127.0.0.1:${api}/test/problems`),
    answers(`${url}/hereabouts-logo-horizontal.svg`),
  ]).catch((error) => {
    close();
    throw error;
  });
  return { url, api: `http://127.0.0.1:${api}`, close };
}
export type Stand = Awaited<ReturnType<typeof openStand>>;

async function answers(url: string): Promise<void> {
  for (let i = 0; i < 240; i++) {
    const ok = await fetch(url).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await new Promise((later) => setTimeout(later, 250));
  }
  throw new Error(`${url} does not answer. See test-results/logs, and run "pnpm build" first.`);
}
