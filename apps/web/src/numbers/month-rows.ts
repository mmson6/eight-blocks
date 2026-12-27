import type { MonthPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export interface MonthRow {
  readonly title: string;
  readonly now: string;
  readonly before: string;
  readonly change: string;
}
const share = (now: number, before: number): string => {
  if (before <= 0) return "";
  const p = Math.round((now / before - 1) * 100);
  return p === 0 ? "Same" : `${p > 0 ? "+" : "−"}${Math.abs(p)}%`;
};

/** A month beside the same one a year before, for the page and for paper (Web 15.2). */
export function monthRows(m: MonthPage): readonly MonthRow[] {
  const { now, before } = m;
  const rows: [title: string, now: number, before: number | null, unit: "$" | "" | "once"][] = [
    ["Sales", now.sales, before?.sales ?? null, "$"],
    ["Bags sold", now.bags, before?.bags ?? null, ""],
    ["Left after bag costs", now.left, before?.left ?? null, "$"],
    ["Costs of the shop", now.shop, before?.shop ?? null, "$"],
    ["Repairs and other one-offs", now.oneOffs, before?.oneOffs ?? null, "once"],
    [m.kept >= 0 ? "What you kept" : "What it cost you", now.kept, before?.kept ?? null, "$"],
  ];
  const show = (v: number | null, unit: string) =>
    v === null
      ? "No numbers yet"
      : unit === ""
        ? v.toLocaleString("en-US")
        : unit === "once" && v === 0
          ? "None"
          : w.dollars(v);
  return rows.map(([title, a, b, unit]) => ({
    title,
    now: show(a, unit),
    before: show(b, unit),
    change:
      b === null
        ? ""
        : unit === "once"
          ? a === b
            ? "Same"
            : `${a > b ? "+" : "−"}${w.dollars(Math.abs(a - b))}`
          : Math.abs(a - b) <= 20 && unit === "$"
            ? "Same"
            : share(a, b),
  }));
}
