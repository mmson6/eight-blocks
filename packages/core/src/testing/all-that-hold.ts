/** The names of everything in it that is true: "to go, roasted". For the table of a situation, with every question that somebody asks about it. */
export const allThatHold = (all: Readonly<Record<string, boolean>>): string =>
  Object.keys(all)
    .filter((what) => all[what])
    .join(", ");
