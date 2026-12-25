import { paths } from "../paths";
import type { PlaceChoice } from "../place/cookie";
import { FilterChipsClient } from "./filter-chips";

export interface Filter {
  readonly when?: "ready" | "week";
  readonly taste?: "fruity_bright" | "chocolate_nutty" | "bold_dark";
  readonly miles?: string;
  readonly decaf?: "1";
  readonly pickup?: "1";
}

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** What an address asks for. Words we do not know are left out, never an error. */
export function readFilter(query: Readonly<Record<string, string | string[] | undefined>>): Filter {
  const [when, taste, miles] = [one(query.when), one(query.taste), one(query.miles)];
  return {
    ...(when === "ready" || when === "week" ? { when } : {}),
    ...(taste === "fruity_bright" || taste === "chocolate_nutty" || taste === "bold_dark" ? { taste } : {}),
    ...(miles && /^\d{1,2}$/.test(miles) ? { miles } : {}),
    ...(one(query.decaf) === "1" ? { decaf: "1" as const } : {}),
    ...(one(query.pickup) === "1" ? { pickup: "1" as const } : {}),
  };
}

export function FilterChips(props: {
  readonly filter: Filter;
  readonly market: { readonly slug: string; readonly name: string };
  readonly place: PlaceChoice | null;
}) {
  return <FilterChipsClient {...props} base={paths.coffees(props.market.slug)} />;
}
