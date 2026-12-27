import type { CoffeePage, RoasterPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// What a search result and a shared link say (ARCHITECTURE.md, "Being found"): the name first, about 60 letters, and never a
// date, because results stay old for weeks.

/** "Ethiopia Guji Hambela by Blue Door Roasters, $22" */
export function coffeeTitle(c: Pick<CoffeePage, "name" | "shop" | "sizes">): string {
  const cheapest = c.sizes.map((s) => s.priceCents).sort((a, b) => a - b)[0];
  return `${c.name} by ${c.shop.name}${cheapest === undefined ? "" : `, ${w.price(cheapest)}`}`;
}
export const coffeeSays = (c: Pick<CoffeePage, "notes" | "set" | "shop" | "shippingCents">): string =>
  [
    c.set.length > 0
      ? `${w.list(c.set.map((s) => s.name))} in one box.`
      : c.notes.length > 0
        ? `${w.sentence(c.notes.join(", "))}.`
        : "",
    `Roasted fresh by ${c.shop.name}${c.shop.neighborhood ? ` in ${c.shop.neighborhood}` : ""}, with the date on every bag.`,
    c.shippingCents === null ? "Pick it up there." : "Pick it up there, or have it shipped.",
  ]
    .filter(Boolean)
    .join(" ");

type Roaster = Pick<
  RoasterPage,
  "kind" | "name" | "area" | "town" | "roastDays" | "story" | "pickup" | "ships"
>;
/** "Roasts every Tuesday". null: nobody has told us, or there is no usual day. */
export function roastDays(r: Pick<RoasterPage, "roastDays">): string | null {
  const days = [...new Set(r.roastDays)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (days.length === 0) return null;
  if (days.length >= 5) return "Roasts almost every day";
  return `Roasts every ${w.list(days.map(w.weekdayLong))}`;
}
const placeOf = (r: Pick<RoasterPage, "area" | "town">): string | null => r.area?.name ?? r.town;
/** "Blue Door Roasters, Logan Square: coffees and roast days" */
export const roasterTitle = (r: Pick<Roaster, "kind" | "name" | "area" | "town">): string =>
  `${r.name}${placeOf(r) ? `, ${placeOf(r)}` : ""}: ${
    r.kind === "shop" ? "coffees and roast days" : "hours, prices, website"
  }`;
export function roasterSays(r: Roaster): string {
  const where = placeOf(r) ? ` in ${placeOf(r)}` : "";
  if (r.kind === "listing") {
    return `${r.name}${where}: address, hours, prices, and what else is publicly known. Ask to hear when you can order here.`;
  }
  const how = [r.pickup && "Pick up at the shop", r.ships && "have it shipped"].filter(Boolean).join(", or ");
  return [
    roastDays(r) ? `${roastDays(r)}${where}.` : `Coffee roasted${where}.`,
    how && `${w.sentence(how)}.`,
    short(r.story),
  ]
    .filter(Boolean)
    .join(" ");
}
/** The first sentence of what they say about themselves, if it fits. */
function short(story: string | null): string {
  const first = story?.match(/^[^.!?]+[.!?]/)?.[0]?.trim() ?? "";
  return first.length <= 90 ? first : "";
}

/** "Coffee roasters in Logan Square, Chicago". A suburb stands by itself. */
export const areaTitle = (
  area: { readonly name: string; readonly kind: "city_area" | "suburb" },
  city: string,
): string => `Coffee roasters in ${area.name}${area.kind === "city_area" ? `, ${city}` : ""}`;

/** "Fruity and bright coffee from Chicago roasters" */
export const tasteTitle = (taste: string, city: string): string =>
  `${w.taste(taste)} coffee from ${city} roasters`;
