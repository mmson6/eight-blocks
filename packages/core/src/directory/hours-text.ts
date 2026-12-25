// Opening hours as people write them: "Mon-Fri 7am-4pm; Sat 8AM-2PM", "Wed to Fri, 7:00 am to 4:00 pm", "Daily 7:00-20:30".
// One of us types them on 10.10, and the list we collected holds them (data/README.md).

export interface Hours {
  readonly weekday: number;
  /** Minutes after midnight. */
  readonly opens: number;
  readonly closes: number;
}
export interface HoursRead {
  /** Monday first. */
  readonly hours: readonly Hours[];
  /** What we could not read, or what the text itself says is missing. null: everything is understood. */
  readonly unclear: string | null;
}

type Token =
  | { readonly kind: "day"; readonly day: number }
  | { readonly kind: "daily" }
  | { readonly kind: "closed" }
  | { readonly kind: "time"; readonly minutes: number; readonly half: "am" | "pm" | null }
  | { readonly kind: "to" }
  | { readonly kind: "and" }
  | { readonly kind: "end" }
  | { readonly kind: "word"; readonly text: string };

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LONG = /^(sun|mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur)(day)?s?$/;
const TOKENS =
  /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![a-z\d])|noon|midnight|every day|[a-z]+\.?|[-–—]|[,&;\n]/gi;

function tokensOf(text: string): Token[] {
  const tokens: Token[] = [];
  for (const m of text.toLowerCase().matchAll(TOKENS)) {
    const word = m[0].trim().replace(/\.$/, "");
    if (m[1]) {
      const half = m[3] ? (m[3].startsWith("a") ? "am" : "pm") : null;
      tokens.push({ kind: "time", minutes: Number(m[1]) * 60 + Number(m[2] ?? 0), half });
    } else if (word === "noon") tokens.push({ kind: "time", minutes: 720, half: null });
    else if (word === "midnight") tokens.push({ kind: "time", minutes: 1440, half: null });
    else if (word === "daily" || word === "every day") tokens.push({ kind: "daily" });
    else if (word === "closed") tokens.push({ kind: "closed" });
    else if (LONG.test(word)) tokens.push({ kind: "day", day: DAYS.indexOf(word.slice(0, 3)) });
    else if (["-", "–", "—", "to", "through", "thru", "until"].includes(word)) tokens.push({ kind: "to" });
    else if ([",", "&", "and"].includes(word)) tokens.push({ kind: "and" });
    else if (word === ";" || m[0] === "\n") tokens.push({ kind: "end" });
    else if (!["open", "from", "hours"].includes(word)) tokens.push({ kind: "word", text: word });
  }
  return tokens;
}

type Time = Extract<Token, { kind: "time" }>;
const minutesOf = (t: Time, half: "am" | "pm" | null): number => {
  if (half === null) return t.minutes;
  const hour = Math.floor(t.minutes / 60) % 12;
  return (hour + (half === "pm" ? 12 : 0)) * 60 + (t.minutes % 60);
};
/** "7-3pm" starts in the morning, "1-5pm" does not. Without any am or pm it is a clock with 24 hours. */
function span(from: Time, until: Time): { readonly opens: number; readonly closes: number } | null {
  const tries: readonly (readonly [number, number])[] =
    from.half && until.half
      ? [[minutesOf(from, from.half), minutesOf(until, until.half)]]
      : until.half
        ? (["pm", "am"] as const).map((h) => [
            from.minutes >= 720 ? from.minutes : minutesOf(from, until.half === "am" ? "am" : h),
            minutesOf(until, until.half),
          ])
        : from.half
          ? [
              [minutesOf(from, from.half), until.minutes],
              [minutesOf(from, from.half), minutesOf(until, "pm")],
            ]
          : [
              [from.minutes, until.minutes],
              [from.minutes, minutesOf(until, "pm")],
            ];
  // "until 12:00 am" is the end of the day, not its beginning.
  const [opens, closes] = tries
    .map(([a, b]) => [a, b === 0 ? 1440 : b] as const)
    .find(([a, b]) => a < b && b <= 1440) ?? [0, 0];
  return closes > 0 ? { opens, closes } : null;
}

const between = (from: number, until: number): number[] => {
  const days = [from];
  while (days.at(-1) !== until) days.push(((days.at(-1) ?? 0) + 1) % 7);
  return days;
};

export function readHours(text: string): HoursRead {
  const notes: string[] = [];
  // What stands in brackets is a remark: "(Sunday not captured)".
  const plain = text.replace(/\(([^)]*)\)/g, (_, note: string) => {
    notes.push(note.trim());
    return " ";
  });
  const tokens = tokensOf(plain);
  const open = new Map<number, Hours[]>();
  const words: string[] = [];
  let days: number[] = [];
  let hasTimes = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i] as Token;
    const [next, after] = [tokens[i + 1], tokens[i + 2]];
    if (t.kind === "word") words.push(t.text);
    else if (t.kind === "daily") {
      days = [0, 1, 2, 3, 4, 5, 6];
      hasTimes = false;
    } else if (t.kind === "day") {
      // After its hours a new day starts a new line, with or without a comma.
      if (hasTimes) days = [];
      hasTimes = false;
      if (next?.kind === "to" && after?.kind === "day") {
        days.push(...between(t.day, after.day));
        i += 2;
      } else days.push(t.day);
    } else if (t.kind === "closed") {
      // "Mon closed" is about the days before it. "Closed Mon, Tue" is about the ones behind it, up to days that have hours.
      const isBehind = days.length === 0 || hasTimes;
      days = [];
      hasTimes = false;
      if (!isBehind) continue;
      let end = i + 1;
      while (["day", "to", "and"].includes(tokens[end]?.kind ?? "")) end++;
      if (tokens[end]?.kind === "time") while (end > i + 1 && tokens[end - 1]?.kind !== "and") end--;
      i = end - 1;
    } else if (t.kind === "time" && next?.kind === "to" && after?.kind === "time") {
      const range = span(t, after);
      if (!range || days.length === 0) words.push(plain.trim());
      else for (const day of days) open.set(day, [...(open.get(day) ?? []), { weekday: day, ...range }]);
      hasTimes = true;
      i += 2;
    } else if (t.kind === "time") words.push("a time without its end");
  }
  const hours = [1, 2, 3, 4, 5, 6, 0].flatMap((d) => open.get(d) ?? []);
  const unread =
    hours.length === 0 && text.trim() !== "" ? [plain.trim()] : words.length > 0 ? [words.join(" ")] : [];
  const unclear = [...new Set([...unread, ...notes])].filter(Boolean).join("; ");
  return { hours, unclear: unclear || null };
}
