import { type Hours, readHours } from "../../directory/hours-text";
import {
  type FoundListing,
  phoneOf,
  readListingFile,
  sameRoastery,
  websiteOf,
} from "../../directory/listing-file";
import type { FileStore, Pictures } from "../../ports/files";
import type { Geocoder } from "../../ports/geocoder";
import type { Secrets } from "../../ports/secrets";
import type { Sheets } from "../../ports/sheets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import { LARGEST_FILE, placeFor } from "../send-picture";
import { isTaxKnown, tellTheyMoved } from "../shop/moved";
import type { Guarded, ShopAddress } from "../shop/place";
import type { Tx } from "../tx";
import { changedOnly, type OurAct, type Us } from "./log";

// The directory (Web 10.9 to 10.12). A roastery that has not joined stands there with facts only: what is public anyway, the
// day somebody compared it, and a link to its own website. From the day it joins, its page belongs to its owner.

/** What one of us types. */
export interface ListingFacts {
  readonly name: string;
  readonly street: string | null;
  readonly town: string | null;
  readonly postalCode: string | null;
  /** The address name of a part of the city. null: the one of its ZIP code. */
  readonly area: string | null;
  readonly phone: string | null;
  readonly website: string | null;
  readonly instagram: string | null;
  /** Only for us. No page shows it. */
  readonly contactEmail: string | null;
  readonly hours: readonly Hours[];
  readonly prices: { readonly from: Cents; readonly until: Cents } | null;
  readonly freeShippingFrom: Cents | null;
  /** null: we do not know. */
  readonly sellsOnline: boolean | null;
  readonly pickup: boolean | null;
  readonly roastNote: string | null;
  readonly sourceNote: string | null;
  readonly ourNote: string | null;
}

export type ListingStatus = "draft" | "public_info" | "roastery_confirmed" | "orderable" | "removed";
export interface OurListing extends ListingFacts {
  readonly id: string;
  readonly slug: string;
  readonly region: string;
  readonly status: ListingStatus;
  /** A roastery is behind it, and has not left. */
  readonly hasOwner: boolean;
  /** The roastery behind it has left. */
  readonly hasLeft: boolean;
  /** Somebody says that it is theirs, and nobody has decided it yet. */
  readonly isClaimed: boolean;
}
type Point = { readonly lat: number; readonly lng: number };
export interface ChangeWish {
  readonly id: string;
  readonly listingId: string;
  readonly slug: string;
  readonly roasteryId: string | null;
  readonly field: Guarded;
  readonly before: string;
  readonly after: string;
  readonly alreadyLive: boolean;
}
export type ContactHow = "email" | "call" | "visit" | "instagram";
export type PhotoSource = "own" | "permission";

export interface OurListings {
  /** Locks it. */
  get(slug: string): Promise<OurListing | null>;
  /** The state, the area and the city come from its ZIP code. */
  add(o: {
    readonly facts: ListingFacts;
    readonly status: "draft" | "public_info";
    readonly at: Point | null;
    readonly checkedOn: PlainDate | null;
    readonly now: Date;
  }): Promise<{ readonly id: string; readonly slug: string }>;
  save(
    id: string,
    o: {
      readonly facts: ListingFacts;
      /** undefined: the address is the same. null: nobody knows the point, so the middle of the ZIP code stands. */
      readonly at?: Point | null;
      /** Somebody compared it with their website on this day. A draft becomes public with it. */
      readonly checkedOn: PlainDate | null;
      readonly now: Date;
    },
  ): Promise<void>;
  setPoint(id: string, at: Point): Promise<void>;
  remove(id: string, o: { readonly because: string; readonly by: string; readonly now: Date }): Promise<void>;
  putBack(id: string, now: Date): Promise<void>;
  /** Every one there is, also the ones that were taken down. */
  known(): Promise<
    readonly {
      readonly slug: string;
      readonly name: string;
      readonly website: string | null;
      readonly status: ListingStatus;
    }[]
  >;
  /** Closes what is open about the page, and says who asked for it to go. */
  settleReports(
    id: string,
    o: { readonly by: string; readonly outcome: string; readonly now: Date },
  ): Promise<readonly string[]>;
  addPhoto(
    id: string,
    o: {
      readonly key: string;
      readonly source: PhotoSource;
      readonly note: string | null;
      readonly now: Date;
    },
  ): Promise<void>;
  /** The key of its file. null: it is gone already. */
  removePhoto(id: string, photoId: string): Promise<string | null>;
  countPhotos(id: string): Promise<number>;
  /** Locks it. null: somebody has decided it. */
  change(id: string): Promise<ChangeWish | null>;
  decideChange(
    c: ChangeWish,
    o: {
      readonly yes: boolean;
      readonly answer: string | null;
      /** What stands on the page from now on. null: it stays as it is. */
      readonly write: {
        readonly name?: string;
        readonly phone?: string | null;
        readonly address?: ShopAddress;
        readonly at?: Point | null;
      } | null;
      readonly by: string;
      readonly now: Date;
    },
  ): Promise<void>;
  /** Locks it. */
  suggestion(
    id: string,
  ): Promise<{ readonly id: string; readonly name: string; readonly isOpen: boolean } | null>;
  closeSuggestion(
    id: string,
    o: {
      readonly listingId: string | null;
      readonly answer: string | null;
      readonly by: string;
      readonly now: Date;
    },
  ): Promise<void>;
  /** Who told us about this one. They hear it when the page is public. */
  suggestionsOf(listingId: string): Promise<readonly string[]>;
  contacted(o: {
    readonly listingId: string;
    readonly how: ContactHow;
    readonly on: PlainDate;
    readonly note: string | null;
    readonly by: string;
    readonly now: Date;
  }): Promise<void>;
}

export interface OurListingsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly geocoder: Geocoder;
  readonly sheets: Sheets;
  readonly files: FileStore;
  readonly pictures: Pictures;
  readonly secrets: Secrets;
}

const MOST_PHOTOS = 8;

const addressLine = (f: Pick<ListingFacts, "street" | "town" | "postalCode">): string | null =>
  f.street && f.postalCode ? [f.street, f.town, f.postalCode].filter(Boolean).join(", ") : null;

/** "2718 W Palmer St, Apt 2, Evanston, IL 60201", the way the change of an address is written down. */
export function addressFrom(line: string): ShopAddress | null {
  const m = /^(.+), ([^,]+), [A-Z]{2},? (\d{5}(?:-\d{4})?)$/.exec(line.trim());
  return m?.[1] && m[2] && m[3] ? { street: m[1], town: m[2], postalCode: m[3] } : null;
}

/** The fields of a form, each as somebody typed it. What we cannot read is refused, with the name of the field. */
export function factsTyped(
  t: Readonly<
    Record<
      | "name"
      | "street"
      | "town"
      | "postalCode"
      | "area"
      | "phone"
      | "website"
      | "instagram"
      | "contactEmail"
      | "hours"
      | "roastNote"
      | "sourceNote"
      | "ourNote",
      string
    >
  > &
    Pick<ListingFacts, "prices" | "freeShippingFrom" | "sellsOnline" | "pickup">,
): ListingFacts {
  const orNull = (text: string): string | null => text.trim() || null;
  const readable = (field: "phone" | "website", readIt: (text: string) => string | null): string | null => {
    const typed = orNull(t[field]);
    if (!typed) return null;
    const value = readIt(typed);
    if (!value) throw new Refused("invalid_request", { field });
    return value;
  };
  const { hours, unclear } = readHours(t.hours);
  if (unclear) throw new Refused("invalid_request", { field: "hours", unclear });
  if (t.prices && t.prices.from > t.prices.until) throw new Refused("invalid_request", { field: "prices" });
  return {
    name: t.name.trim(),
    street: orNull(t.street),
    town: orNull(t.town),
    postalCode: orNull(t.postalCode),
    area: orNull(t.area),
    phone: readable("phone", phoneOf),
    website: readable("website", websiteOf),
    instagram: orNull(t.instagram),
    contactEmail: orNull(t.contactEmail),
    hours,
    prices: t.prices,
    freeShippingFrom: t.freeShippingFrom,
    sellsOnline: t.sellsOnline,
    pickup: t.pickup,
    roastNote: orNull(t.roastNote),
    sourceNote: orNull(t.sourceNote),
    ourNote: orNull(t.ourNote),
  };
}

/** What has to be there before a page is public. */
function mustBeWhole(f: ListingFacts): void {
  const missing = [
    f.name.trim().length < 2 ? "name" : null,
    f.town ? null : "town",
    f.postalCode ? null : "postalCode",
    f.website || f.phone ? null : "website",
  ].filter((x) => x !== null);
  if (missing.length > 0) throw new Refused("invalid_request", { why: "missing", missing });
}
function mustHaveName(f: ListingFacts): void {
  if (f.name.trim().length < 2) throw new Refused("invalid_request", { why: "missing", missing: ["name"] });
}
/** Its owner says what stands there. */
function mustBeNobodys(l: OurListing): void {
  if (l.hasOwner) throw new Refused("not_yours", { why: "has_owner" });
}
/** For the log: the facts as short lines. */
const forLog = ({ hours, prices, ...f }: ListingFacts): Record<string, unknown> => ({
  name: f.name,
  street: f.street,
  town: f.town,
  postalCode: f.postalCode,
  area: f.area,
  phone: f.phone,
  website: f.website,
  instagram: f.instagram,
  contactEmail: f.contactEmail,
  hours: hours.map((h) => `${h.weekday} ${h.opens}-${h.closes}`).join(", ") || null,
  prices: prices && `${prices.from}-${prices.until}`,
  freeShippingFrom: f.freeShippingFrom,
  sellsOnline: f.sellsOnline,
  pickup: f.pickup,
  roastNote: f.roastNote,
  sourceNote: f.sourceNote,
  ourNote: f.ourNote,
});

export function makeOurListings({
  unit,
  clock,
  geocoder,
  sheets,
  files,
  pictures,
  secrets,
}: OurListingsDeps) {
  const today = () => localTime(clock.now(), OUR_TIME_ZONE).day;
  const listing = async (tx: Tx, slug: string): Promise<OurListing> => {
    const l = await tx.ourListings.get(slug);
    if (!l) throw new NotFound("listing");
    return l;
  };
  const write = (
    tx: Tx,
    us: Us,
    slug: string,
    what: OurAct,
    more: {
      readonly before?: Readonly<Record<string, unknown>>;
      readonly after?: Readonly<Record<string, unknown>>;
      readonly because?: string | null;
    } = {},
  ) =>
    tx.ourLog.write({ by: us.email, what, about: { kind: "listing", id: slug }, ...more, at: clock.now() });
  const tellWhoSuggested = async (tx: Tx, listingId: string): Promise<void> => {
    for (const suggestionId of await tx.ourListings.suggestionsOf(listingId)) {
      await tx.outbox.add({ kind: "email", email: "suggestion_answered", about: { suggestionId } });
    }
  };
  const openSuggestion = async (tx: Tx, id: string) => {
    const s = await tx.ourListings.suggestion(id);
    if (!s) throw new NotFound("suggestion");
    if (!s.isOpen) throw new Refused("changed_meanwhile", { why: "settled" });
    return s;
  };
  const read = async (bytes: Uint8Array): Promise<readonly FoundListing[]> => {
    const sheet = await sheets.read(bytes);
    if (typeof sheet === "string") throw new Refused("invalid_request", { why: sheet });
    const found = readListingFile(sheet);
    if (!found) throw new Refused("invalid_request", { why: "no_names" });
    return found;
  };

  return {
    /**
     * "Add a listing": somebody suggested it, or we found it. Checked: compared with their website today, so it is public at
     * once. Refused (`known`, `taken_down`) when one with the same name or website is there, unless we say that it is another.
     */
    async add(
      us: Us,
      facts: ListingFacts,
      o: { readonly isChecked: boolean; readonly suggestionId: string | null; readonly evenIfKnown: boolean },
    ): Promise<{ readonly slug: string }> {
      if (o.isChecked) mustBeWhole(facts);
      else mustHaveName(facts);
      const line = addressLine(facts);
      const at = line ? await geocoder.find(line) : null;
      return unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const same = o.evenIfKnown
          ? undefined
          : (await tx.ourListings.known()).find((k) => sameRoastery(k, facts));
        if (same) {
          throw new Refused("changed_meanwhile", {
            why: same.status === "removed" ? "taken_down" : "known",
            slug: same.slug,
            name: same.name,
          });
        }
        if (o.suggestionId) await openSuggestion(tx, o.suggestionId);
        const { id, slug } = await tx.ourListings.add({
          facts,
          status: o.isChecked ? "public_info" : "draft",
          at,
          checkedOn: o.isChecked ? today() : null,
          now,
        });
        if (o.suggestionId) {
          await tx.ourListings.closeSuggestion(o.suggestionId, {
            listingId: id,
            answer: null,
            by: us.email,
            now,
          });
        }
        // Whoever told us hears that the page is there, once it is.
        if (o.isChecked) await tellWhoSuggested(tx, id);
        await write(tx, us, slug, "listing_added", { after: { name: facts.name, isChecked: o.isChecked } });
        return { slug };
      });
    },

    /** "Save". Checked: the day of today stands on the page, and a draft becomes public. */
    async save(us: Us, slug: string, facts: ListingFacts, o: { readonly isChecked: boolean }): Promise<void> {
      if (o.isChecked) mustBeWhole(facts);
      else mustHaveName(facts);
      const before = await unit.run(SYSTEM, (tx) => listing(tx, slug));
      mustBeNobodys(before);
      const line = addressLine(facts);
      const moved = line !== addressLine(before);
      const at = moved && line ? await geocoder.find(line) : null;
      await unit.run(SYSTEM, async (tx) => {
        const l = await listing(tx, slug);
        mustBeNobodys(l);
        if (l.status === "removed") throw new Refused("changed_meanwhile", { why: "taken_down" });
        // What is public stays whole.
        if (l.status !== "draft") mustBeWhole(facts);
        await tx.ourListings.save(l.id, {
          facts,
          ...(moved ? { at } : {}),
          checkedOn: o.isChecked ? today() : null,
          now: clock.now(),
        });
        if (o.isChecked && l.status === "draft") await tellWhoSuggested(tx, l.id);
        const change = changedOnly(forLog(l), forLog(facts));
        if (!change && !o.isChecked) return;
        await write(tx, us, slug, "listing_changed", {
          before: change?.before ?? {},
          after: { ...change?.after, ...(o.isChecked ? { checkedOn: today() } : {}) },
        });
      });
    },

    /** Taken down at once. The name stays on our own list, so nobody adds it again by mistake. */
    remove: (
      us: Us,
      slug: string,
      o: { readonly because: string; readonly tell: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const because = o.because.trim();
        if (because.length < 3) throw new Refused("invalid_request", { field: "because" });
        const l = await listing(tx, slug);
        // A shop with paid orders does not disappear with a click. It is closed first (10.8).
        mustBeNobodys(l);
        if (l.status === "removed") throw new Refused("changed_meanwhile", { why: "taken_down" });
        if (l.isClaimed) throw new Refused("too_late", { why: "claim_waits" });
        await tx.ourListings.remove(l.id, { because, by: us.email, now });
        const asked = await tx.ourListings.settleReports(l.id, { by: us.email, outcome: because, now });
        const tell = o.tell?.trim().toLowerCase();
        for (const to of new Set([...asked.map((a) => a.toLowerCase()), ...(tell ? [tell] : [])])) {
          await tx.outbox.add({ kind: "email", email: "page_removed", about: { listingId: l.id, to } });
        }
        await write(tx, us, slug, "listing_removed", { because });
      }),

    putBack: (us: Us, slug: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        const l = await listing(tx, slug);
        if (l.status !== "removed") throw new Refused("changed_meanwhile");
        await tx.ourListings.putBack(l.id, clock.now());
        await write(tx, us, slug, "listing_added", { after: { putBack: true }, because });
      }),

    /** Only one that we took, or that they gave us. Never one from their website. */
    async addPhoto(
      us: Us,
      slug: string,
      o: { readonly bytes: Uint8Array; readonly source: PhotoSource; readonly note: string | null },
    ): Promise<void> {
      const note = o.note?.trim() || null;
      if (o.source === "permission" && !note) throw new Refused("invalid_request", { field: "note" });
      if (o.bytes.length === 0 || o.bytes.length > LARGEST_FILE)
        throw new Refused("invalid_request", { field: "photo" });
      const picture = await pictures.clean(o.bytes);
      if (!picture) throw new Refused("invalid_request", { field: "photo", why: "not_a_picture" });
      const key = placeFor("shop", secrets, "image/jpeg");
      await files.put({ key, bytes: picture.bytes, type: picture.type });
      try {
        await unit.run(SYSTEM, async (tx) => {
          const l = await listing(tx, slug);
          mustBeNobodys(l);
          if ((await tx.ourListings.countPhotos(l.id)) >= MOST_PHOTOS) {
            throw new Refused("too_late", { why: "enough_photos", most: MOST_PHOTOS });
          }
          await tx.ourListings.addPhoto(l.id, { key, source: o.source, note, now: clock.now() });
          await write(tx, us, slug, "listing_changed", { after: { photo: o.source }, because: note });
        });
      } catch (error) {
        await files.remove([key]);
        throw error;
      }
    },

    removePhoto: (us: Us, slug: string, photoId: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const l = await listing(tx, slug);
        mustBeNobodys(l);
        const key = await tx.ourListings.removePhoto(l.id, photoId);
        if (!key) throw new NotFound("photo");
        if (!/^https?:/.test(key)) await tx.outbox.add({ kind: "remove_files", about: { keys: key } });
        await write(tx, us, slug, "listing_changed", { before: { photo: photoId }, after: { photo: null } });
      }),

    /** A new name, address or phone of a shop. In its first week it waits for us, later it stands there already. */
    async decideChange(
      us: Us,
      id: string,
      o: { readonly yes: boolean; readonly answer: string | null },
    ): Promise<void> {
      const answer = o.answer?.trim() || null;
      if (!o.yes && !answer) throw new Refused("invalid_request", { field: "answer" });
      const wish = await unit.run(SYSTEM, (tx) => tx.ourListings.change(id));
      if (!wish) throw new Refused("changed_meanwhile");
      const text = o.yes ? wish.after : wish.before;
      // A yes writes what waited. A no puts back what stood there, if the new one is live already.
      const writes = o.yes !== wish.alreadyLive;
      const address = wish.field === "address" ? addressFrom(text) : null;
      if (writes && wish.field === "address" && !address) {
        throw new Refused("invalid_request", { why: "address" });
      }
      const at = writes && address ? await geocoder.find(text) : null;
      await unit.run(SYSTEM, async (tx) => {
        const c = await tx.ourListings.change(id);
        // They changed it once more while one of us was looking.
        if (!c || c.after !== wish.after) throw new Refused("changed_meanwhile");
        const now = clock.now();
        const page = c.roasteryId && writes && address ? await tx.places.page(c.roasteryId) : null;
        if (o.yes && page?.sells && address) {
          const place = { region: page.address.region, town: address.town };
          if (!(await isTaxKnown(tx, place, localTime(now, OUR_TIME_ZONE).day)))
            throw new Refused("invalid_request", { why: "tax_rate" });
        }
        await tx.ourListings.decideChange(c, {
          yes: o.yes,
          answer,
          write: !writes
            ? null
            : c.field === "name"
              ? { name: text }
              : c.field === "phone"
                ? { phone: text || null }
                : address && { address, at },
          by: us.email,
          now,
        });
        if (page && c.roasteryId) await tellTheyMoved(tx, c.roasteryId, now);
        // What stands there already, and stays, is no news.
        if (!(o.yes && c.alreadyLive)) {
          await tx.outbox.add({ kind: "email", email: "change_answered", about: { changeId: id } });
        }
        await write(tx, us, c.slug, o.yes ? "change_yes" : "change_no", {
          before: { [c.field]: c.before },
          after: { [c.field]: c.after },
          because: answer,
        });
      });
    },

    /** "Not listed?", and it is there already. Whoever wrote to us gets its address. */
    suggestionIs: (us: Us, id: string, slug: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const s = await openSuggestion(tx, id);
        const l = await listing(tx, slug);
        if (l.status === "removed") throw new Refused("changed_meanwhile", { why: "taken_down" });
        await tx.ourListings.closeSuggestion(id, {
          listingId: l.id,
          answer: null,
          by: us.email,
          now: clock.now(),
        });
        if (l.status !== "draft") await tellWhoSuggested(tx, l.id);
        await write(tx, us, slug, "suggestion_yes", { after: { name: s.name } });
      }),

    /** "Not listed?", and it is no roastery, or roasts at home. */
    refuseSuggestion: (us: Us, id: string, answer: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        if (!answer.trim()) throw new Refused("invalid_request", { field: "answer" });
        const s = await openSuggestion(tx, id);
        await tx.ourListings.closeSuggestion(id, {
          listingId: null,
          answer: answer.trim(),
          by: us.email,
          now,
        });
        await tx.outbox.add({
          kind: "email",
          email: "suggestion_answered",
          about: { suggestionId: id },
        });
        await tx.ourLog.write({
          by: us.email,
          what: "suggestion_no",
          about: { kind: "listing", id: s.name },
          because: answer,
          at: now,
        });
      }),

    /** An email that somebody sent from their own inbox, a call, a visit (10.11, 10.12). So nobody hears it twice. */
    contacted: (
      us: Us,
      slug: string,
      o: { readonly how: ContactHow; readonly on: PlainDate; readonly note: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const l = await listing(tx, slug);
        if (o.on > today()) throw new Refused("invalid_request", { field: "on" });
        const note = o.note?.trim() || null;
        await tx.ourListings.contacted({ listingId: l.id, ...o, note, by: us.email, now: clock.now() });
        await write(tx, us, slug, "contacted", { after: { how: o.how, on: o.on }, because: note });
      }),

    /** What a file of ours would bring: new ones, ones we know, and ones that asked not to be here. */
    async lookAtFile(bytes: Uint8Array): Promise<readonly FoundRow[]> {
      const found = await read(bytes);
      const known = await unit.run(SYSTEM, (tx) => tx.ourListings.known());
      return found.map((f, i) => {
        const same = known.find((k) => sameRoastery(k, f));
        return {
          name: f.name,
          town: f.town,
          hasAddress: f.street !== null && f.postalCode !== null,
          hasHours: f.hours.length > 0,
          note: f.note,
          is: found.slice(0, i).some((s) => sameRoastery(s, f))
            ? "twice"
            : !same
              ? "new"
              : same.status === "removed"
                ? "taken_down"
                : "known",
        };
      });
    },

    /** Brings in the new ones as drafts. The points on the map are looked up one by one afterwards. */
    async bringIn(us: Us, bytes: Uint8Array): Promise<{ readonly added: number }> {
      const found = await read(bytes);
      return unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const known: { readonly name: string; readonly website: string | null }[] = [
          ...(await tx.ourListings.known()),
        ];
        let added = 0;
        for (const f of found) {
          if (known.some((k) => sameRoastery(k, f))) continue;
          known.push(f);
          const { slug } = await tx.ourListings.add({
            facts: {
              name: f.name,
              street: f.street,
              town: f.town,
              postalCode: f.postalCode,
              area: null,
              phone: f.phone,
              website: f.website,
              instagram: null,
              contactEmail: f.email,
              hours: f.hours,
              prices: null,
              freeShippingFrom: null,
              sellsOnline: null,
              pickup: f.pickup,
              roastNote: f.roastNote,
              sourceNote: `Our list, brought in ${today()}`,
              ourNote: f.note,
            },
            status: "draft",
            at: null,
            checkedOn: null,
            now,
          });
          if (f.street) await tx.outbox.add({ kind: "map_point", about: { listing: slug } });
          added += 1;
        }
        if (added > 0) await write(tx, us, "list", "listing_added", { after: { added, of: found.length } });
        return { added };
      });
    },

    /** The worker: where a new address is. Nobody waits for it. */
    async findPoint(slug: string): Promise<void> {
      const l = await unit.run(SYSTEM, (tx) => tx.ourListings.get(slug));
      const line = l && addressLine(l);
      if (!l || !line || l.hasOwner) return;
      const at = await geocoder.find(line);
      if (!at) return;
      await unit.run(SYSTEM, async (tx) => {
        const again = await tx.ourListings.get(slug);
        if (again && addressLine(again) === line) await tx.ourListings.setPoint(again.id, at);
      });
    },
  };
}

/** One line of a file, before it is brought in. */
export interface FoundRow {
  readonly name: string;
  readonly town: string | null;
  readonly hasAddress: boolean;
  readonly hasHours: boolean;
  readonly note: string | null;
  readonly is: "new" | "known" | "taken_down" | "twice";
}
