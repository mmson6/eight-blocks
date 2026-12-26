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
      text: "So we do not read there now. Connect it yourself, and what is missing comes in.",
    };
  if (source === "bank")
    return {
      title: "Your bank wants you to sign in again",
      text: "Banks ask for this from time to time. Then what is missing comes in.",
    };
  return {
    title: `${name} does not let us in any more`,
    text: `${
      source === "shopify"
        ? "Somebody took the app out of your store, or it has a new secret."
        : "Somebody took us out there, or the sign-in has run out."
    } Connect it again, and what is missing comes in.`,
  };
}

/** Why the key of a shop's own app at Shopify does not open its store, and what to do there (Web 18.13). */
export const KEY_PROBLEMS = {
  no_store: "We find no store at this address. It ends in myshopify.com.",
  other_account:
    "The app and the store are in two different accounts at Shopify. Make the app in the one with which you open your store.",
  not_installed:
    "The app is not in your store yet. Open it in the Dev Dashboard, press “Install app”, and choose your store.",
  wrong_key:
    "Shopify does not know this key. Copy both once more: the Client ID and the Client secret of the app.",
  may_not_read:
    "The app may not read your orders. Type read_orders under “Scopes”, press “Release”, and install it once more.",
  not_allowed:
    "Orders belong to people, so Shopify wants one more yes. In the app: Settings, “Access requests”, “Protected customer data access”, “Manage”. Choose “Customer data”, say that you want to see what your shop sells, and press “Request access”. Nobody has to look at it. Then press the button here again.",
  no_names:
    "The app may read your orders, but no names. In the app: Settings, “Access requests”, “Protected customer data access”, “Manage”. Choose “Name” and “Email”, too. Or leave out who comes back.",
} as const;
export type KeyProblem = keyof typeof KEY_PROBLEMS;
export const keyProblem = (why: unknown): KeyProblem | null =>
  typeof why === "string" && why in KEY_PROBLEMS ? (why as KeyProblem) : null;
