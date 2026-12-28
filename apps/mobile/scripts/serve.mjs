// The app in a browser, for tests and pictures: `pnpm browser`, then `API_URL=http://127.0.0.1:4000 PORT=3200 node scripts/serve.mjs`.
// It gives out what the export made, and passes everything else on to the API, as the website does for the real app.

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { request as ask, createServer } from "node:http";
import path from "node:path";

const folder = path.resolve(import.meta.dirname, "../dist/browser");
const api = new URL(process.env.API_URL ?? "http://127.0.0.1:4000");
const port = Number(process.env.PORT ?? 3200);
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

createServer((incoming, outgoing) => {
  const { pathname } = new URL(incoming.url ?? "/", "http://app");
  if (FOR_THE_API.test(pathname)) {
    const passed = ask(
      {
        host: api.hostname,
        port: api.port,
        method: incoming.method,
        path: incoming.url,
        headers: incoming.headers,
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    );
    passed.on("error", () => outgoing.writeHead(503).end());
    incoming.pipe(passed);
    return;
  }
  const file = path.join(folder, path.normalize(pathname));
  void stat(file)
    .then((s) => (s.isFile() ? file : null))
    .catch(() => null)
    .then((found) => {
      // Every address of the app is the same page. The app itself reads what stands in it.
      const sent = found ?? path.join(folder, "index.html");
      outgoing.writeHead(200, { "content-type": TYPES[path.extname(sent)] ?? "application/octet-stream" });
      createReadStream(sent).pipe(outgoing);
    });
}).listen(port, () => console.log(`The app is open on http://localhost:${port}`));
