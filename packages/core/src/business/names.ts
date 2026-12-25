// "Order Guji by Monday". A title has no room for "Ethiopia Guji Hambela".

const COUNTRIES = new Set(
  "Bolivia Brazil Burundi Cameroon China Colombia Congo Cuba Ecuador Ethiopia Guatemala Haiti Hawaii Honduras India Indonesia Jamaica Java Kenya Laos Malawi Mexico Myanmar Nepal Nicaragua Panama Peru Philippines Rwanda Tanzania Thailand Togo Uganda Vietnam Yemen Zambia Zimbabwe".split(
    " ",
  ),
);
const TWO_WORDS = /^(Costa Rica|El Salvador|Papua New Guinea|Dominican Republic|Timor[- ]Leste|East Timor) /i;

/** The word that people in the shop say. */
export function coffeeWord(name: string): string {
  if (/\bdecaf/i.test(name)) return "Decaf";
  const rest = name
    .replace(TWO_WORDS, "")
    .replace(/[,(].*$/, "")
    .trim();
  const words = rest.split(/\s+/).filter(Boolean);
  const [first = name, second] = words;
  // "Ethiopia Guji Hambela" is Guji. "Brazil Cerrado" stays Brazil: with one word more, people say the country.
  return COUNTRIES.has(first) && second && words.length > 2 ? second : first;
}

/** Short names for a list. Where two would be the same, both keep their whole name. */
export function coffeeWords<T extends { readonly id: string; readonly name: string }>(
  coffees: readonly T[],
): (id: string) => string {
  const words = new Map(coffees.map((c) => [c.id, coffeeWord(c.name)]));
  const twice = new Set([...words.values()].filter((w, i, all) => all.indexOf(w) !== i));
  return (id) => {
    const word = words.get(id);
    return word !== undefined && !twice.has(word) ? word : (coffees.find((c) => c.id === id)?.name ?? "");
  };
}
