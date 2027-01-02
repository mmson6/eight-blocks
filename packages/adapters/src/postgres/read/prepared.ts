import {
  addDays,
  byPreparedLink,
  type Clock,
  feesToSign,
  lastDayOf,
  localTime,
  NotFound,
  type NotReady,
  type OpenHours,
  openingDays,
  type PlainDate,
  PREPARED_DAYS,
  PREPARED_LINES,
  type PreparedLine,
  type PreparedState,
  plainDate,
  type Secrets,
  stateOfPrepared,
  theirsToDo,
  whatIsMissing,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { loadPlanned, loadRhythms } from "../stores/days";
import { makeTx } from "../unit";
import type { At } from "./work-base";

// A shop that we typed in after a visit: for us while we type (Web 10.23), for whoever has the button, and for its owner
// (6.20). All three read the same lines, so what Kim checks is what Mike saw.

export interface TypedIn {
  readonly slug: string;
  readonly name: string;
  readonly address: string | null;
  readonly timeZone: string;
  readonly today: PlainDate;
  /** The first name of whoever was there. */
  readonly by: string;
  readonly visitedOn: PlainDate;
  readonly sentOn: PlainDate | null;
  /** Until then the button works. */
  readonly until: PlainDate | null;
  readonly to: string | null;
  readonly personName: string | null;
  readonly message: string | null;
  readonly state: PreparedState;
  readonly isFinished: boolean;
  readonly legalName: string | null;
  readonly page: { readonly photos: number; readonly story: boolean; readonly phone: string | null };
  readonly hours: readonly OpenHours[];
  readonly coffees: { readonly onSale: number; readonly drafts: number };
  readonly roastDays: readonly {
    readonly weekday: number;
    readonly closes: { readonly daysBefore: number; readonly at: number };
  }[];
  readonly ways: { readonly pickup: boolean; readonly ships: boolean; readonly shipsTo: readonly string[] };
  readonly region: string;
  readonly license: {
    readonly kind: string;
    readonly number: string;
    readonly until: PlainDate | null;
  } | null;
  /** Only its last digits: the whole number stands on the page about the business. */
  readonly taxAccountEnds: string | null;
  readonly needsTaxAccount: boolean;
  readonly bankDays: number;
  readonly agreement: { readonly version: string; readonly startsOn: PlainDate; readonly fileKey: string };
  readonly fees: {
    readonly planCode: string;
    readonly own: number;
    readonly first: number;
    readonly repeat: number;
    readonly laterFirst: number | null;
    readonly months: number | null;
    readonly partnerPlaces: number;
  };
  /** The lines that the owner has marked as right. */
  readonly checked: readonly PreparedLine[];
  /** What the owner still has to do before it can open, without the signature. */
  readonly missing: readonly NotReady[];
  readonly daysToOpen: readonly {
    readonly on: PlainDate;
    /** The last day of the cheaper start, if it opens on this day. */
    readonly cheaperUntil: PlainDate | null;
  }[];
  readonly firstRoasts: readonly { readonly on: PlainDate; readonly orderBy: Date }[];
}
/** For the first press: whether the button alone lets somebody in, or a code by email does. */
export interface TypedForButton extends TypedIn {
  readonly hasAccount: boolean;
}

interface PreparedPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

/** Everything that one of us typed for a shop, as far as its lines need it. */
export async function loadTypedIn(
  trx: Scoped,
  { clock, secrets }: Pick<PreparedPageDeps, "clock" | "secrets">,
  shopId: string,
): Promise<TypedIn> {
  const now = clock.now();
  const tx = makeTx(trx, { kind: "system" }, clock, secrets);
  const p = await tx.prepared.get(shopId);
  if (!p) throw new NotFound("prepared shop");
  const s = await tx.setups.get(shopId);
  const today = localTime(now, s.timeZone).day;
  const { rows } = await sql<{
    by: string | null;
    checked: Record<string, string>;
    photos: number;
    story: string | null;
    phone: string | null;
    street: string | null;
    city: string | null;
    region: string;
    postal_code: string | null;
    on_sale: number;
    drafts: number;
    shipping_regions: string[];
    partner_places: number;
  }>`
    select (select o.name from our_staff o where o.email = p.prepared_by::citext) as by, p.checked,
           (select count(*)::int from listing_photo f where f.listing_id = l.id) as photos, r.story, l.phone,
           l.street, l.city, l.region, l.postal_code, m.shipping_regions, m.partner_places,
           (select count(*)::int from product x where x.roastery_id = r.id and x.status = 'published') as on_sale,
           (select count(*)::int from product x where x.roastery_id = r.id and x.status = 'draft') as drafts
    from prepared_shop p join roastery r on r.id = p.roastery_id join market m on m.id = r.market_id
    join listing l on l.roastery_id = r.id
    where r.id = ${shopId}::uuid`.execute(trx);
  const f = rows[0];
  if (!f) throw new NotFound("prepared shop");
  const paper = await trx
    .selectFrom("roastery_license")
    .select(["kind", "number", "valid_until"])
    .where("roastery_id", "=", shopId)
    .where("kind", "!=", "organic")
    .where("status", "!=", "rejected")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const newest = await trx
    .selectFrom("agreement_version")
    .select(["version", "starts_on", "file_key"])
    .orderBy("starts_on", "desc")
    .limit(1)
    .executeTakeFirstOrThrow();
  const { offer, rates, laterFirst } = await feesToSign(tx, s, now);
  const shop = (await loadShops(trx, now, [shopId])).get(shopId);
  const rhythms = await loadRhythms(trx, shopId);
  const planned = await loadPlanned(trx, shopId, today);
  const days = openingDays(today);
  const missing = theirsToDo(s, await whatIsMissing(tx, s, days[0] ?? today));
  const day = (moment: Date): PlainDate => localTime(moment, s.timeZone).day;
  return {
    slug: s.slug,
    name: s.name,
    address: f.street ? `${f.street}, ${f.city ?? ""}, ${f.region} ${f.postal_code ?? ""}`.trim() : null,
    timeZone: s.timeZone,
    today,
    by: (f.by ?? "").split(" ")[0] || "Eight Blocks",
    visitedOn: p.visitedOn,
    sentOn: p.sentAt && day(p.sentAt),
    until: p.sentAt && addDays(day(p.sentAt), PREPARED_DAYS),
    to: p.to,
    personName: p.personName,
    message: p.message,
    state: stateOfPrepared(p, now),
    isFinished: p.finishedAt !== null,
    legalName: s.legalName,
    page: { photos: f.photos, story: Boolean(f.story), phone: f.phone },
    hours: shop?.hours ?? [],
    coffees: { onSale: f.on_sale, drafts: f.drafts },
    roastDays: rhythms.map((r) => ({ weekday: r.weekday, closes: r.closes })),
    ways: { pickup: s.pickup, ships: s.ships, shipsTo: f.shipping_regions },
    region: f.region,
    license: paper
      ? {
          kind: paper.kind,
          number: paper.number,
          until: paper.valid_until && plainDate(paper.valid_until),
        }
      : null,
    taxAccountEnds: s.taxAccount?.replace(/[^0-9a-z]/gi, "").slice(-4) ?? null,
    needsTaxAccount: s.market.taxFiledBy === "roastery",
    bankDays: s.market.bankDays,
    agreement: {
      version: newest.version,
      startsOn: plainDate(newest.starts_on),
      fileKey: newest.file_key,
    },
    fees: {
      planCode: offer.planCode,
      ...rates,
      laterFirst,
      months: offer.months,
      partnerPlaces: f.partner_places,
    },
    checked: PREPARED_LINES.filter((line) => f.checked[line] !== undefined),
    missing: missing.filter((m) => m !== "agreement"),
    daysToOpen: days.map((on) => ({ on, cheaperUntil: lastDayOf(offer, on) })),
    firstRoasts: planned.filter((r) => r.orderBy > now).map((r) => ({ on: r.on, orderBy: r.orderBy })),
  };
}

export function makePreparedPages({ database, clock, secrets }: PreparedPageDeps) {
  const read = <T>(work: (trx: Scoped) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx)));
  const typedIn = (trx: Scoped, shopId: string) => loadTypedIn(trx, { clock, secrets }, shopId);

  return {
    /** For us, while we type and wait (Web 10.23). */
    forUs: (slug: string): Promise<TypedIn> =>
      read(async (trx) => {
        const shop = await trx
          .selectFrom("roastery")
          .select("id")
          .where("slug", "=", slug)
          .executeTakeFirst();
        if (!shop) throw new NotFound("prepared shop");
        return typedIn(trx, shop.id);
      }),

    /** For whoever has the button (6.20). */
    byLink: (link: string): Promise<TypedForButton> =>
      read(async (trx) => {
        const p = await byPreparedLink(makeTx(trx, { kind: "system" }, clock, secrets), secrets, link);
        const account = await trx
          .selectFrom("auth_user")
          .select("id")
          .where("email", "=", p.to.toLowerCase())
          .executeTakeFirst();
        return { ...(await typedIn(trx, p.shopId)), hasAccount: account !== undefined };
      }),

    /** For its owner, who has pressed the button. */
    forOwner: (at: At): Promise<TypedIn> => read((trx) => typedIn(trx, at.shopId)),
  };
}
