/** An empty bag with its valve and label. Around them a padded mailer, from three bags on a box. */
const BAG_GRAMS = 15;
const MAILER_GRAMS = 40;
const BOX_GRAMS = 150;
const GRAMS_PER_OUNCE = 28.349523125;

/**
 * For these weights a shop has a price on its pages (`shipping_estimate`): one, two, three, five, ten and twenty pounds.
 * The mail charges by the pound, so each is the last full gram below it.
 */
export const ESTIMATED_GRAMS = [453, 907, 1360, 2267, 4535, 9071] as const;

/** The outside of a box in inches, the longest side first. */
export interface BoxSize {
  readonly length: number;
  readonly width: number;
  readonly height: number;
}
/** The box a shop takes for so much coffee. */
export interface OwnBox extends BoxSize {
  readonly upToGrams: number;
}
/** What the label service has to know about a box. */
export interface Parcel {
  readonly grams: number;
  readonly size: BoxSize;
}

/**
 * Since July 12, 2026 the mail takes no commercial label without a size, and a wrong one will cost $3.00
 * (https://www.govinfo.gov/content/pkg/FR-2026-03-31/html/2026-06223.htm). Until a shop has measured its boxes we take these **(proposed)**:
 * a padded mailer for one bag and for two, then boxes. All but the last stay below one cubic foot, above which the mail charges for the
 * space. One row for each weight that has a price, and one for all above it.
 */
export const USUAL_BOXES: readonly OwnBox[] = [
  { upToGrams: 453, length: 10, width: 7, height: 3 },
  { upToGrams: 907, length: 12, width: 9, height: 4 },
  { upToGrams: 1360, length: 12, width: 9, height: 6 },
  { upToGrams: 2267, length: 12, width: 10, height: 7 },
  { upToGrams: 4535, length: 14, width: 10, height: 8 },
  { upToGrams: 9071, length: 14, width: 11, height: 11 },
  { upToGrams: 31_750, length: 18, width: 14, height: 12 },
];

/** The box of this shop for this weight, or the usual one. */
export function sizeFor(own: readonly OwnBox[], grams: number): BoxSize {
  const usual = USUAL_BOXES.find((b) => grams <= b.upToGrams) ?? USUAL_BOXES.at(-1);
  if (!usual) throw new RangeError("There are no boxes");
  const { length, width, height } = own.find((b) => b.upToGrams === usual.upToGrams) ?? usual;
  return { length, width, height };
}

/** Longer around than this costs an extra price, and no box of coffee is. */
const MOST_AROUND = 108;

/** The sides in the order the mail wants them, to a tenth of an inch. Null: such a box does not go. */
export function boxSize(sides: readonly [number, number, number]): BoxSize | null {
  const [length = 0, width = 0, height = 0] = sides
    .map((side) => Math.round(side * 10) / 10)
    .sort((a, b) => b - a);
  const fits = height >= 0.5 && length >= 6 && length + 2 * (width + height) <= MOST_AROUND;
  return fits ? { length, width, height } : null;
}

/**
 * What a box weighs, for the price a customer sees (`shipping_estimate.up_to_grams`) and for the label.
 * The carrier weighs every box and bills us what the label left out, so we round up to the next ounce.
 */
export function boxOf(bags: readonly { readonly grams: number; readonly quantity: number }[]): {
  readonly grams: number;
  readonly ounces: number;
} {
  if (bags.length === 0) throw new RangeError("An empty box is not sent");
  const count = bags.reduce((sum, b) => sum + b.quantity, 0);
  const wrapping = count > 2 ? BOX_GRAMS : MAILER_GRAMS;
  const grams = bags.reduce((sum, b) => sum + (b.grams + BAG_GRAMS) * b.quantity, wrapping);
  const ounces = Math.ceil(grams / GRAMS_PER_OUNCE - 1e-9);
  return { grams: Math.round(grams), ounces };
}
