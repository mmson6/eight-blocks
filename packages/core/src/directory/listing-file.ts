import type { Sheet } from "../shared/sheet";
import { type Hours, readHours } from "./hours-text";

// A list of roasteries that we collected ourselves, from a file (Web 10.9, "Import a list"; data/README.md). Only facts:
// no words and no photos of theirs. Nothing of it is public before one of us has compared it with their website.

export interface FoundListing {
  readonly name: string;
  readonly website: string | null;
  readonly street: string | null;
  readonly town: string | null;
  readonly postalCode: string | null;
  /** "+17735149257" */
  readonly phone: string | null;
  /** The one that stands on their website. Only for us. */
  readonly email: string | null;
  readonly hours: readonly Hours[];
  readonly roastNote: string | null;
  /** null: their website says nothing about it. */
  readonly pickup: true | null;
  /** What one of us should look at first. */
  readonly note: string | null;
}

/** The names a column can have. The first ones are of our own file. */
const COLUMNS = {
  name: ["name", "roastery"],
  website: ["website", "web", "url"],
  street: ["street", "address"],
  town: ["city", "town"],
  postalCode: ["zip", "zip code", "postal_code", "postal code"],
  phone: ["phone", "telephone"],
  email: ["public_contact_email", "email"],
  hours: ["hours_as_published", "hours"],
  roastNote: ["roast_note"],
  pickup: ["pickup_mentioned_on_site", "pickup"],
  note: ["note", "notes"],
} as const;
type Field = keyof typeof COLUMNS;

/** "773-514-9257", "(773) 514 9257" and "1 773 514 9257" are one number. */
export function phoneOf(text: string): string | null {
  const digits = text.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return /^[2-9]\d{9}$/.test(digits) ? `+1${digits}` : null;
}
/** "anticonquistacafe.com" and "HTTP://www.x.com/" as an address that opens. */
export function websiteOf(text: string): string | null {
  const host = text
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(host) ? `https://${host.toLowerCase()}` : null;
}
const emailOf = (text: string): string | null =>
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.exec(text)?.[0].toLowerCase() ?? null;
const orNull = (text: string): string | null => text.trim() || null;

/** null: there is no column with names, so it is another kind of file. */
export function readListingFile(sheet: Sheet): readonly FoundListing[] | null {
  const heads = sheet.columns.map((c) => c.trim().toLowerCase());
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([field, names]) => [
      field,
      heads.findIndex((h) => (names as readonly string[]).includes(h)),
    ]),
  ) as Record<Field, number>;
  if (at.name < 0) return null;
  return sheet.rows.flatMap((row): FoundListing[] => {
    const cell = (field: Field): string => (at[field] < 0 ? "" : (row[at[field]] ?? "").trim());
    const name = cell("name");
    if (!name) return [];
    const { hours, unclear } = readHours(cell("hours"));
    const zip = /\b\d{5}\b/.exec(cell("postalCode"))?.[0] ?? null;
    const note = [cell("note"), unclear && `Hours: ${unclear}`].filter(Boolean).join(". ");
    return [
      {
        name,
        website: websiteOf(cell("website")),
        street: orNull(cell("street")),
        town: orNull(cell("town")),
        postalCode: zip,
        phone: phoneOf(cell("phone")),
        email: emailOf(cell("email")),
        hours,
        roastNote: orNull(cell("roastNote")),
        pickup: /^y(es)?$/i.test(cell("pickup")) ? true : null,
        note: orNull(note),
      },
    ];
  });
}

/** Two entries that are one roastery: the same website, or the same name. "Dark Matter Coffee, Inc." is Dark Matter Coffee. */
export const sameRoastery = (
  a: { readonly name: string; readonly website: string | null },
  b: { readonly name: string; readonly website: string | null },
): boolean => {
  const host = (url: string | null) =>
    url
      ?.replace(/^https?:\/\/(www\.)?/, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
  const plain = (name: string) =>
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9 ]/g, "")
      .replace(/\b(the|co|company|inc|llc|coffee|roasters?|roasting|roastery|cafe)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const [x, y] = [plain(a.name), plain(b.name)];
  const [web, other] = [host(a.website), host(b.website)];
  return (web !== undefined && web === other) || (x !== "" && x === y);
};
