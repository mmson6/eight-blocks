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
