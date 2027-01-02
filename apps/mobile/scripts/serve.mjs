// The app in a browser, for tests and pictures: `pnpm browser`, then `API_URL=http://127.0.0.1:4000 PORT=3200 node scripts/serve.mjs`.
// It gives out what the export made, and passes everything else on to the API, as the website does for the real app.
// `DEMO=yes` is for `pnpm demo:app` and `pnpm demo:roasters`: all devices on one page, and a clock that says what the clock of the pretend
// world says.

import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { request as ask, createServer } from "node:http";
import path from "node:path";

/** The app for roasteries has the same server: APP_FOLDER says where it is. */
const folder = path.resolve(process.env.APP_FOLDER ?? path.join(import.meta.dirname, ".."), "dist/browser");
const api = new URL(process.env.API_URL ?? "http://127.0.0.1:4000");
const port = Number(process.env.PORT ?? 3200);
const isDemo = process.env.DEMO === "yes";
/** The API knows another address as its website: the one of the other app, if both play in one world (apps/e2e/src/beside.ts). */
const isBeside = isDemo || process.env.BESIDE === "yes";
/** For a simulated phone. When our server is gone there, nobody answers at all: no one stands in front of it who could say so. */
const isForAPhone = process.env.FOR_A_PHONE === "yes";
const FOR_THE_API = /^\/(v1|files|test)\//;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
};

/** Runs before the app. A phone in the same Wi-Fi opens the page without https, and there a browser has no `randomUUID`. */
const likeThere = (now) => `<script>(() => {
  const ahead = ${Date.parse(now)} - Date.now(), Real = Date;
  globalThis.Date = class extends Real {
    constructor(...of) { super(...(of.length ? of : [Real.now() + ahead])); }
    static now() { return Real.now() + ahead; }
  };
  const byte = () => crypto.getRandomValues(new Uint8Array(1))[0];
  crypto.randomUUID ??= () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (byte() & (15 >> (c / 4)))).toString(16));
})()</script>`;
async function demoPage() {
  const clock = await fetch(new URL("/test/given/clock", api), { method: "POST", body: "{}" });
  const page = await readFile(path.join(folder, "index.html"), "utf8");
  return page.replace("<head>", `<head>${likeThere((await clock.json()).now)}`);
}
/** The app for roasteries also stands on a counter. The person at the desk is the same everywhere, because a browser knows only one. */
const DEVICES = /roasters$/.test(path.resolve(folder, "../.."))
  ? [
      ["iPad", "/?os=ios", 1180, 820],
      ["iPhone", "/?os=ios&phone=1", 402, 874],
      ["Android", "/?os=android&phone=1", 412, 874],
      ["Android tablet", "/?os=android", 800, 1280],
    ]
  : [
      ["iPhone", "/?os=ios&phone=1", 402, 874],
      ["Android", "/?os=android&phone=1", 412, 874],
    ];
const PHONES = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Beside each other</title>
<style>body{margin:0;padding:28px;background:#d9d6cf;font:15px/1.5 system-ui,sans-serif;color:#1f2024}
main{display:flex;gap:36px;flex-wrap:wrap;justify-content:center;margin-top:20px}h2{font-size:15px;margin:0 0 8px;text-align:center}
iframe{border:0;border-radius:44px;background:#fff;box-shadow:0 0 0 10px #1f2024;display:block}p{margin:0;text-align:center}a{color:#1f5f9f}</style>
<p>Everything here is made up. <a href="/test/demo" target="desk">Open the desk</a> to be somebody, to move the clock and to read the emails. Then load this page again.</p>
<main>${DEVICES.map(([name, src, width, height]) => `<section><h2>${name}</h2><iframe src="${src}" width="${width}" height="${height}" title="${name}"></iframe></section>`).join("\n")}</main></html>`;

createServer((incoming, outgoing) => {
  const { pathname } = new URL(incoming.url ?? "/", "http://app");
  if (isDemo && pathname === "/phones") {
    outgoing.writeHead(200, { "content-type": TYPES[".html"] }).end(PHONES);
    return;
  }
  if (FOR_THE_API.test(pathname)) {
    const headers = { ...incoming.headers };
    // Our app on a phone never says where it stands.
    if (isBeside) delete headers.origin;
    const passed = ask(
      {
        host: api.hostname,
        port: api.port,
        method: incoming.method,
        path: incoming.url,
        headers,
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    );
    passed.on("error", () => (isForAPhone ? incoming.socket.destroy() : outgoing.writeHead(503).end()));
    incoming.pipe(passed);
    return;
  }
  const file = path.join(folder, path.normalize(pathname));
  void stat(file)
    .then((s) => (s.isFile() ? file : null))
    .catch(() => null)
    .then((found) => {
      // Every address of the app is the same page. The app itself reads what stands in it.
      if (!found && isDemo)
        return demoPage().then(
          (page) => outgoing.writeHead(200, { "content-type": TYPES[".html"] }).end(page),
          () => outgoing.writeHead(503).end("The pretend world is not there yet. Load this page again."),
        );
      const sent = found ?? path.join(folder, "index.html");
      outgoing.writeHead(200, { "content-type": TYPES[path.extname(sent)] ?? "application/octet-stream" });
      createReadStream(sent).pipe(outgoing);
    });
}).listen(port, () => console.log(`The app is open on http://localhost:${port}`));
