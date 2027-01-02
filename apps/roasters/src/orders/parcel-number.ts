/** Behind the bars of a label of USPS stands "420" and the ZIP code of the receiver, and then its number. null: that is another code. */
export function parcelNumber(text: string): string | null {
  const plain = text.replace(/[^\dA-Z]/gi, "").toUpperCase();
  const [, abroad] = /^([A-Z]{2}\d{9}US)$/.exec(plain) ?? [];
  if (abroad) return abroad;
  // The short ZIP code first: with the long one a part of the number could look like it.
  for (const like of [/^420\d{5}(9[1-5]\d{18,20})$/, /^420\d{9}(9[1-5]\d{18,20})$/, /^(9[1-5]\d{18,20})$/]) {
    const found = like.exec(plain)?.[1];
    if (found) return found;
  }
  return null;
}
/** "9400 1000 0000 0000 0000 00", as it stands on the label. */
export const inFours = (number: string): string => number.replace(/(.{4})(?=.)/g, "$1 ");
