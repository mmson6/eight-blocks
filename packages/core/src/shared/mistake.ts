// A mistake of ours: a program stopped where it should not. We keep where that was and what the program said, and nothing about whom
// it hit (docs/JOBS_AND_MESSAGES.md, parts 4 and 5).

/** `browser`: a script on the visitor's own device. `website`: the server that makes the pages. `app`: our app on a phone. */
export type MistakeSide = "api" | "worker" | "website" | "browser" | "app";

const LONGEST_SAID = 240;
const LONGEST_WORD = 40;
const MOST_WORDS = 12;

/**
 * The words of a program without anything that could belong to a person: an address, an email, a key, a long number, what somebody typed.
 * So the same fault also reads the same each time, and is one line and not a hundred.
 */
export function withoutValues(text: string): string {
  const said = text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z][a-z+.-]*:\/\/\S+/gi, "(address)")
    .replace(/[^\s"'<>(),;:]+@[^\s"'<>(),;:]+/g, "(email)")
    // A database and a parser repeat what somebody typed in double quotes. Names of our own there are one word in small letters.
    .replace(/"([^"]*)"/g, (all, inside: string) => (/^[a-z][a-z0-9_]{0,62}$/.test(inside) ? all : "(text)"))
    .replace(/[\w-]{20,}/g, (word) => (/\d/.test(word) ? "(key)" : word))
    .replace(/\d{5,}/g, "(number)");
  return said.length > LONGEST_SAID ? `${said.slice(0, LONGEST_SAID - 1)}…` : said;
}

/** What was thrown, in one line. */
export function saidBy(error: unknown): string {
  if (!(error instanceof Error)) return `Something was thrown that is no error: ${typeof error}`;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  const said = withoutValues(`${error.name}: ${error.message}`);
  return /^\w{2,40}$/.test(code) && !said.includes(code) ? `${said} (${code})` : said;
}

/**
 * The pattern of a page: `/orders/3fk…` is `/orders/[number]`. The browser knows which part of an address has which name. What is not a
 * plain word after that is left out, because a link in our emails ends in a key.
 */
export function patternOf(
  path: string,
  names: Readonly<Record<string, string | readonly string[] | undefined>> = {},
): string {
  const nameOf = new Map(
    Object.entries(names).flatMap(([name, value]) =>
      (typeof value === "string" ? [value] : (value ?? [])).map((v) => [v, `[${name}]`] as const),
    ),
  );
  const parts = (path.split(/[?#]/)[0] ?? "")
    .split("/")
    .filter(Boolean)
    .slice(0, MOST_WORDS)
    .map((part) => nameOf.get(part) ?? (isPlainWord(part) ? part : "…"));
  return `/${parts.join("/")}`;
}
const isPlainWord = (part: string): boolean =>
  part.length <= LONGEST_WORD && /^(\[{0,2}(\.{3})?[a-z][a-zA-Z-]*\]{0,2}|v1)$/.test(part);
