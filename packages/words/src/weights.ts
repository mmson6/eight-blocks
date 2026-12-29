// Weights that somebody types beside a scale. A shop in America thinks in pounds, and some scales and some roasters think in kilograms.

const GRAMS = { lb: 453.59237, oz: 28.349523125, kg: 1000, g: 1 } as const;
export type WeightUnit = keyof typeof GRAMS;

export const gramsIn = (amount: number, unit: WeightUnit): number => amount * GRAMS[unit];
export const fromGrams = (grams: number, unit: WeightUnit): number => grams / GRAMS[unit];

const UNITS: Readonly<Record<string, WeightUnit>> = {
  "": "lb",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  "#": "lb",
  oz: "oz",
  kg: "kg",
  kgs: "kg",
  kilo: "kg",
  kilos: "kg",
  g: "g",
  gr: "g",
  grams: "g",
};

/**
 * "23.4", "23,4 lb", "1,200 lbs", "10.5 kg", "10500 g": in pounds, to a hundredth. Without a unit it is `usual`. null: it is no weight, or it could
 * mean two things.
 */
export function poundsOf(text: string, usual: WeightUnit = "lb"): number | null {
  const m = /^([\d.,\s]+?)\s*([a-z#]*)\.?$/i.exec(text.trim());
  if (!m?.[1]) return null;
  const word = (m[2] ?? "").toLowerCase();
  const unit = word === "" ? usual : UNITS[word];
  if (!unit) return null;
  const clean = m[1]
    .replace(/\s/g, "")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(",", ".");
  if (clean === "" || clean === "." || !/^\d{0,7}(\.\d{0,3})?$/.test(clean)) return null;
  const amount = Number(clean);
  if (unit === "lb") return /\.\d{3}$/.test(clean) ? null : amount;
  return Math.round(fromGrams(gramsIn(amount, unit), "lb") * 100) / 100;
}

/** 4.7 lb as somebody reads it on their scale: "4.70 lb", "2.13 kg", "2,132 g" */
export function weightIn(pounds: number, unit: WeightUnit): string {
  const amount = fromGrams(gramsIn(pounds, "lb"), unit);
  return unit === "g"
    ? `${Math.round(amount).toLocaleString("en-US")} g`
    : `${amount.toFixed(unit === "oz" ? 1 : 2)} ${unit}`;
}
