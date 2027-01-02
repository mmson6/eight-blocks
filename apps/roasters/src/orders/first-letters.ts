/** So many people have to stand on the shelf before letters help more than they cover. */
export const MANY = 30;

/** The first letter of a name, as the shelf is sorted by it. Whoever begins with a number, or with a letter of another script, stands under "#". */
export const letterFor = (name: string): string => {
  const [first = ""] = name.trim().normalize("NFD").toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
};
/** Every letter that somebody on the shelf has, in the order of the shelf. */
export const lettersOf = (names: readonly string[]): readonly string[] => [...new Set(names.map(letterFor))];

/** The letter below a finger that moves along the edge. */
export const letterAt = (all: readonly string[], y: number, height: number): string | null =>
  height > 0
    ? (all[Math.min(all.length - 1, Math.max(0, Math.floor((y / height) * all.length)))] ?? null)
    : null;
