import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { MAIL_NAMES } from "@eightblocks/backend";
import { tellMistake } from "@eightblocks/contracts";
import { BANK_FORM } from "./bank-form";
import { CARD_FIELDS } from "./card-fields";
import { consentPage } from "./consent";
import { demoPage } from "./demo-page";
import { openStage, type Stage, type StageOptions } from "./stage";
import { toldIn } from "./told";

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

/** Nobody behind the website answers, or only that it cannot, or that it broke, or nothing that a page can use. */
const DOWN = { gone: 0, away: 503, broken: 500, nonsense: 200 } as const;

/** A label that nobody can mail: the real one is a picture of the same size. */
const paperLabel = (name: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 400 600"><rect width="400" height="600" fill="#fff"/><rect x="10" y="10" width="380" height="580" fill="none" stroke="#000" stroke-width="3"/><text x="200" y="290" font-family="sans-serif" font-size="28" text-anchor="middle">Not a real label</text><text x="200" y="330" font-family="monospace" font-size="18" text-anchor="middle">${name.replace(/[^\w-]/g, "")}</text></svg>`;

/**
 * One address for the server under test and for the test's own wishes. `POST /test/reset` puts a fresh world behind
 * it, so the tests share nothing, and the website in front of it never notices.
 */
export async function startControl(
  options: StageOptions & {
    readonly port: number;
    /** How often the worker looks what waits. Without it, it stands right behind the server and works after every request. */
    readonly workerMs?: number;
  },
) {
  let stage: Stage = await openStage(options);
  let down: keyof typeof DOWN | null = null;
  /** So many wishes of a test are being made. Each comes in many steps, and the worker sees none of them before the last one. */
  let giving = 0;
  const closing = new Set<Promise<void>>();
  /** Which calls of the API somebody used since somebody last asked for it: one test, for the list of all calls. */
  const called = new Set<string>();
  /** The same for our emails. */
  const mailed = new Set<string>();
  let noted = 0;
  const noteMails = () => {
    const { sent } = stage.outside.mailbox;
    for (const m of sent.slice(noted)) if (m.template) mailed.add(m.template);
    noted = sent.length;
  };

  async function startAgain(empty = false): Promise<Stage> {
    const old = stage;
    noteMails();
    down = null;
    stage = await openStage({ ...options, empty });
    noted = 0;
    // A new world has never had a job, so all of them are due. They are over before somebody looks at it, or changes something.
    await stage.settle();
    const done = old.close().finally(() => closing.delete(done));
    closing.add(done);
    return stage;
  }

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
    if (url.pathname === "/test/connect.js") {
      response.writeHead(200, { "content-type": "text/javascript" });
      response.end(BANK_FORM);
      return;
    }
    if (url.pathname === "/test/bank") {
      const { secret, last4 } = await read(request);
      stage.outside.payouts.connect(String(secret).replace(/_secret$/, ""), String(last4));
      await stage.settle();
      return send(response, 200, {});
    }
    if (url.pathname === "/test/consent") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(consentPage(url.searchParams));
      return;
    }
    if (url.pathname === "/test/bank-account") {
      stage.outside.bankFeed.signedIn(String((await read(request)).secret));
      return send(response, 200, {});
    }
    if (url.pathname.startsWith("/test/labels/")) {
      response.writeHead(200, { "content-type": "image/svg+xml" });
      response.end(paperLabel(path.basename(url.pathname)));
      return;
    }
    if (url.pathname === "/test/reset") {
      const isNew = !url.searchParams.has("empty");
      await startAgain(!isNew);
      // A page of the test before can have asked once more.
      if (isNew) for (const used of [called, mailed]) used.clear();
      return send(response, 200, {});
    }
    if (await demoPage(stage, request, response, url, startAgain)) return;
    if (url.pathname === "/test/down") {
      const { on, as = "away" } = await read(request);
      down = on === true ? (as as keyof typeof DOWN) : null;
      return send(response, 200, {});
    }
    if (url.pathname === "/test/used") {
      noteMails();
      const used = { calls: [...called], mails: [...mailed] };
      called.clear();
      mailed.clear();
      return send(response, 200, {
        calls: { all: stage.server.opened.map((e) => `${e.method} ${e.path}`), used: used.calls },
        mails: { all: MAIL_NAMES, used: used.mails },
      });
    }
    if (url.pathname === "/test/problems") return send(response, 200, stage.problems);
    if (url.pathname === "/test/told") {
      await stage.settle();
      return send(response, 200, toldIn(stage.outside));
    }
    if (url.pathname.startsWith("/test/given/")) {
      const what = url.pathname.slice("/test/given/".length) as keyof typeof stage.given;
      const make = stage.given[what] as unknown;
      if (typeof make !== "function") return send(response, 404, { error: `Nobody can give "${what}"` });
      const wish = await read(request);
      // Nobody presses a button at the very beginning of a minute. There a second more or less would decide which minute a page shows.
      if (what === "clock" && wish.to) wish.to = new Date(Date.parse(String(wish.to)) + 20_000).toISOString();
      giving++;
      try {
        await stage.atRest();
        const given = await make.call(stage.given, wish);
        if (!options.workerMs) await stage.settle();
        return send(response, 200, given);
      } finally {
        giving--;
      }
    }
    if (url.pathname.startsWith("/files/demo/")) {
      // The bags without a background lie in a folder of their own.
      const isCut = url.pathname.startsWith("/files/demo/cut/");
      const name = path.basename(url.pathname);
      const file = await readFile(path.join(PICTURES, isCut ? "demo/cut" : "demo", name)).catch(() => null);
      response.writeHead(file ? 200 : 404, {
        "content-type": isCut ? "image/webp" : "image/jpeg",
        "cache-control": "max-age=3600",
      });
      response.end(file);
      return;
    }
    if (url.pathname.startsWith("/files/agreements/")) {
      // Every version is the same text here.
      const file = await readFile(path.join(PICTURES, "legal/agreements/2026-12-01.pdf")).catch(() => null);
      response.writeHead(file ? 200 : 404, { "content-type": "application/pdf" });
      response.end(file);
      return;
    }
    const paper = /^\/files\/private\/(receipt|license)s\/demo\.jpg$/.exec(url.pathname)?.[1];
    if (paper) {
      // Every receipt of the sample shop is the same paper, and so is every license.
      const file = await readFile(path.join(PICTURES, `demo/${paper}.jpg`)).catch(() => null);
      const open = file && url.searchParams.has("signed");
      response.writeHead(open ? 200 : 404, { "content-type": "image/jpeg" });
      response.end(open ? file : undefined);
      return;
    }
    if (url.pathname.startsWith("/files/")) {
      const file = stage.outside.files.all.get(decodeURIComponent(url.pathname.slice("/files/".length)));
      const open = file && (!url.pathname.startsWith("/files/private/") || url.searchParams.has("signed"));
      response.writeHead(open ? 200 : 404, { "content-type": file?.type ?? "text/plain" });
      response.end(open ? file.bytes : undefined);
      return;
    }
    // What the website tells us about it still arrives, or nobody would hear that a page broke.
    if (down === "gone") return void request.socket.destroy();
    if (down && url.pathname !== tellMistake.path) return send(response, DOWN[down], {});
    const before = stage;
    // The worker stands right behind the server then: nobody sees anything before it has done what came out of the last request.
    if (!options.workerMs) await before.atRest();
    response.on("finish", () => {
      if (!options.workerMs && request.method !== "GET" && before === stage) void before.settle();
    });
    const path_ = url.pathname.split("/");
    const named = (e: { readonly path: string }) =>
      e.path.split("/").filter((p) => !p.startsWith(":")).length;
    // "batches/next" fits "batches/:id", too. The one that names more is meant, as in the server itself.
    const [spec] = before.server.opened
      .filter((e) => {
        const parts = e.path.split("/");
        return (
          e.method === request.method &&
          parts.length === path_.length &&
          parts.every((p, i) => p.startsWith(":") || p === path_[i])
        );
      })
      .sort((a, b) => named(b) - named(a));
    if (spec) called.add(`${spec.method} ${spec.path}`);
    before.server.routing(request, response);
  }

  await new Promise<void>((ready) => server.listen(options.port, "127.0.0.1", ready));
  // Jobs that are due although nobody pressed anything.
  const tick = setInterval(() => {
    if (giving === 0) void stage.settle().catch(() => undefined);
  }, options.workerMs || 1000);
  return {
    async close() {
      clearInterval(tick);
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await Promise.all([stage.close(), ...closing]);
    },
  };
}
