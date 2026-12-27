import type { ListingFactsRead, ListingTyped } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { inField } from "../../shelf/shelf-words";

/** "": nobody knows. */
type Known = "" | "yes" | "no";
const known = (fact: boolean | null): Known => (fact === null ? "" : fact ? "yes" : "no");
export const asFact = (typed: Known): boolean | null => (typed === "" ? null : typed === "yes");

/** The form of a listing as text, the way somebody types it. */
export type Fields = Omit<ListingTyped, "prices" | "freeShippingFromCents" | "sellsOnline" | "pickup"> & {
  readonly from: string;
  readonly until: string;
  readonly free: string;
  readonly sellsOnline: Known;
  readonly pickup: Known;
};
export const EMPTY: Fields = {
  name: "",
  street: "",
  town: "",
  postalCode: "",
  area: "",
  phone: "",
  website: "",
  instagram: "",
  contactEmail: "",
  hours: "",
  from: "",
  until: "",
  free: "",
  sellsOnline: "",
  pickup: "",
  roastNote: "",
  sourceNote: "",
  ourNote: "",
};
const dollars = (cents: number | null | undefined): string =>
  cents === null || cents === undefined ? "" : inField(cents).replace(/\.00$/, "");
/** The facts as they stand in the fields. */
export const inFields = (f: ListingFactsRead): Fields => ({
  name: f.name,
  street: f.street ?? "",
  town: f.town ?? "",
  postalCode: f.postalCode ?? "",
  area: f.area ?? "",
  phone: f.phone ? w.phoneNumber(f.phone) : "",
  website: (f.website ?? "").replace(/^https:\/\//, ""),
  instagram: f.instagram ? `@${f.instagram}` : "",
  contactEmail: f.contactEmail ?? "",
  hours: w.openingHours(f.hours).join("\n"),
  from: dollars(f.prices?.fromCents),
  until: dollars(f.prices?.untilCents),
  free: dollars(f.freeShippingFromCents),
  sellsOnline: known(f.sellsOnline),
  pickup: known(f.pickup),
  roastNote: f.roastNote ?? "",
  sourceNote: f.sourceNote ?? "",
  ourNote: f.ourNote ?? "",
});
