const GRAMS_PER_OUNCE = 28.349523125;
const ounces = (grams: number): string => {
  const oz = grams / GRAMS_PER_OUNCE;
  return `${oz < 10 ? Number(oz.toFixed(1)) : Math.round(oz)} oz`;
};

/** What a recipe says, for a kitchen with another scale: "Pour slowly to 150 g" → "Pour slowly to 5.3 oz", "203°F" → "95°C". */
export function inUnits(
  text: string,
  { ounces: isOunces, celsius }: { readonly ounces: boolean; readonly celsius: boolean },
): string {
  const weighed = isOunces
    ? text.replace(/(\d+(?:\.\d+)?)\s?g\b/g, (_, grams: string) => ounces(Number(grams)))
    : text;
  return celsius
    ? weighed.replace(/(\d+)\s?°F/g, (_, heat: string) => `${Math.round((Number(heat) - 32) / 1.8)}°C`)
    : weighed;
}
