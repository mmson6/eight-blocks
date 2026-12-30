import type { IncomingMessage, ServerResponse } from "node:http";
import type { Stage } from "./stage";

// The desk behind `pnpm demo`: be somebody else, move the clock, read the emails. It exists only here. The API of the real
// site has no such page, because nothing of apps/stage is ever deployed.

const PEOPLE = {
  dana: { email: "dana@example.com", name: "Dana Kim", is: "A customer", to: "/" },
  ana: { email: "ana@bluedoorroasters.example", name: "Ana", is: "Owns Blue Door Roasters", to: "/roaster" },
  mia: { email: "mia@bluedoorroasters.example", name: "Mia", is: "Manages Blue Door", to: "/roaster" },
  jamie: { email: "jamie@bluedoorroasters.example", name: "Jamie", is: "Staff at Blue Door", to: "/roaster" },
  theo: {
    email: "theo@cedarandsons.example",
    name: "Theo",
    is: "Owns Cedar & Sons, which ships",
    to: "/roaster",
  },
  sam: {
    email: "sam@fullertonstudio.example",
    name: "Sam",
    is: "Orders 5 lb bags for an office. Bring in the cafés first",
    to: "/business",
  },
  us: { email: "mike@eightblocks.example", name: "Mike", is: "One of us, with every right", to: "/admin" },
} as const;
type Who = keyof typeof PEOPLE;

const FILLS = {
  orders: "Five orders for Tuesday’s roast",
  numbers: "Two years of numbers for Blue Door",
  cafes: "Cafés and an office that buy 5 lb bags",
} as const;

const safe = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const LOOK = `body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:860px;padding:32px 20px 80px;color:#1f2024}
h1{font-weight:400;font-size:34px;margin:0 0 6px}h2{font-size:18px;margin:40px 0 8px}p{color:#62615e;margin:0 0 12px}
form{display:inline}button{font:inherit;padding:10px 18px;border-radius:99px;border:1px solid #1f2024;background:#fff;cursor:pointer}
ul{list-style:none;padding:0;margin:0}li{display:flex;gap:16px;align-items:center;justify-content:space-between;border-top:1px solid #e3e1dc;padding:12px 0}
small{display:block;color:#62615e}a{color:#1f5f9f}.row{display:flex;gap:10px;flex-wrap:wrap}`;

const button = (action: string, name: string, value: string, words: string): string =>
  `<form method="post" action="/test/demo/${action}"><input type="hidden" name="${name}" value="${value}"><button>${safe(words)}</button></form>`;

function page(stage: Stage): string {
  const now = stage.outside.clock.now();
  const time = (at: Date) =>
    at.toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "full", timeStyle: "short" });
  const mails = stage.outside.mailbox.sent.map((m, i) => ({ ...m, i })).reverse();
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Demo desk</title><style>${LOOK}</style>
<h1>Demo desk</h1><p>Everything here is made up. Keep this page open in one tab and the product in another.</p>
<h2>Who are you?</h2><p>One browser is one person, on the website and in both apps. To be a customer and somebody of a shop at the same time, open this desk in a private window, too, and be the other one there.</p><ul>${(
    Object.keys(PEOPLE) as Who[]
  )
    .map((who) => {
      const p = PEOPLE[who];
      return `<li><span><strong>${safe(p.name)}</strong><small>${safe(p.is)}</small></span>${button("be", "who", who, `Be ${p.name}`)}</li>`;
    })
    .join(
      "",
    )}<li><span><strong>Nobody</strong><small>A visitor without an account</small></span>${button("be", "who", "nobody", "Sign out")}</li></ul>
<h2>What time is it?</h2><p>${time(now)} in Chicago</p>
<div class="row">${button("clock", "how", "hour", "An hour later")}${button("clock", "how", "morning", "Tomorrow, 8:05 am")}${button("clock", "how", "week", "A week later")}</div>
<h2>Something to look at</h2><div class="row">${(Object.keys(FILLS) as (keyof typeof FILLS)[])
    .map((what) => button("fill", "what", what, FILLS[what]))
    .join("")}${button("again", "how", "samples", "Start from the beginning")}</div>
<p style="margin-top:16px">Or see the site on the day it goes online: no shop, no customer, no open city. Then be Mike, and open it.</p>
<div class="row">${button("again", "how", "nothing", "The very first day")}</div>
<h2>Emails</h2><p>Sign-in codes come here too. The newest first.</p><ul>${
    mails.length === 0
      ? "<li>None yet</li>"
      : mails
          .map(
            (m) =>
              `<li><span><a href="/test/demo/mail?n=${m.i}">${safe(m.subject)}</a><small>To ${safe(m.to)}</small></span></li>`,
          )
          .join("")
  }</ul></html>`;
}

const NAMES = ["Priya Shah", "Sam Park", "Lena Ortiz", "Omar Haddad", "June Lee"];

async function fill(stage: Stage, what: string): Promise<void> {
  if (what === "numbers") await stage.given.business();
  if (what === "cafes") await stage.given.wholesale();
  if (what !== "orders") return;
  const coffees = ["ethiopia-guji-hambela", "rwanda-nyamasheke", "honduras-marcala"];
  for (const [i, name] of NAMES.entries())
    await stage.given.order({
      email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
      name,
      lines: [{ coffee: `blue-door/${coffees[i % coffees.length]}`, quantity: 1 + (i % 2) }],
    });
}

/** Answers everything below /test/demo. True: it was for us, and it is answered. */
export async function demoPage(
  stage: Stage,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  startAgain: (empty?: boolean) => Promise<Stage>,
): Promise<boolean> {
  if (url.pathname !== "/test/demo" && !url.pathname.startsWith("/test/demo/")) return false;
  const html = (body: string) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(body);
    return true;
  };
  if (request.method !== "POST") {
    await stage.settle();
    if (url.pathname === "/test/demo/mail") {
      const mail = stage.outside.mailbox.sent[Number(url.searchParams.get("n"))];
      return html(mail?.html ?? "There is no such email.");
    }
    return html(page(stage));
  }
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const asked = new URLSearchParams(Buffer.concat(parts).toString());
  const headers: Record<string, string | string[]> = { location: "/test/demo" };
  switch (url.pathname.slice("/test/demo/".length)) {
    case "be": {
      // Whoever was signed in before is out, with every cookie of theirs.
      const before = (request.headers.cookie ?? "").split(";").flatMap((c) => c.split("=")[0]?.trim() || []);
      const cookies = before.map((name) => `${name}=; Path=/; Max-Age=0`);
      const person = PEOPLE[asked.get("who") as Who] as (typeof PEOPLE)[Who] | undefined;
      if (person) {
        const signed = await stage.given.signedIn({
          email: person.email,
          name: person.name,
          passkey: person.to === "/admin",
        });
        cookies.push(...signed.cookies.map((c) => `${c.name}=${c.value}; Path=/; HttpOnly; SameSite=Lax`));
      }
      headers["set-cookie"] = cookies;
      headers.location = person?.to ?? "/";
      break;
    }
    case "clock": {
      const how = asked.get("how");
      if (how === "hour") await stage.given.clock({ minutes: 60 });
      if (how === "week") await stage.given.clock({ days: 7 });
      if (how === "morning") {
        const tomorrow = new Date(stage.outside.clock.now().getTime() + 86_400_000)
          .toISOString()
          .slice(0, 10);
        await stage.given.clock({ to: `${tomorrow}T13:05:00Z` });
      }
      break;
    }
    case "fill":
      await fill(stage, asked.get("what") ?? "");
      break;
    case "again":
      if (asked.get("how") === "nothing") {
        // The day the site goes online: the migrations, the first of us, and where the ZIP codes lie.
        const fresh = await startAgain(true);
        await fresh.given.firstOfUs(PEOPLE.us);
        await fresh.given.places();
      } else await startAgain();
      break;
  }
  response.writeHead(303, headers);
  response.end();
  return true;
}
