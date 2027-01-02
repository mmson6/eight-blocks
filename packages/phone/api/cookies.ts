import { secret } from "../platform/secret";

/**
 * The API knows people by its cookies, as in a browser: one says who is signed in, one which payments this phone made without an account.
 * A phone would keep them, too, but in a plain file and in its own way on each system. So the app does it, in the keychain.
 */
export interface Cookie {
  readonly value: string;
  /** Until then, in milliseconds. null: as long as the app is there. */
  readonly until: number | null;
}
export type Jar = Readonly<Record<string, Cookie>>;

/** Several come as one line, and there is a comma in each date. A new one begins with its name and "=". */
const EACH = /,(?=\s*[^;,=\s]+=)/;

/** What the jar holds after an answer. */
export function jarAfter(jar: Jar, header: string, now: number): Jar {
  const next: Record<string, Cookie> = { ...jar };
  for (const one of header.split(EACH)) {
    const [pair = "", ...rest] = one.split(";").map((part) => part.trim());
    const at = pair.indexOf("=");
    if (at < 1) continue;
    const [name, value] = [pair.slice(0, at), pair.slice(at + 1)];
    const says = new Map(
      rest.map((part) => {
        const [key = "", ...said] = part.split("=");
        return [key.toLowerCase(), said.join("=")] as const;
      }),
    );
    const seconds = says.has("max-age") ? Number(says.get("max-age")) : null;
    const date = says.has("expires") ? Date.parse(says.get("expires") ?? "") : Number.NaN;
    const until = seconds !== null ? now + seconds * 1000 : Number.isNaN(date) ? null : date;
    if (value === "" || (until !== null && until <= now)) delete next[name];
    else next[name] = { value, until };
  }
  return next;
}

/** The line that goes along with a call. */
export const lineOf = (jar: Jar, now: number): string =>
  Object.entries(jar)
    .filter(([, c]) => c.until === null || c.until > now)
    .map(([name, c]) => `${name}=${c.value}`)
    .join("; ");

let jar: Jar | null = null;
/** null: the phone does not let us read it yet. */
const current = (): Jar | null => {
  if (!jar) {
    if (secret.isShut()) return null;
    try {
      jar = JSON.parse(secret.get("cookies") ?? "{}") as Jar;
    } catch {
      jar = {};
    }
  }
  return jar;
};

export const cookies = {
  /** null: then nobody asks anything. Our server would answer as if they had signed out. */
  line(): string | null {
    const all = current();
    return all && lineOf(all, Date.now());
  },
  take(header: string | null): void {
    const all = current();
    if (!header || !all) return;
    const next = jarAfter(all, header, Date.now());
    if (JSON.stringify(next) === JSON.stringify(all)) return;
    jar = next;
    secret.set("cookies", JSON.stringify(next));
  },
};
