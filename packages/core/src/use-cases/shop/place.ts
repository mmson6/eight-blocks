import { linkNameFor, OUR_PATHS } from "../../directory/link-name";
import type { Geocoder } from "../../ports/geocoder";
import { localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import { NotFound, Refused } from "../../shared/refused";
import type { OpenHours } from "../menu";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";
import { asPerson, type PictureInOrder, picturesOf, type ShopToolDeps, throwAway } from "./coffees";
import { hoursChanged } from "./days";
import { isTaxKnown, tellTheyMoved } from "./moved";

// Where people pick up, what stands on the page, and the short address (Web 8.7, 8.8, 8.9).

export interface ShopAddress {
  readonly street: string;
  readonly town: string;
  readonly postalCode: string;
}
export interface PlaceFields {
  readonly pickup: boolean;
  readonly hours: readonly OpenHours[];
  readonly note: string | null;
  readonly proof: "name" | "code";
  readonly ships: boolean;
  readonly freeFrom: Cents | null;
  /** "I am here" rings in the shop. Off: it only tells the customer to say their name. */
  readonly ringsHere: boolean;
}
export interface PageFields {
  readonly story: string | null;
  readonly instagram: string | null;
  readonly website: string | null;
  readonly prices: { readonly from: Cents; readonly until: Cents } | null;
}
export type Guarded = "name" | "address" | "phone";
export interface PageRecord {
  readonly listingId: string;
  /** false: we typed it in, and the owner has not said yes to it (Web 6.20). */
  readonly isPublic: boolean;
  readonly name: string;
  readonly address: ShopAddress & { readonly region: string };
  readonly phone: string | null;
  readonly linkName: string | null;
  /** It is open, or takes a break. A page without orders needs no way to hand anything over. */
  readonly sells: boolean;
  /** The page is theirs since then. */
  readonly claimedAt: Date | null;
  /** So many days a new name, address or phone waits for our look. */
  readonly protectedDays: number;
  /** Somebody else says that it is theirs, and has sent a proof. Nobody has settled it yet. */
  readonly isDisputed: boolean;
}

export interface Places {
  page(shopId: string): Promise<PageRecord>;
  save(shopId: string, set: Partial<PlaceFields>): Promise<void>;
  savePage(shopId: string, set: Partial<PageFields>): Promise<void>;
  /** At once. The database writes down by itself that one of us checks it. */
  saveGuarded(
    page: PageRecord,
    shopId: string,
    set: {
      readonly name?: string;
      readonly phone?: string | null;
      readonly address?: ShopAddress;
      readonly at?: { readonly lat: number; readonly lng: number } | null;
    },
  ): Promise<void>;
  /** In the first week: it waits. */
  askGuarded(page: PageRecord, field: Guarded, before: string, after: string, by: string): Promise<void>;
  setPhotos(listingId: string, photos: readonly PictureInOrder[]): Promise<readonly string[]>;
  linkNameIsFree(name: string): Promise<boolean>;
  setLinkName(shopId: string, name: string): Promise<void>;
  addOwnCustomers(shopId: string, emails: readonly string[]): Promise<number>;
}

export interface PlaceDeps extends ShopToolDeps {
  readonly geocoder: Geocoder;
}

/** Why a new name, address or phone waits for our look. null: it counts at once, and we look afterwards. */
export const whyItWaits = (p: PageRecord, now: Date): "first_week" | "somebody_else" | null =>
  p.claimedAt !== null && now.getTime() < p.claimedAt.getTime() + p.protectedDays * 86_400_000
    ? "first_week"
    : p.isDisputed
      ? "somebody_else"
      : null;

export const oneLine = (a: ShopAddress & { readonly region: string }): string =>
  `${a.street}, ${a.town}, ${a.region} ${a.postalCode}`;

const checkHours = (hours: readonly OpenHours[]): void => {
  for (const h of hours) {
    if (h.closes <= h.opens) throw new Refused("invalid_request", { field: "hours", why: "closes_first" });
    if (hours.some((x) => x !== h && x.weekday === h.weekday && x.opens < h.closes && h.opens < x.closes)) {
      throw new Refused("invalid_request", { field: "hours", why: "overlap" });
    }
  }
};

/** The form sends the hours with everything else, and nobody wants a letter about nothing. */
const isSameWeek = (a: readonly OpenHours[], b: readonly OpenHours[]): boolean => {
  const inOrder = (all: readonly OpenHours[]) => all.map((h) => `${h.weekday}:${h.opens}-${h.closes}`).sort();
  return inOrder(a).join() === inOrder(b).join();
};

/** "Save" (Web 8.7). Hours count at once. A new address waits for us in the first week, while somebody else says that the page is theirs, and in a town whose sales tax nobody has looked up. */
export function makeSavePlace({ unit, clock, geocoder }: PlaceDeps) {
  return async (
    m: Member,
    set: Partial<PlaceFields> & { readonly address?: Partial<ShopAddress> },
  ): Promise<{ readonly waits: boolean }> => {
    if (set.hours) checkHours(set.hours);
    const { address: wish, ...rest } = set;
    const before = await unit.run(asPerson(m), (tx) => tx.places.page(m.shopId));
    const address = { ...before.address, ...wish };
    const moved = wish !== undefined && oneLine(address) !== oneLine(before.address);
    // Asked before the transaction, because it is another company's server.
    const at = moved ? await geocoder.find(oneLine(address)) : null;
    return unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const page = await tx.places.page(m.shopId);
      const [shop] = await tx.shopping.shops([m.shopId]);
      if (!shop) throw new NotFound("roastery");
      const pickup = set.pickup ?? shop.pickup;
      const ships = set.ships ?? shop.ships;
      const hours = set.hours ?? shop.hours;
      if (page.sells && !pickup && !ships)
        throw new Refused("invalid_request", { field: "pickup", why: "one_way_at_least" });
      if (pickup && hours.length === 0) throw new Refused("invalid_request", { field: "hours", why: "none" });
      await tx.places.save(m.shopId, rest);
      if (set.hours && !isSameWeek(set.hours, shop.hours)) await hoursChanged(tx, m, now);
      // What a box costs from here is asked at once, so the pages can say it.
      if (ships && (!shop.ships || moved))
        await tx.outbox.add({ kind: "postage", about: { shopId: m.shopId } });
      if (!moved) return { waits: false };
      const today = localTime(now, shop.timeZone).day;
      if (whyItWaits(page, now) || (page.sells && !(await isTaxKnown(tx, address, today)))) {
        await tx.places.askGuarded(page, "address", oneLine(page.address), oneLine(address), m.userId);
        return { waits: true };
      }
      await tx.places.saveGuarded(page, m.shopId, { address, at });
      await tellTheyMoved(tx, m.shopId, now);
      return { waits: false };
    });
  };
}

/** "(773) 555-0118" and "+17735550118" are one number. */
const digitsOf = (phone: string | null): string =>
  (phone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

/** "Save" (Web 8.8). */
export const makeSavePage =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    set: Partial<PageFields> & {
      readonly name?: string;
      readonly phone?: string | null;
      readonly photos?: readonly { readonly id: string | null; readonly upload: string | null }[];
    },
  ): Promise<{ readonly waits: boolean }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const page = await tx.places.page(m.shopId);
      const { name, phone, photos, ...rest } = set;
      await tx.places.savePage(m.shopId, rest);
      if (photos) {
        const list = await picturesOf(tx, photos, "shop", now);
        await throwAway(tx, await tx.places.setPhotos(page.listingId, list));
      }
      const newName = name !== undefined && name.trim() !== page.name ? name.trim() : null;
      const newPhone = phone !== undefined && digitsOf(phone) !== digitsOf(page.phone);
      if (newName === null && !newPhone) return { waits: false };
      if (whyItWaits(page, now)) {
        if (newName !== null) await tx.places.askGuarded(page, "name", page.name, newName, m.userId);
        if (newPhone) await tx.places.askGuarded(page, "phone", page.phone ?? "", phone ?? "", m.userId);
        return { waits: true };
      }
      await tx.places.saveGuarded(page, m.shopId, {
        ...(newName === null ? {} : { name: newName }),
        ...(newPhone ? { phone: phone || null } : {}),
      });
      return { waits: false };
    });

/** What we suggest for eightblocks.market/…, before the owner says yes. */
export async function suggestLinkName(tx: Tx, page: PageRecord): Promise<string> {
  // The rule asks one name after the other, and only the database knows which are taken.
  const taken = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const name = linkNameFor(page.name, page.address.town, (n) => taken.has(n));
    if (await tx.places.linkNameIsFree(name)) return name;
    taken.add(name);
  }
  throw new Error("No free short address");
}

/** Once and for good: it is printed on cards, bags and the window. */
export const makeChooseLinkName =
  ({ unit }: ShopToolDeps) =>
  (m: Member, name: string): Promise<string> =>
    unit.run(asPerson(m), async (tx) => {
      const page = await tx.places.page(m.shopId);
      if (page.linkName) return page.linkName;
      const town = page.address.town.toLowerCase().replace(/[^a-z0-9]/g, "");
      if ((OUR_PATHS as readonly string[]).includes(name) || name === town) {
        throw new Refused("invalid_request", { field: "name", why: "ours" });
      }
      if (!(await tx.places.linkNameIsFree(name))) {
        throw new Refused("invalid_request", { field: "name", why: "taken" });
      }
      await tx.places.setLinkName(m.shopId, name);
      return name;
    });

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Customers they had before. They count as theirs here too, and we never write to them. */
export const makeAddOwnCustomers =
  ({ unit }: ShopToolDeps) =>
  (
    m: Member,
    text: string,
  ): Promise<{ readonly added: number; readonly known: number; readonly unreadable: number }> => {
    const lines = text.split(/[\r\n]+/).filter((l) => l.trim() !== "");
    const emails = new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase()));
    // The first line of a file is often the names of its columns.
    const unreadable = lines.filter((l, i) => !new RegExp(EMAIL.source, "i").test(l) && i > 0).length;
    return unit.run(asPerson(m), async (tx) => {
      const added = await tx.places.addOwnCustomers(m.shopId, [...emails]);
      return { added, known: emails.size - added, unreadable };
    });
  };
