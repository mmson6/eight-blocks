/** Only where the cards are played: whoever takes pictures opens each page by its address in the app (scripts/walk.mjs). null: a real link. */
export const forPictures = (address: string): string | null =>
  process.env.EXPO_PUBLIC_PRETEND === "yes" ? (/^[a-z]+:\/\/go(\/.*)$/.exec(address)?.[1] ?? null) : null;
