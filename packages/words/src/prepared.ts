import {
  clock,
  firstName,
  list,
  monthDay,
  monthDayYear,
  numberWord,
  type OpenWindow,
  openingHours,
  percent,
  sentence,
  stateName,
  weekdayLong,
} from "./base";
import { PAPER_KINDS } from "./shops";

// A shop that we typed in after a visit, line by line (Web 10.23, 6.20, and the email 5.56).

export interface TypedShopLike {
  readonly address: string | null;
  readonly page: { readonly photos: number; readonly story: boolean; readonly phone: string | null };
  readonly hours: readonly OpenWindow[];
  readonly coffees: { readonly onSale: number; readonly drafts: number };
  readonly roastDays: readonly {
    readonly weekday: number;
    readonly closes: { readonly daysBefore: number; readonly at: number };
  }[];
  readonly ways: { readonly pickup: boolean; readonly ships: boolean; readonly shipsTo: readonly string[] };
  readonly region: string;
  readonly license: { readonly kind: string; readonly number: string; readonly until: string | null } | null;
  readonly taxAccountEnds: string | null;
}

const some = (n: number, one: string): string => `${numberWord(n)} ${n === 1 ? one : `${one}s`}`;

/** "Name, address, phone, your story and five photos". null: there is nothing besides what everybody knows. */
export const typedPage = (t: TypedShopLike, whose: "your" | "their" = "your"): string | null =>
  t.page.photos === 0 && !t.page.story
    ? null
    : sentence(
        list(
          [
            "name",
            t.address && "address",
            t.page.phone && "phone",
            t.page.story && `${whose} story`,
            t.page.photos > 0 && some(t.page.photos, "photo"),
          ].filter((x): x is string => typeof x === "string"),
        ),
      );

export const typedCoffees = (t: Pick<TypedShopLike, "coffees">): string | null => {
  const { onSale, drafts } = t.coffees;
  if (onSale + drafts === 0) return null;
  return onSale === 0
    ? sentence(`${some(drafts, "draft")}, nothing on sale yet`)
    : `With prices, tasting notes and sizes${drafts > 0 ? `. ${sentence(some(drafts, "draft"))} besides` : ""}`;
};

/** "Monday. Orders close Sunday, 6:00 pm" */
export const typedRoastDays = (t: Pick<TypedShopLike, "roastDays">): string | null =>
  t.roastDays.length === 0
    ? null
    : t.roastDays
        .map((d) => {
          const closesOn = weekdayLong((((d.weekday - d.closes.daysBefore) % 7) + 7) % 7);
          return `${weekdayLong(d.weekday)}. Orders close ${closesOn}, ${clock(d.closes.at)}`;
        })
        .join(". ");

/** "At the shop: Mon to Fri 7:00 am to 5:00 pm. USPS within Illinois" */
export const typedWays = (t: Pick<TypedShopLike, "ways" | "hours">): string | null => {
  const { pickup, ships, shipsTo } = t.ways;
  if (!pickup && !ships) return null;
  return [
    pickup ? `At the shop${t.hours.length > 0 ? `: ${openingHours(t.hours).join(", ")}` : ""}` : null,
    ships ? `USPS within ${list(shipsTo.map(stateName))}` : null,
  ]
    .filter(Boolean)
    .join(". ");
};

/** "Retail food license 7731, valid until Dec 31, 2027. Illinois account ending in 1127" */
export const typedLicense = (
  t: Pick<TypedShopLike, "license" | "taxAccountEnds" | "region">,
): string | null => {
  const parts = [
    t.license
      ? `${PAPER_KINDS[t.license.kind] ?? "License"} ${t.license.number}${
          t.license.until ? `, valid until ${monthDayYear(t.license.until)}` : ""
        }`
      : null,
    t.taxAccountEnds ? `${stateName(t.region)} tax account ending in ${t.taxAccountEnds}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(". ") : null;
};

/** What the shop pays, with the last day of a cheaper start. */
export const feesInWords = (
  f: {
    readonly own: number;
    readonly first: number;
    readonly repeat: number;
    readonly laterFirst: number | null;
  },
  cheaperUntil: string | null,
): string => {
  const first =
    f.laterFirst !== null && cheaperUntil
      ? `${percent(f.first)} of a first order until ${monthDay(cheaperUntil)}, then ${percent(f.laterFirst)}`
      : `${percent(f.first)} of a first order`;
  const own = f.own === 0 ? "Nothing on your own customers" : `${percent(f.own)} on your own customers`;
  return `${own}. On people we bring: ${first}, and ${percent(f.repeat)} of every order after the first`;
};

/** "Five coffees, five photos and Monday as your roast day." */
export function typedInShort(t: Pick<TypedShopLike, "coffees" | "page" | "roastDays">): string {
  const coffees = t.coffees.onSale + t.coffees.drafts;
  const days = t.roastDays.map((d) => weekdayLong(d.weekday));
  const parts = [
    coffees > 0 ? some(coffees, "coffee") : null,
    t.page.photos > 0 ? some(t.page.photos, "photo") : null,
    days.length > 0 ? `${list(days)} as your roast ${days.length === 1 ? "day" : "days"}` : null,
  ].filter((x): x is string => x !== null);
  return parts.length > 0 ? `${sentence(list(parts))}.` : "";
}

/** "Prepared by Mike on Apr 14, after the visit" */
export const preparedBy = (by: string, on: string): string =>
  `Prepared by ${firstName(by)} on ${monthDay(on)}`;
export const waitsSince = (on: string, until: string): string =>
  `Sent ${monthDay(on)}. The button works until ${monthDay(until)}`;
export const coffeesTitle = (n: number): string => (n === 0 ? "Coffees" : sentence(some(n, "coffee")));
