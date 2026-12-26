import { day, dayAt, list, time } from "./base";

// The shop systems, registers and banks that hand in the numbers of a roaster by themselves (Web 18.6, 17.9, 5.83).

export type SourceKind = "shopify" | "square" | "bank";
export type SourceTrouble = "silent" | "signed_out" | "left";
export type SourcePlace = "counter" | "website";

export const SOURCE_NAMES: Readonly<Record<SourceKind, string>> = {
  shopify: "Shopify",
  square: "Square",
  bank: "Your bank",
};
/** What it is good for, before somebody connects it. */
export const SOURCE_BRINGS: Readonly<Record<SourceKind, string>> = {
  shopify: "Orders come in by themselves, every hour",
  square: "Counter sales, hour by hour",
  bank: "Costs find themselves, and you only say what they were for. We can look, never move money.",
};

/** "your website and your counter" */
export const sourcePlaces = (places: readonly SourcePlace[]): string =>
  list(places.map((p) => (p === "website" ? "your website" : "your counter")));

/** What is wrong, and what to do about it. */
export function sourceTrouble(
  source: SourceKind,
  why: SourceTrouble,
  since: { readonly at: Date | string; readonly timeZone: string; readonly today: string },
): { readonly title: string; readonly text: string } {
  const name = SOURCE_NAMES[source];
  if (why === "silent")
    return {
      title: `${name} does not answer`,
      text: `Since ${day(dayAt(since.at, since.timeZone), since.today)}, ${time(since.at, since.timeZone)}. We ask again every hour, and nothing is lost.`,
    };
  if (why === "left")
    return {
      title: `Whoever connected ${source === "bank" ? "your bank" : name} is not on the team any more`,
      text: "So we do not read there now. Connect it with your own sign-in, and what is missing comes in.",
    };
  return source === "bank"
    ? {
        title: "Your bank wants you to sign in again",
        text: "Banks ask for this from time to time. Then what is missing comes in.",
      }
    : {
        title: `${name} does not let us in any more`,
        text: "Somebody took us out there, or the sign-in has run out. Connect it again, and what is missing comes in.",
      };
}
