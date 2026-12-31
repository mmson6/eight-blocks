// Finding somebody by what is heard at the counter (roasters 3.2, rule 38). Nobody there sees how a name is written: Sean and Shaun sound alike, and
// whoever says "Bob" has ordered as Robert. The same rule searches on a tablet without a signal and on our server.

/** Short names and the ones they stand for. Each line means all of them. */
const SHORT: readonly (readonly string[])[] = [
  ["robert", "bob", "bobby", "rob", "robbie", "bert", "roberto", "beto"],
  ["william", "bill", "billy", "will", "willy", "liam", "guillermo", "memo"],
  ["richard", "rick", "ricky", "dick", "rich", "ricardo"],
  ["james", "jim", "jimmy", "jamie", "jaime"],
  ["john", "jack", "johnny", "jon", "jonathan", "juan"],
  ["michael", "mike", "mikey", "mick", "miguel"],
  ["elizabeth", "liz", "lizzie", "beth", "betty", "eliza", "lisa", "elisabeth", "isabel"],
  ["katherine", "catherine", "kathryn", "kate", "katie", "kathy", "cathy", "kat", "kitty", "katrina"],
  ["margaret", "maggie", "meg", "peggy", "greta", "margarita", "rita"],
  ["daniel", "dan", "danny", "daniela", "danielle", "dani"],
  ["david", "dave", "davey"],
  ["samuel", "sam", "sammy", "samantha"],
  ["alexander", "alex", "alexandra", "alexis", "sasha", "alejandro", "alejandra", "sandy", "sandra", "lex"],
  ["benjamin", "ben", "benny", "benji"],
  ["thomas", "tom", "tommy", "tomas"],
  ["anthony", "tony", "antonio"],
  [
    "christopher",
    "chris",
    "christine",
    "christina",
    "christian",
    "kristin",
    "kristen",
    "tina",
    "topher",
    "kit",
  ],
  ["nicholas", "nick", "nicky", "nicole", "nicola", "nico", "nicolas"],
  ["matthew", "matt", "matty", "mateo"],
  ["joseph", "joe", "joey", "jose", "pepe", "josephine", "jo"],
  ["steven", "stephen", "steve", "stevie", "stephanie", "steph", "esteban"],
  ["susan", "sue", "susie", "suzanne", "susanna", "suzy"],
  ["jennifer", "jen", "jenny", "jenna"],
  ["jessica", "jess", "jessie", "jesse"],
  ["rebecca", "becky", "becca", "beck", "rebekah"],
  ["andrew", "andy", "drew", "andre", "andrea", "andres"],
  ["edward", "ed", "eddie", "ted", "teddy", "ned", "edgar", "edwin", "eduardo"],
  ["theodore", "theo", "ted", "teddy", "theodora"],
  ["henry", "hank", "harry", "harold", "enrique"],
  ["lawrence", "larry", "laurence", "lorenzo"],
  ["charles", "charlie", "chuck", "chaz", "carlos", "charlotte", "charley"],
  ["gregory", "greg", "gregg"],
  ["jeffrey", "jeff", "geoffrey", "geoff"],
  ["joshua", "josh"],
  ["zachary", "zach", "zack", "zac"],
  ["abigail", "abby", "abbie", "gail"],
  ["madeline", "maddie", "madison", "maddy", "madeleine"],
  ["eleanor", "ellie", "nora", "ella", "ellen", "nell", "leonora"],
  ["nathaniel", "nathan", "nate", "nat"],
  ["patrick", "pat", "patricia", "trish", "tricia", "patty", "paddy", "patti"],
  ["victoria", "vicky", "tori", "vicki", "victor", "vic"],
  ["amanda", "mandy"],
  ["barbara", "barb", "barbie", "babs"],
  ["deborah", "deb", "debbie", "debra"],
  ["gabriel", "gabe", "gabriela", "gabby", "gabrielle"],
  ["emmanuel", "manuel", "manny", "manolo", "emanuel"],
  ["francisco", "paco", "pancho", "frank", "francis", "frankie", "franco", "fran", "frances"],
  ["guadalupe", "lupe", "lupita"],
  ["jesus", "chuy"],
  ["ignacio", "nacho"],
  ["timothy", "tim", "timmy"],
  ["kenneth", "ken", "kenny"],
  ["ronald", "ron", "ronnie"],
  ["donald", "don", "donnie"],
  ["gerald", "gerry", "jerry", "gerard", "jerome", "geraldine"],
  ["raymond", "ray"],
  ["leonard", "leo", "len", "lenny", "leon", "leonardo"],
  ["philip", "phil", "phillip", "felipe"],
  ["peter", "pete", "pedro"],
  ["vincent", "vince", "vinny", "vinnie"],
  ["walter", "walt"],
  ["frederick", "fred", "freddy", "freddie", "federico"],
  ["albert", "al", "bert", "alberto", "alfred", "allan", "alan"],
  ["eugene", "gene"],
  ["dorothy", "dot", "dottie", "dolly"],
  ["virginia", "ginny", "ginger"],
  ["jacqueline", "jackie", "jacky"],
  ["pamela", "pam"],
  ["cynthia", "cindy"],
  ["valerie", "val"],
  ["natalie", "nat", "natalia", "natasha", "tasha"],
  ["olivia", "liv", "ollie", "oliver"],
  ["allison", "ali", "allie", "alison", "alice", "alicia"],
  ["melissa", "mel", "missy", "melanie", "lissa"],
  ["maximilian", "max", "maxwell", "maxine"],
  ["dominic", "dom", "nick", "dominique"],
  ["arthur", "art", "artie", "arturo"],
  ["bradley", "brad"],
  ["douglas", "doug"],
  ["russell", "russ", "rusty"],
  ["sebastian", "seb", "bastian"],
  ["isabella", "bella", "izzy", "isabel", "isabelle", "isobel"],
];
const MEANS = new Map<string, Set<string>>();
for (const line of SHORT)
  for (const one of line) {
    const all = MEANS.get(one) ?? new Set<string>();
    for (const other of line) all.add(other);
    MEANS.set(one, all);
  }

/** "José" and "jose" are one word. */
export const plainName = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’'`.-]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * How a name sounds, roughly, as consonants. Not a dictionary: two names that somebody at a counter could mix up have to come out the same, and a
 * few more that do is no harm, because a person looks at the list.
 */
export function soundOf(name: string): string {
  let t = plainName(name).replace(/[^a-z]/g, "");
  if (t === "") return "";
  const rules: readonly (readonly [RegExp, string])[] = [
    [/^kn|^gn|^pn/, "n"],
    [/^wr/, "r"],
    [/^ps/, "s"],
    [/^x/, "s"],
    [/^wh/, "w"],
    [/^geo/, "jo"],
    [/^gi|^ge/, "ji"],
    [/mc|mac/g, "mk"],
    // Irish and Spanish ways to write what sounds like something else
    [/^sean|^shaun|^shawn|^shon/, "xn"],
    [/^sio|^shiv/, "x"],
    [/^jo(?=se|rg|aq)/, "ho"],
    [/sch|sh|sci(?=[ao])|ch(?=ev|ar[lm])/g, "x"],
    [/tch|ch(?=[aeiouy]|$)/g, "c"],
    [/ch/g, "k"],
    [/ph|v/g, "f"],
    [/ght/g, "t"],
    // Meghan, but not Leigh or Hugh
    [/gh(?=[aeiou])/g, "g"],
    [/gh/g, ""],
    [/th/g, "0"],
    [/dge|dg/g, "j"],
    [/ck|q|c(?![eiy])/g, "k"],
    [/c(?=[eiy])|z/g, "s"],
    [/x(?=[aeiou])|x$/g, "x"],
    [/ll|ł/g, "l"],
    [/[aeiou]r(?=[aeiou])/g, "r"],
  ];
  for (const [from, to] of rules) t = t.replace(from, to);
  const first = /^[aeiouy]/.test(t) ? "a" : (t[0] ?? "");
  const rest = t.slice(1).replace(/[aeiouyhw]/g, "");
  return (first + rest).replace(/(.)\1+/g, "$1");
}

export type NameHit = "exact" | "begins" | "short" | "sounds";
const ORDER: readonly NameHit[] = ["exact", "begins", "short", "sounds"];

/** How well a name fits what was typed. null: not at all. Every word that was typed has to fit one word of the name. */
export function nameFits(typed: string, name: string): NameHit | null {
  const wanted = plainName(typed).split(" ").filter(Boolean);
  const words = plainName(name).split(" ").filter(Boolean);
  if (wanted.length === 0 || words.length === 0) return null;
  let worst = 0;
  for (const w of wanted) {
    const hits = words.flatMap((n) => {
      if (n === w) return [0];
      if (n.startsWith(w)) return [1];
      // One letter says nothing about a sound, and neither do two.
      if (w.length < 2) return [];
      if (MEANS.get(w)?.has(n)) return [2];
      if (w.length < 3) return [];
      // We know the sound of our letters only. Without this every name in Korean would be like every other one.
      const sound = soundOf(w);
      return sound !== "" && soundOf(n) === sound ? [3] : [];
    });
    if (hits.length === 0) return null;
    worst = Math.max(worst, Math.min(...hits));
  }
  return ORDER[worst] ?? null;
}

/** Whoever fits, the best first. Inside of that the order stays as it was. */
export function findByName<T>(typed: string, list: readonly T[], nameOf: (one: T) => string): readonly T[] {
  return list
    .flatMap((one, i) => {
      const hit = nameFits(typed, nameOf(one));
      return hit ? [{ one, i, rank: ORDER.indexOf(hit) }] : [];
    })
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.one);
}
