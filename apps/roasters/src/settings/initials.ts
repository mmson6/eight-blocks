/** "Blue Door": BD */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter((x) => /^\p{L}/u.test(x))
    .slice(0, 2)
    .map((x) => x[0]?.toUpperCase())
    .join("");
