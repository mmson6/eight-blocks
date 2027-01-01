import type { RoastPlan } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { groupsOf, ownOf } from "../roast/packing";
import { batchesNow, greenIn, inPounds, toWeigh } from "../roast/plan";
import { paperPage, safe } from "./html";
import { type Paper, print } from "./printer";

// The plan and the bags on paper, for whoever hangs a list beside the roaster. No name of a customer stands on the plan.

const LETTER = { width: 8.5, height: 11 } as const;
const CSS = `body { padding: .6in .7in; font-size: 12pt; line-height: 1.35 } h1 { font-size: 25pt; letter-spacing: -.02em; line-height: 1.15 } h2 { font-size: 15pt; margin-top: .26in } .soft { color: #444 }
table { width: 100%; border-collapse: collapse; margin-top: .18in } td, th { text-align: left; padding: .09in .06in .09in 0; border-top: 1px solid #000; vertical-align: top } th { font-size: 10pt; font-weight: 600 }
.b { display: inline-block; width: .19in; height: .19in; border: 1.5px solid #000; border-radius: 50%; vertical-align: -.03in; margin-right: .08in } .w { display: inline-block; width: .8in; border-bottom: 1px solid #000 }
.c { columns: 2; column-gap: .4in } .c div { break-inside: avoid; padding: .055in 0; border-top: 1px solid #bbb }`;

export function roastPaper(plan: RoastPlan): Paper {
  const rows = plan.coffees.flatMap((c) => {
    const now = batchesNow(c);
    return Array.from({ length: Math.max(1, now.of) }, (_, i) => {
      const done = c.done.find((b) => b.number === i + 1);
      const mix =
        c.madeOf.length > 1
          ? `<br><span class="soft">${safe(w.list(c.madeOf.map((m) => `${m.name} ${toWeigh((now.each * m.shareBps) / 10_000, "lb")}`)))}</span>`
          : "";
      return `<tr><td>${i === 0 ? `<b>${safe(c.name)}</b><br><span class="soft">${inPounds(c.grams)} roasted</span>` : ""}</td><td><span class="b"></span>${i + 1}</td><td>${toWeigh(now.each, "lb")} lb${mix}</td><td>${done?.greenGrams ? toWeigh(done.greenGrams, "lb") : '<span class="w">&nbsp;</span>'}</td><td>${done?.roastedGrams ? (done.roastedGrams / 453.592_37).toFixed(2) : '<span class="w">&nbsp;</span>'}</td></tr>`;
    });
  });
  return {
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: CSS,
      body: `<h1>${safe(w.longDay(plan.on))}</h1><p class="soft">${toWeigh(greenIn(plan), "lb")} lb green</p>
<table><tr><th>Coffee</th><th>Batch</th><th>Green</th><th>In</th><th>Out</th></tr>${rows.join("")}</table>`,
    }),
  };
}
export function packPaper(plan: RoastPlan): Paper {
  const groups = groupsOf(plan).map(
    (g) =>
      `<h2>${safe(g.name)}, ${w.count(g.of, "bag")}</h2>${g.grinds
        .map(
          (x) =>
            `<p class="soft" style="margin-top:.08in">${safe(x.grind)}</p><div class="c">${x.cards
              .map(
                (card) =>
                  `<div><span class="b"></span><b>${safe(card.name)}</b> ${safe(card.line)}${card.get === "shipping" ? ", box" : ""}${card.gift ? ", gift" : ""}${card.restOn ? `, the rest on ${w.nearDay(card.restOn, plan.on)}` : card.alsoFrom ? `, with the bag from ${w.monthDay(card.alsoFrom)}` : ""}</div>`,
              )
              .join("")}</div>`,
        )
        .join("")}`,
  );
  const own = ownOf(plan);
  return {
    ...LETTER,
    html: paperPage({
      ...LETTER,
      css: CSS,
      body: `<h1>Bags of ${safe(w.longDay(plan.on))}</h1><p class="soft">${w.count(plan.bagsToPack.length, "bag")} for people here</p>${groups.join("")}${
        own.length > 0
          ? `<h2>Your own</h2><div class="c">${own.map((l) => `<div><span class="b"></span><b>${safe(l.name)}</b> ${safe(l.line)}${l.where === "Cafés" ? "" : `. ${l.where}`}</div>`).join("")}</div>`
          : ""
      }`,
    }),
  };
}
export const printRoastList = (plan: RoastPlan): Promise<boolean> => print(roastPaper(plan));
export const printPackList = (plan: RoastPlan): Promise<boolean> => print(packPaper(plan));
