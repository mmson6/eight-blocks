/** Who said something about the clock and the battery, and whether they have to be white. */
export interface Word {
  readonly who: object;
  readonly white: boolean;
}

/** Whoever spoke already keeps their place, or a page that gets another color would be heard over the one above it. */
export const withWord = (all: readonly Word[], who: object, white: boolean): readonly Word[] => {
  const mine = all.find((x) => x.who === who);
  if (mine?.white === white) return all;
  return mine ? all.map((x) => (x === mine ? { who, white } : x)) : [...all, { who, white }];
};

export const withoutWord = (all: readonly Word[], who: object): readonly Word[] =>
  all.some((x) => x.who === who) ? all.filter((x) => x.who !== who) : all;

/** The newest one is heard, and first of all what lies above every page. Null: nobody said anything. */
export const heard = ({
  pages,
  above,
}: {
  readonly pages: readonly Word[];
  readonly above: readonly Word[];
}): boolean | null => (above.at(-1) ?? pages.at(-1))?.white ?? null;
