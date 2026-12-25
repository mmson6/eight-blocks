// What somebody types into a form of the numbers, and what we make of it. Every form reads amounts the same way.

/** "$1,444", "1444.50", "1 444" in cents. Null: it is no amount. Empty is null, too. */
export function centsOf(text: string): number | null {
  const clean = text.replace(/[$\s,]/g, "").replace(/¢$/, "");
  if (clean === "" || !/^\d{0,9}(\.\d{0,2})?$/.test(clean) || clean === ".") return null;
  const dollars = Number(clean);
  if (!Number.isFinite(dollars)) return null;
  return /¢\s*$/.test(text) ? Math.round(dollars) : Math.round(dollars * 100);
}
/** "18%", "18.5" in basis points. */
export function bpsOf(text: string): number | null {
  const clean = text.replace(/[%\s]/g, "").replace(",", ".");
  if (clean === "" || !/^\d{0,3}(\.\d{0,2})?$/.test(clean) || clean === ".") return null;
  return Math.round(Number(clean) * 100);
}
/** "23.4", "23.4 lb" */
export function poundsOf(text: string): number | null {
  const clean = text
    .replace(/lb?s?\.?|\s/gi, "")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(",", ".");
  if (clean === "" || !/^\d{0,6}(\.\d{0,2})?$/.test(clean) || clean === ".") return null;
  return Number(clean);
}
export function wholeOf(text: string): number | null {
  const clean = text.replace(/[,\s]/g, "");
  return /^\d{1,7}$/.test(clean) ? Number(clean) : null;
}

/** An amount as it stands in a field: "1,444" or "7.40". Empty for null. */
export const inField = (cents: number | null | undefined): string => {
  if (cents === null || cents === undefined) return "";
  const text = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `$${text}`;
};
export const percentInField = (bps: number | null | undefined): string =>
  bps === null || bps === undefined ? "" : `${Number((bps / 100).toFixed(2))}%`;
