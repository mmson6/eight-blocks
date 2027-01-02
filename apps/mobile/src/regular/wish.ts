import type { RegularChoices, RegularOrderPage, RegularWish } from "@eightblocks/contracts";
import type { ApiError } from "@eightblocks/phone/api/ask";

type Coffee = RegularChoices["coffees"][number];

/** What stays the same when somebody picks another coffee: the size and the grind, as far as it has them. */
export function fitting(coffee: Coffee, was: RegularWish, sizeLabel: string): RegularWish {
  const size =
    coffee.sizes.find((s) => s.variantId === was.variantId) ??
    coffee.sizes.find((s) => s.label === sizeLabel) ??
    coffee.sizes[0];
  return {
    ...was,
    variantId: size?.variantId ?? was.variantId,
    grind: size?.grinds.includes(was.grind) ? was.grind : (size?.grinds[0] ?? was.grind),
    everyWeeks: coffee.rhythms.includes(was.everyWeeks)
      ? was.everyWeeks
      : (coffee.rhythms.at(-1) ?? was.everyWeeks),
  };
}

/** What the sheet begins with: how it is now, or with the coffee that they have picked before. If theirs is over, with the closest one. */
export function firstWish(
  o: RegularOrderPage,
  choices: RegularChoices,
  addressId: string | null,
  coffee?: string,
): RegularWish {
  const now: RegularWish = {
    variantId: o.variantId,
    grind: o.grind,
    quantity: o.quantity,
    everyWeeks: o.everyWeeks,
    get: choices.ways.includes(o.get) ? o.get : (choices.ways[0] ?? o.get),
    addressId: o.address?.id ?? addressId,
  };
  const { coffees } = choices;
  const start =
    coffees.find((c) => c.id === coffee) ?? coffees.find((c) => c.id === o.coffee.id) ?? coffees[0];
  return start ? fitting(start, now, o.size) : now;
}

export const isSame = (a: RegularWish, b: RegularWish): boolean =>
  (["variantId", "grind", "quantity", "everyWeeks", "get"] as const).every((k) => a[k] === b[k]) &&
  (a.get === "pickup" || a.addressId === b.addressId);

/** Why it cannot be like that. Null: say what we always say. */
export function whyNot(error: ApiError): string | null {
  if (error.details.why === "goes_on_already")
    return "You get exactly this regularly already. Change the other one instead.";
  switch (error.code) {
    case "does_not_ship_there":
      return "Our roasters do not ship there yet. Pick another address, or pick it up.";
    case "sold_out":
      return "This coffee is over. Pick another one.";
    case "too_late":
      return "Orders for this roast have closed. Your change counts from the next one, so please try again.";
    default:
      return null;
  }
}
