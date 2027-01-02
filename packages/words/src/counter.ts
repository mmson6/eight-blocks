import { closeSentence, dayAndTime, dayAt, firstName, longDay, onDay, shortShop, time } from "./base";

// The page that somebody holds up at the counter (App C.3 to C.6, C.12, C.13), on the website, in the app, and for a friend who picks up.
// It never says more than is true: told, seen, or "Say your name".

type Day = string;
/** The answer of the server (`Here` in packages/contracts). */
export interface AtCounter {
  readonly state: "quiet" | "told" | "seen" | "opens_soon" | "say_name" | "not_here" | "closed" | "done";
  readonly opensAt: string | null;
  readonly rings: boolean;
  readonly isOpen: boolean;
  readonly left: number;
}
export interface CounterAbout {
  readonly shop: string;
  /** Where to stand in the shop, in its own words. */
  readonly note: string | null;
  /** As the counter reads it. */
  readonly name: string;
  /** They wrote it in other letters, and the sticker says this one. */
  readonly inOtherLetters?: boolean;
  readonly timeZone: string;
  readonly today: Day;
}
export interface CounterWords {
  readonly title: string;
  readonly line: string;
  /** seen: a tick. door: the shop is closed. */
  readonly sign: "none" | "seen" | "door";
  /** "I am here" rings in the shop. */
  readonly mayRing: boolean;
  /** "They cannot find it" rings once more. */
  readonly mayRingAgain: boolean;
  /** "I have my coffee" */
  readonly mayTake: boolean;
  /** "I am not there yet": nobody has to look for them anymore. */
  readonly mayTakeBack: boolean;
}

/** "today at 9:00 am", "on Friday at 8:00 am", "on Monday, May 3". A screen is read the next morning, too, so it never says "tomorrow". */
export function opensWords(at: Date | string, o: Pick<CounterAbout, "timeZone" | "today">): string {
  const on = dayAt(at, o.timeZone);
  if (on === o.today) return `today at ${time(at, o.timeZone)}`;
  const inDays = (Date.parse(on) - Date.parse(o.today)) / 86_400_000;
  return inDays > 6 ? `on ${longDay(on)}` : `on ${onDay(on, o.today)} at ${time(at, o.timeZone)}`;
}

export function counterWords(here: AtCounter, o: CounterAbout): CounterWords {
  const shop = shortShop(o.shop);
  const note = o.note?.trim() ? closeSentence(o.note) : "";
  const mayRing = here.rings && here.isOpen && here.left > 0;
  const no = {
    sign: "none",
    mayRing: false,
    mayRingAgain: false,
    mayTake: false,
    mayTakeBack: false,
  } as const;
  const say: CounterWords = {
    ...no,
    title: "Say your name.",
    line: [
      note,
      o.inOtherLetters ? "It is on the bag just as you see it here." : "Your coffee is under that name.",
    ]
      .filter(Boolean)
      .join(" "),
    mayTake: true,
  };
  switch (here.state) {
    case "told":
      return {
        ...no,
        title: `We told ${shop}.`,
        line: [note, "No need to stand in line."].filter(Boolean).join(" "),
        mayTake: true,
        mayTakeBack: true,
      };
    case "seen":
      return {
        ...no,
        title: "They saw it.",
        line: "One minute.",
        sign: "seen",
        mayTake: true,
        mayTakeBack: true,
      };
    case "say_name":
      return { ...say, mayRingAgain: mayRing };
    case "not_here":
      return {
        ...no,
        title: "They looked for you.",
        line: mayRing ? "Press it again when you are at the counter." : say.line,
        mayRing,
        mayTake: true,
      };
    case "opens_soon":
      return {
        ...no,
        title: `${shop} opens in a moment.`,
        line: here.opensAt
          ? `At ${time(here.opensAt, o.timeZone)}. Somebody is on the way to the door.`
          : "Somebody is on the way to the door.",
        sign: "door",
      };
    case "done":
      return { ...no, title: `Enjoy it, ${firstName(o.name)}.`, line: "The shop knows that you have it." };
    case "closed":
      return closed(shop, here, o);
    default:
      if (!here.isOpen) return closed(shop, here, o);
      return mayRing
        ? {
            ...no,
            title: "Are you at the counter?",
            line: note || `Press it, and ${shop} brings your coffee.`,
            mayRing,
            mayTake: true,
          }
        : say;
  }
}

const closed = (shop: string, here: AtCounter, o: CounterAbout): CounterWords => ({
  title: `${shop} is closed now.`,
  line: here.opensAt ? `Open again ${opensWords(here.opensAt, o)}. Your coffee waits.` : "Your coffee waits.",
  sign: "door",
  mayRing: false,
  mayRingAgain: false,
  mayTake: false,
  mayTakeBack: false,
});

/** The page of a friend who picks it up (App C.8), as long as there is nothing to pick up. */
export function friendWaits(p: {
  readonly state: "waits" | "stays" | "asks";
  /** Who asked for the favor. */
  readonly from: string;
  readonly shop: string;
  readonly pickupFrom: string | null;
  /** The shop needed longer than it had said. */
  readonly newTime: boolean;
  readonly now: string;
  readonly timeZone: string;
}): { readonly title: string; readonly text: string } {
  const shop = shortShop(p.shop);
  // What was wrong with it is for the friend to tell.
  if (p.state === "stays")
    return {
      title: "Please do not go there today",
      text: `${shop} keeps the coffee that ${p.from} asked you to pick up. ${p.from} knows more.`,
    };
  if (p.state === "asks")
    return {
      title: "Please do not go there yet",
      text: `Something came up at ${shop}. ${p.from} says what happens now, and this page says when you can go.`,
    };
  const today = dayAt(p.now, p.timeZone);
  const since = p.pickupFrom && p.pickupFrom < p.now ? dayAt(p.pickupFrom, p.timeZone) : null;
  const when = !p.pickupFrom
    ? ""
    : since === today
      ? ` We expected it at ${time(p.pickupFrom, p.timeZone)}, and have asked ${shop}.`
      : since
        ? ` We expected it on ${onDay(since, today)}, and have asked ${shop}.`
        : ` We expect it ${dayAndTime(p.pickupFrom, p.timeZone, today)}.`;
  return {
    title: `${p.from} asks you to pick up a coffee`,
    text: `${p.newTime && !since ? `${shop} needs a little longer.` : "It is not ready yet."}${when} This page says when it is there. Please look at it before you go.`,
  };
}
