import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { CARD_FIELDS } from "./card-fields";
import { openStage, type Stage, type StageOptions } from "./stage";

const PICTURES = path.resolve(import.meta.dirname, "../../../assets");

const read = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const text = Buffer.concat(parts).toString();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
};
const send = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

/**
 * One address for the server under test and for the test's own wishes. `POST /test/reset` puts a fresh world behind
 * it, so the tests share nothing, and the website in front of it never notices.
 */
export async function startControl(options: StageOptions & { readonly port: number }) {
  let stage: Stage = await openStage(options);
  const closing = new Set<Promise<void>>();
  /** Which calls of the API somebody used since this process started, for the list of all calls. */
  const called = new Set<string>();

  const server = createServer((request, response) => {
    void answer(request, response).catch((error: unknown) => {
      if (response.headersSent) response.end();
      else send(response, 500, { error: error instanceof Error ? error.stack : String(error) });
    });
  });

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", "http://stage");
    if (url.pathname === "/test/stripe.js") {
      response.writeHead(200, { "content-type": "text/javascript" });
      response.end(CARD_FIELDS);
      return;
    }
    if (url.pathname === "/test/reset") {
      const old = stage;
      stage = await openStage(options);
      const done = old.close().finally(() => closing.delete(done));
      closing.add(done);
      return send(response, 200, {});
    }
    if (url.pathname === "/test/routes") {
      return send(response, 200, {
        open: stage.server.opened.map((e) => `${e.method} ${e.path}`),
        called: [...called],
      });
    }
    if (url.pathname === "/test/problems") return send(response, 200, stage.problems);
    if (url.pathname.startsWith("/test/given/")) {
      const what = url.pathname.slice("/test/given/".length) as keyof typeof stage.given;
      const make = stage.given[what] as unknown;
      if (typeof make !== "function") return send(response, 404, { error: `Nobody can give "${what}"` });
      return send(response, 200, await make.call(stage.given, await read(request)));
    }
    if (url.pathname.startsWith("/files/demo/")) {
      const name = path.basename(url.pathname);
      const file = await readFile(path.join(PICTURES, "demo", name)).catch(() => null);
      response.writeHead(file ? 200 : 404, { "content-type": "image/jpeg", "cache-control": "max-age=3600" });
      response.end(file);
      return;
    }
    if (url.pathname.startsWith("/files/")) {
      const file = stage.outside.files.all.get(decodeURIComponent(url.pathname.slice("/files/".length)));
      const open = file && (!url.pathname.startsWith("/files/private/") || url.searchParams.has("signed"));
      response.writeHead(open ? 200 : 404, { "content-type": file?.type ?? "text/plain" });
      response.end(open ? file.bytes : undefined);
      return;
    }
    const before = stage;
    response.on("finish", () => {
      // What a request has put in line happens at once, as if the worker stood right behind it.
      if (request.method !== "GET" && before === stage) void before.settle();
    });
    const path_ = url.pathname.split("/");
    const spec = before.server.opened.find((e) => {
      const parts = e.path.split("/");
      return (
        e.method === request.method &&
        parts.length === path_.length &&
        parts.every((p, i) => p.startsWith(":") || p === path_[i])
      );
    });
    if (spec) called.add(`${spec.method} ${spec.path}`);
    before.server.routing(request, response);
  }

  await new Promise<void>((ready) => server.listen(options.port, "127.0.0.1", ready));
  // Jobs that are due although nobody pressed anything.
  const tick = setInterval(() => void stage.settle().catch(() => undefined), 1000);
  return {
    async close() {
      clearInterval(tick);
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await Promise.all([stage.close(), ...closing]);
    },
  };
}
