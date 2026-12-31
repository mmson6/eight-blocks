// One look for all emails (Web 5.1 to 5.80): 600 px, the logo, a light title, a few lines, one button. A template
// says what stands in it, and this file writes it as HTML and as plain text, so both always say the same.

/** In texts: **bold** and [words](https://…). Everything else is shown as it is. */
export type Block =
  | { readonly title: string }
  | { readonly code: string }
  | { readonly text: string }
  | { readonly small: string }
  | { readonly photo: string; readonly alt: string }
  | { readonly coffees: readonly CoffeeInMail[]; readonly at?: string; readonly note?: string }
  | { readonly facts: readonly (readonly [string, string])[] }
  | { readonly money: readonly MoneyInMail[] }
  | { readonly button: string; readonly to: string; readonly quiet?: boolean }
  | { readonly buttons: readonly { readonly label: string; readonly to: string }[] }
  | { readonly panel: string; readonly text: string }
  | { readonly columns: readonly ColumnInMail[]; readonly alt: string }
  | { readonly line: true };

export interface CoffeeInMail {
  readonly name: string;
  readonly detail: string;
  readonly price?: string;
  readonly photo?: string | null;
}

export interface MoneyInMail {
  readonly label: string;
  readonly amount: string;
  /** `ours`: we pay it. `total`: the last line. */
  readonly kind?: "ours" | "total";
}

/** One bar of a small chart: the last one is dark. Below zero it hangs under the line. */
export interface ColumnInMail {
  /** "Apr 5". Empty: only some of them carry a day. */
  readonly label: string;
  readonly value: number;
  /** "$1,007" */
  readonly shown: string;
}

export interface Mail {
  readonly subject: string;
  readonly blocks: readonly Block[];
  /** The name in "From". A line from a shop carries its name, and answers still go through us. */
  readonly from?: string;
  /** Why this person gets it. Every mail that sells something says so, and has a way to stop (docs/JOBS_AND_MESSAGES.md). */
  readonly why?: string;
  /** Opens "Emails stopped" without signing in (Web 4.12). */
  readonly stopUrl?: string;
  /** One more sentence at the end. */
  readonly foot?: string;
}

export interface Look {
  /** Where the logo and the pictures are. */
  readonly webUrl: string;
  /** The law wants a postal address in every mail that sells something. We put it under all of them. */
  readonly postalAddress: string;
}

const C = {
  ink: "#1E2226",
  muted: "#5B6168",
  accent: "#2F6FB5",
  line: "#E3E0DA",
  surface: "#F5F3EF",
};
const FONT = "font-family:'Instrument Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

const safe = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const inline = (s: string): string =>
  safe(s)
    .replace(LINK, `<a href="$2" style="color:${C.accent};font-weight:600;text-decoration:none">$1</a>`)
    .replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${C.ink};font-weight:600">$1</strong>`);
const plain = (s: string): string => s.replace(LINK, "$1: $2").replace(/\*\*([^*]+)\*\*/g, "$1");

const row = (inner: string, gap = 20): string =>
  `<tr><td style="padding:0 0 ${gap}px;${FONT};font-size:16px;line-height:25px;color:${C.ink}">${inner}</td></tr>`;
const table = (inner: string, style = ""): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${style}">${inner}</table>`;

function button(label: string, to: string, quiet: boolean): string {
  const look = quiet
    ? `background:#FFFFFF;color:${C.ink};border:1px solid ${C.ink}`
    : `background:${C.accent};color:#FFFFFF;border:1px solid ${C.accent}`;
  return `<a href="${safe(to)}" style="display:block;${look};border-radius:26px;padding:14px 20px;text-align:center;${FONT};font-size:16px;line-height:22px;font-weight:600;text-decoration:none">${safe(label)}</a>`;
}

/** Bars out of table cells, because mail programs draw nothing else. */
function columns(bars: readonly ColumnInMail[], alt: string): string {
  const most = Math.max(1, ...bars.map((b) => b.value));
  const least = Math.min(0, ...bars.map((b) => b.value));
  const height = 120;
  const above = Math.round((height * most) / (most - least));
  const under = least < 0 ? height - above : 0;
  const width = `${(100 / bars.length).toFixed(2)}%`;
  const last = bars.length - 1;
  const bar = (tall: number, i: number) =>
    `<div style="height:${tall}px;background:${i === last ? C.accent : "#B9CDE4"};font-size:0;line-height:0">&nbsp;</div>`;
  const cell = (inner: string, at: "bottom" | "top", style = "") =>
    `<td width="${width}" valign="${at}" style="padding:0 2px;vertical-align:${at};${style}">${inner}</td>`;
  const top = bars
    .map((b, i) => {
      const tall = b.value > 0 ? Math.max(2, Math.round((above * b.value) / most)) : 0;
      const shown =
        i === last
          ? `<div style="${FONT};font-size:13px;line-height:18px;font-weight:600;color:${C.ink};text-align:right;white-space:nowrap">${safe(b.shown)}</div>`
          : "";
      return cell(`${shown}${tall ? bar(tall, i) : ""}`, "bottom", `height:${above + 18}px;`);
    })
    .join("");
  const low = under
    ? `<tr>${bars
        .map((b, i) =>
          cell(
            b.value < 0 ? bar(Math.max(2, Math.round((under * b.value) / least)), i) : "",
            "top",
            `height:${under}px;`,
          ),
        )
        .join("")}</tr>`
    : "";
  const labels = bars
    .map(
      (b) =>
        `<td style="${FONT};font-size:12px;line-height:18px;color:${C.muted};padding:4px 0 0 2px;white-space:nowrap;border-top:1px solid ${C.line}"><div style="width:1px">${safe(b.label)}</div></td>`,
    )
    .join("");
  return `<table role="img" aria-label="${safe(alt)}" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;table-layout:fixed"><tr>${top}</tr>${low}<tr>${labels}</tr></table>`;
}

function html(block: Block): string {
  if ("title" in block) {
    return row(
      `<h1 style="margin:0;${FONT};font-size:30px;line-height:36px;font-weight:400;letter-spacing:-0.035em;color:${C.ink}">${safe(block.title)}</h1>`,
    );
  }
  if ("code" in block) {
    return row(
      `<span style="font-size:60px;line-height:68px;letter-spacing:-0.05em">${safe(block.code)}</span>`,
    );
  }
  if ("photo" in block) {
    return row(
      `<img src="${safe(block.photo)}" alt="${safe(block.alt)}" width="536" style="display:block;width:100%;height:auto;border:0">`,
    );
  }
  if ("coffees" in block) {
    const lines = block.coffees
      .map(
        (c) =>
          `<tr>${c.photo ? `<td width="74" style="padding:0 14px 12px 0;vertical-align:middle"><img src="${safe(c.photo)}" alt="" width="60" height="76" style="display:block;width:60px;height:76px;object-fit:cover;border:0"></td>` : ""}<td style="padding:0 0 12px;${FONT};font-size:16px;line-height:24px;color:${C.ink};vertical-align:middle"><strong style="font-weight:600">${safe(c.name)}</strong><br><span style="font-size:14px;line-height:20px;color:${C.muted}">${safe(c.detail)}</span></td><td align="right" style="padding:0 0 12px 12px;${FONT};font-size:15px;font-weight:600;color:${C.ink};vertical-align:middle;white-space:nowrap">${safe(c.price ?? "")}</td></tr>`,
      )
      .join("");
    const at = block.at ? `<div style="font-weight:600;padding:0 0 12px">${safe(block.at)}</div>` : "";
    const note = block.note
      ? `<div style="font-size:15px;line-height:23px;color:${C.muted}">${inline(block.note)}</div>`
      : "";
    return row(`${at}${table(lines)}${note}`);
  }
  if ("facts" in block) {
    return row(
      table(
        block.facts
          .map(
            ([name, value]) =>
              `<tr><td style="border-top:1px solid ${C.line};padding:14px 16px 14px 0;${FONT};font-size:16px;line-height:24px;color:${C.muted};vertical-align:top;white-space:nowrap">${safe(name)}</td><td align="right" style="border-top:1px solid ${C.line};padding:14px 0;${FONT};font-size:16px;line-height:24px;font-weight:500;color:${C.ink};vertical-align:top">${value.split("\n").map(inline).join("<br>")}</td></tr>`,
          )
          .join(""),
      ),
    );
  }
  if ("money" in block) {
    return row(
      table(
        block.money
          .map((m) => {
            const color = m.kind === "ours" ? C.accent : m.kind === "total" ? C.ink : C.muted;
            const weight = m.kind ? 600 : 400;
            return `<tr><td style="padding:3px 12px 3px 0;${FONT};font-size:15px;line-height:22px;color:${color};font-weight:${weight}">${safe(m.label)}</td><td align="right" style="padding:3px 0;${FONT};font-size:15px;line-height:22px;color:${m.kind === "ours" ? C.accent : C.ink};font-weight:${weight};white-space:nowrap">${safe(m.amount)}</td></tr>`;
          })
          .join(""),
      ),
    );
  }
  if ("button" in block) return row(button(block.button, block.to, block.quiet ?? false), 14);
  if ("buttons" in block) {
    const width = Math.floor(100 / block.buttons.length);
    return row(
      table(
        `<tr>${block.buttons.map((b, i) => `<td width="${width}%" style="padding:0 ${i < block.buttons.length - 1 ? 6 : 0}px 0 ${i > 0 ? 6 : 0}px">${button(b.label, b.to, true)}</td>`).join("")}</tr>`,
      ),
      14,
    );
  }
  if ("panel" in block) {
    return row(
      table(
        `<tr><td style="background:${C.surface};padding:20px;${FONT};font-size:16px;line-height:24px;color:${C.ink}"><strong style="font-weight:600">${safe(block.panel)}</strong><br><span style="font-size:15px;color:${C.muted}">${inline(block.text)}</span></td></tr>`,
      ),
    );
  }
  if ("columns" in block) return row(columns(block.columns, block.alt));
  if ("line" in block)
    return row(`<div style="border-top:1px solid ${C.line};font-size:0;line-height:0">&nbsp;</div>`);
  if ("small" in block) {
    return row(
      `<span style="font-size:14px;line-height:21px;color:${C.muted}">${inline(block.small)}</span>`,
    );
  }
  return row(`<span style="color:${C.muted}">${inline(block.text)}</span>`);
}

function text(block: Block): string {
  if ("title" in block) return block.title;
  if ("code" in block) return block.code;
  if ("photo" in block) return "";
  if ("coffees" in block) {
    // A new coffee can be without tasting notes.
    const lines = block.coffees.map((c) => `- ${[c.name, c.detail, c.price].filter(Boolean).join(", ")}`);
    return [block.at, ...lines, block.note && plain(block.note)].filter(Boolean).join("\n");
  }
  if ("facts" in block)
    return block.facts.map(([n, v]) => `${n}: ${plain(v).replace(/\n/g, "; ")}`).join("\n");
  if ("money" in block) return block.money.map((m) => `${m.label}: ${m.amount}`).join("\n");
  if ("button" in block) return `${block.button}: ${block.to}`;
  if ("buttons" in block) return block.buttons.map((b) => `${b.label}: ${b.to}`).join("\n");
  if ("panel" in block) return `${block.panel}\n${plain(block.text)}`;
  if ("columns" in block) return `${block.alt}: ${block.columns.map((b) => b.shown).join(", ")}`;
  if ("line" in block) return "";
  return plain("small" in block ? block.small : block.text);
}

export function render(mail: Mail, look: Look): { readonly html: string; readonly text: string } {
  const why = mail.why
    ? `${mail.why}${mail.stopUrl ? ` [Stop these emails](${mail.stopUrl})` : ""}`
    : "Questions? Reply to this email. A person reads it.";
  const foot = [mail.foot, why, look.postalAddress].filter((x): x is string => Boolean(x));
  const body = mail.blocks.map(html).join("");
  return {
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${safe(mail.subject)}</title></head><body style="margin:0;padding:0;background:#FFFFFF"><main>${table(
      `<tr><td align="center" style="padding:28px 16px 32px">${table(
        `${row(`<img src="${safe(look.webUrl)}/email-logo.png" alt="Eight Blocks" width="133" height="24" style="display:block;border:0">`, 24)}${body}<tr><td style="border-top:1px solid ${C.line};padding:18px 0 0;${FONT};font-size:13px;line-height:21px;color:${C.muted}">${foot.map(inline).join("<br>")}</td></tr>`,
        "max-width:536px;margin:0 auto",
      )}</td></tr>`,
    )}</main></body></html>`,
    text: `${[...mail.blocks.map(text), foot.map(plain).join("\n")].filter(Boolean).join("\n\n")}\n`,
  };
}
