/** "https://eightblocks.market/tablet/K7M2QX", from the screen of a new tablet. null: that is another code. */
export const tabletCode = (text: string): string | null =>
  /\/tablet\/([A-Za-z0-9]{6})(?:[/?#]|$)/.exec(text)?.[1]?.toUpperCase() ?? null;
