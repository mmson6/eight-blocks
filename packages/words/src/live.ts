import { dayAt, firstName, longDay, onDay, shortShop, time } from "./base";

// The order on the lock screen (App C.1). Three lines at most, so it can be read while walking.

/** What stands there (`packages/core/src/orders/live.ts`). Moments as text, because they come out of an answer, too. */
export type LiveFaceWords =
  | { readonly says: "ready" | "not_here"; readonly until: Date | string }
  | { readonly says: "told" | "seen" | "say_name" }
  | { readonly says: "opens_soon" | "later"; readonly at: Date | string }
  | { readonly says: "opens"; readonly at: Date | string; readonly again: boolean }
  | { readonly says: "closed"; readonly opens: Date | string | null };

export interface LiveWords {
  readonly title: string;
  readonly line: string | null;
  /** The one thing in large letters: "Open until 3:00 pm". */
  readonly time: { readonly label: string; readonly hour: string; readonly half: string } | null;
  /** The name for whoever stands behind the counter. */
  readonly name: string | null;
  /** The two buttons. null: that one is not there now. */
  readonly here: string | null;
  readonly no: string | null;
  /** go: come by. wait: something is on its way. closed: nobody has to go there now. */
  readonly tone: "go" | "wait" | "closed";
}

type Day = string;
export interface LiveAbout {
  readonly shop: string;
  /** Where to stand in the shop, in its own words. */
  readonly note: string | null;
  /** As the counter reads it. */
  readonly name: string;
  readonly bags: number;
  readonly timeZone: string;
  readonly today: Day;
}

/** The shop writes "At the end of the bar" or "At the end of the bar." */
const place = (note: string | null): string | null => note?.trim().replace(/\.+$/, "") || null;
const HERE = "I am here";
const NOT_TODAY = "Not today";

export function liveWords(face: LiveFaceWords, o: LiveAbout): LiveWords {
  const shop = shortShop(o.shop);
  const note = place(o.note);
  const bags = o.bags > 1 ? `${o.bags} bags` : null;
  const plain = { time: null, name: null, here: null, no: null } as const;
  const clock = (label: string, at: Date | string) => {
    const [hour = "", half = ""] = time(at, o.timeZone).split(" ");
    return { label, hour, half };
  };
  switch (face.says) {
    case "ready":
      return {
        title: `Ready at ${shop}`,
        line: [bags, note].filter(Boolean).join(". ") || null,
        time: clock("Open until", face.until),
        name: null,
        here: HERE,
        no: NOT_TODAY,
        tone: "go",
      };
    case "not_here":
      return {
        title: "They looked for you",
        line: "Press it again when you are at the counter",
        time: clock("Open until", face.until),
        name: null,
        here: HERE,
        no: NOT_TODAY,
        tone: "go",
      };
    case "told":
      return { ...plain, title: `We told ${shop}`, line: note ?? "It is paid", name: o.name, tone: "go" };
    case "seen":
      return { ...plain, title: "They saw it. One minute", line: note, name: o.name, tone: "go" };
    case "say_name":
      return { ...plain, title: "Say your name", line: note, name: o.name, tone: "go" };
    case "opens_soon":
      return {
        ...plain,
        title: `${shop} opens in a moment`,
        line: "Somebody is on the way to the door",
        time: clock("Opens at", face.at),
        tone: "wait",
      };
    case "opens":
      return {
        ...plain,
        title: face.again ? `${shop} takes a break` : `Ready at ${shop}`,
        line: bags ? `Your ${bags} are there` : "Your bag is there",
        time: clock(face.again ? "Open again at" : "Opens at", face.at),
        no: NOT_TODAY,
        tone: "wait",
      };
    case "later":
      return {
        ...plain,
        title: `${shop} needs a little longer`,
        line: "Please wait for our notice before you go",
        time: clock("Ready at", face.at),
        no: NOT_TODAY,
        tone: "wait",
      };
    case "closed":
      return {
        ...plain,
        title: `${shop} is closed now`,
        line: face.opens
          ? `Open again ${opensOn(face.opens, o)}`
          : bags
            ? `Your ${bags} wait there`
            : "Your bag waits there",
        tone: "closed",
      };
  }
}

/** "on Friday at 8:00 am", "on Monday, May 3". A lock screen is read the next morning, too, so it never says "tomorrow". */
function opensOn(at: Date | string, o: Pick<LiveAbout, "timeZone" | "today">): string {
  const on = dayAt(at, o.timeZone);
  if (on === o.today) return `today at ${time(at, o.timeZone)}`;
  const inDays = (Date.parse(on) - Date.parse(o.today)) / 86_400_000;
  return inDays > 6 ? `on ${longDay(on)}` : `on ${onDay(on, o.today)} at ${time(at, o.timeZone)}`;
}

/** What a phone reads out, and what stands there where no card can. */
export const liveSentence = (w: LiveWords): string =>
  [w.line, w.time && `${w.time.label} ${w.time.hour} ${w.time.half}`, w.name && `Name: ${firstName(w.name)}`]
    .filter(Boolean)
    .join(". ");
