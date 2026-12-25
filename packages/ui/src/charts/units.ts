/** How the numbers of an axis are written. A name, not a function: a page on the server can say it to a chart. */
export type Unit =
  /** 1,007 */
  | "count"
  /** 1.6 */
  | "decimal"
  /** Cents as "$1,007" */
  | "dollars"
  /** Cents as "$4.99" */
  | "cents"
  /** 0.18 as "18%" */
  | "percent"
  /** 13.1, which is a percent already, as "13.1%" */
  | "points"
  /** Pounds, "57 lb" */
  | "pounds";

const grouped = (n: number): string => Math.abs(Math.round(n)).toLocaleString("en-US");

export function writeUnit(unit: Unit, v: number): string {
  const minus = v < 0 ? "−" : "";
  switch (unit) {
    case "count":
      return `${minus}${grouped(v)}`;
    case "decimal":
      return `${minus}${Math.abs(v).toFixed(1)}`;
    case "dollars":
      return `${minus}$${grouped(v / 100)}`;
    case "cents":
      return `${minus}$${(Math.abs(v) / 100).toFixed(2)}`;
    case "percent":
      return `${minus}${Number((Math.abs(v) * 100).toFixed(1))}%`;
    case "points":
      return `${minus}${Number(Math.abs(v).toFixed(1))}%`;
    case "pounds":
      return `${minus}${grouped(v)} lb`;
  }
}
