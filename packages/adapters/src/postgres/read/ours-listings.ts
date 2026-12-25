import {
  addDays,
  atLocal,
  type Cents,
  cents,
  type Hours,
  type ListingStatus,
  localTime,
  NotFound,
  type PlainDate,
  plainDate,
  sameRoastery,
} from "@hereabouts/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withActor } from "../actor";
import { listingHours } from "../menu";
import { asSystem } from "../roles";
import type { OursPageDeps } from "./ours-day";

// The directory, for us: every listing with what it needs, one listing with everybody who wants something about it, and
// which roastery to call next (Web 10.9 to 10.12).

/** What one listing needs, of all of it the most urgent. */
export type ListingNeeds =
  | "claim"
  | "remove"
  | "change"
  | "wrong"
  | "draft"
  | "old"
  | "no_hours"
  | "orders"
  | "theirs"
  | "public"
  | "down";
export type ListingsShown = "all" | "check" | "claims" | "remove" | "suggested" | "down";

/** After half a year without a look the facts of a page may be old (proposed). */
export const CHECK_AGAIN_DAYS = 180;
const PER_PAGE = 50;
const like = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Every listing with one word for what it needs. */
const LISTINGS = (today: PlainDate) => sql`(
  select l.id, l.slug, l.name, l.city, n.name as area, l.verified_on, l.verified_by, l.removed_at, l.website_url,
    (select count(*)::int from listing_photo p where p.listing_id = l.id) as photos,
    (select count(*)::int from notify_request q where q.listing_id = l.id and q.notified_at is null) as asked,
    case
      when exists (select 1 from listing_claim c where c.listing_id = l.id and c.status = 'pending'
        and (c.method in ('license', 'instagram', 'in_person') or c.proof_held_at is not null)) then 'claim'
      when l.status = 'removed' then 'down'
      when exists (select 1 from listing_report x where x.listing_id = l.id and x.handled_at is null
        and x.kind = 'remove_my_page') then 'remove'
      when exists (select 1 from page_change c where c.listing_id = l.id and c.status = 'waiting') then 'change'
      when exists (select 1 from listing_report x where x.listing_id = l.id and x.handled_at is null) then 'wrong'
      when l.status = 'draft' then 'draft'
      when r.takes_orders then 'orders'
      when r.id is not null and r.status <> 'offboarded' then 'theirs'
      when l.verified_on is null or l.verified_on < ${addDays(today, -CHECK_AGAIN_DAYS)} then 'old'
      when coalesce(jsonb_array_length(case jsonb_typeof(l.hours) when 'array' then l.hours end), 0) = 0 then 'no_hours'
      else 'public' end as needs
  from listing l
  left join roastery r on r.id = l.roastery_id
  left join neighborhood n on n.id = l.neighborhood_id
  where l.status <> 'prepared'
)`;
/** The most urgent first. What needs nothing stands by its name. */
const URGENT = sql`array_position(array['claim', 'remove', 'change', 'wrong', 'draft', 'old', 'no_hours'], x.needs)`;
const SHOWN: Readonly<Record<Exclude<ListingsShown, "suggested">, RawBuilder<unknown>>> = {
  all: sql`x.needs <> 'down'`,
  check: sql`x.needs in ('change', 'wrong', 'draft', 'old', 'no_hours')`,
  claims: sql`x.needs = 'claim'`,
  remove: sql`x.needs = 'remove'`,
  down: sql`x.needs = 'down'`,
};
interface ListingRow {
  readonly slug: string;
  readonly name: string;
  readonly city: string | null;
  readonly area: string | null;
  readonly verified_on: PlainDate | null;
  readonly verified_by: "auto" | "desk" | "roastery" | null;
  readonly removed_at: Date | null;
  readonly website_url: string | null;
  readonly photos: number;
  readonly asked: number;
  readonly needs: ListingNeeds;
}

export interface ClaimToCheck {
  readonly id: string;
  readonly person: string;
  readonly email: string;
  readonly says: "owner" | "works_there";
  readonly ownerDays: number;
  readonly method:
    | "email_code"
    | "phone_code"
    | "email_link"
    | "in_person"
    | "website_word"
    | "instagram"
    | "license"
    | null;
  readonly startedAt: Date;
  /** They proved it, and somebody else has the page. */
  readonly provedAt: Date | null;
  /** The page has an owner, and what they said about this person. */
  readonly ownerSaid: "nothing" | "no" | null;
  readonly word: string | null;
  readonly license: { readonly number: string | null; readonly fileKey: string } | null;
  /** When one of us comes by. */
  readonly visitAt: Date | null;
  /** One of us decides now. Otherwise the person has something left to do. */
  readonly isOurs: boolean;
}

const ago = (at: Date, days: number): Date => new Date(at.getTime() - days * 86_400_000);
/** "2200 N Halsted St, Chicago, IL 60614", as somebody typed it into one field. */
export function partsOfAddress(text: string) {
  const zip = /\b(\d{5})(?:-\d{4})?\s*$/.exec(text.trim())?.[1] ?? null;
  const rest = text
    .trim()
    .replace(/,?\s*(?:[A-Za-z]{2})?\.?,?\s*(?:\d{5}(?:-\d{4})?)?\s*$/, "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const town = rest.length > 1 ? (rest.at(-1) ?? null) : null;
  return { street: (town ? rest.slice(0, -1) : rest).join(", ") || null, town, postalCode: zip };
}

export function makeOursListingPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withActor(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;

  const markets = (trx: Scoped) =>
    trx.selectFrom("market").select(["id", "slug", "name", "timezone"]).orderBy("created_at").execute();
  const zoneOf = async (trx: Scoped): Promise<string> => (await markets(trx))[0]?.timezone ?? "UTC";

  const line = (l: ListingRow, zone: string) => ({
    slug: l.slug,
    name: l.name,
    place: l.area ?? l.city,
    needs: l.needs,
    checked: l.verified_on && l.verified_by ? { on: l.verified_on, by: l.verified_by } : null,
    downOn: l.removed_at ? localTime(l.removed_at, zone).day : null,
    photos: l.photos,
    asked: l.asked,
  });

  /** How often people did something on a page since a moment. Without one: ever, with the days that we only counted. */
  const people = (kind: string, since: Date | null) => sql`(
    (select count(distinct coalesce(e.visitor_key, e.id::text)) from listing_event e
      where e.listing_id = l.id and e.kind = ${kind} ${since ? sql`and e.occurred_at >= ${since}` : sql``})
    ${since ? sql`` : sql`+ coalesce((select sum(d.people) from listing_day d where d.listing_id = l.id and d.kind = ${kind}), 0)`}
  )::int`;
  /** Roasteries that do not sell here, with what people did on their pages. */
  const activityOf = (since: Date | null, where: RawBuilder<unknown>) => sql<{
    id: string;
    slug: string;
    name: string;
    contact_email: string | null;
    viewed: number;
    website: number;
    asked: number;
    nearby: number;
    claimed_at: Date | null;
    has_page: boolean;
    how: "email" | "call" | "visit" | "instagram" | null;
    on_date: PlainDate | null;
    note: string | null;
  }>`
    select l.id, l.slug, l.name, l.contact_email::text,
      ${people("view", since)} as viewed, ${people("outbound_click", since)} as website,
      ${people("nearby_roastery_click", since)} as nearby,
      (select count(*)::int from notify_request q where q.listing_id = l.id
        ${since ? sql`and q.created_at >= ${since}` : sql``}) as asked,
      (select max(c.created_at) from listing_claim c where c.listing_id = l.id
        and c.status in ('pending', 'waiting_owner', 'approved')) as claimed_at,
      (r.id is not null and r.status <> 'offboarded') as has_page,
      t.how, t.on_date, t.note
    from listing l
    left join roastery r on r.id = l.roastery_id
    left join lateral (select c.how, c.on_date, c.note from listing_contact c where c.listing_id = l.id
      order by c.on_date desc, c.created_at desc limit 1) t on true
    where l.status in ('public_info', 'roastery_confirmed') and coalesce(r.status, 'offboarded') in ('page_only', 'onboarding', 'offboarded')
      and ${where}
    order by asked desc, viewed desc, l.name`;

  /** Who said "Stop these emails", also to the monthly one. Nobody writes to them again to sell something. */
  const whoSaidNo = async (trx: Scoped, emails: readonly (string | null)[]): Promise<Set<string>> => {
    const hashes = new Map(emails.flatMap((e) => (e ? [[secrets.fingerprint(e.toLowerCase()), e]] : [])));
    if (hashes.size === 0) return new Set();
    const off = await trx
      .selectFrom("email_off")
      .select("email_hash")
      .where("email_hash", "in", [...hashes.keys()])
      .where("topic", "in", ["listing_report", "everything"])
      .execute();
    return new Set(off.flatMap((o) => hashes.get(o.email_hash) ?? []));
  };

  return {
    // ---- 10.9 Listings -----------------------------------------------------------------------------

    list: (o: { readonly show: ListingsShown; readonly q?: string | undefined; readonly from: number }) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const all = LISTINGS(today);
        const [counts] = await rowsOf(
          trx,
          sql<Record<ListingsShown, number>>`
            select count(*) filter (where ${SHOWN.all})::int as "all",
              count(*) filter (where ${SHOWN.check})::int as "check",
              count(*) filter (where ${SHOWN.claims})::int as claims,
              count(*) filter (where ${SHOWN.remove})::int as remove,
              count(*) filter (where ${SHOWN.down})::int as down,
              (select count(*)::int from listing_suggestion where handled_at is null) as suggested
            from ${all} x`,
        );
        const words = o.q?.trim() ? like(o.q.trim().toLowerCase()) : null;
        const suggested =
          o.show === "suggested"
            ? await trx
                .selectFrom("listing_suggestion")
                .select(["id", "name", "address", "person_name", "created_at"])
                .where("handled_at", "is", null)
                .orderBy("created_at")
                .limit(PER_PAGE)
                .execute()
            : [];
        const rows =
          o.show === "suggested"
            ? []
            : await rowsOf(
                trx,
                sql<ListingRow>`
                  select x.* from ${all} x
                  where ${SHOWN[o.show]}
                    ${words ? sql`and lower(concat_ws(' ', x.name, x.city, x.area, x.website_url)) like ${words}` : sql``}
                  order by ${URGENT} nulls last, lower(x.name), x.slug
                  offset ${o.from} limit ${PER_PAGE + 1}`,
              );
        return {
          now: at,
          today,
          timeZone: zone,
          counts: counts ?? { all: 0, check: 0, claims: 0, remove: 0, suggested: 0, down: 0 },
          listings: rows.slice(0, PER_PAGE).map((l) => line(l, zone)),
          suggested: suggested.map((s) => ({
            id: s.id,
            name: s.name,
            address: s.address,
            person: s.person_name,
            at: s.created_at,
          })),
          more: rows.length > PER_PAGE,
        };
      }),

    // ---- 10.10 One listing -------------------------------------------------------------------------

    one: (slug: string) =>
      read(async (trx, at) => {
        const l = await trx
          .selectFrom("listing as l")
          .innerJoin("market as m", "m.id", "l.market_id")
          .leftJoin("roastery as r", "r.id", "l.roastery_id")
          .leftJoin("neighborhood as n", "n.id", "l.neighborhood_id")
          .selectAll("l")
          .select([
            "m.slug as market",
            "m.timezone",
            "r.slug as shop",
            "r.status as shop_status",
            "r.takes_orders",
            "n.slug as area",
          ])
          .where("l.slug", "=", slug)
          .where("l.status", "!=", "prepared")
          .executeTakeFirst();
        if (!l) throw new NotFound("listing");
        const zone = l.timezone;
        const today = localTime(at, zone).day;
        const areas = await trx
          .selectFrom("neighborhood")
          .select(["slug", "name"])
          .where("market_id", "=", l.market_id)
          .orderBy("name")
          .execute();
        // The shop that we typed in for it, until its owner has said yes.
        const typed = await trx
          .selectFrom("prepared_shop as p")
          .innerJoin("roastery as x", "x.id", "p.roastery_id")
          .select(["x.slug", "p.visited_on", "p.sent_at", "p.person_name", "p.opened_at"])
          .where("p.listing_id", "=", l.id)
          .where("p.finished_at", "is", null)
          .executeTakeFirst();
        const photos = await trx
          .selectFrom("listing_photo")
          .select(["id", "url", "source", "license_note"])
          .where("listing_id", "=", l.id)
          .orderBy("sort_order")
          .orderBy("created_at")
          .execute();
        const claims = await rowsOf(
          trx,
          sql<{
            id: string;
            person: string;
            email: string | null;
            says: ClaimToCheck["says"];
            method: ClaimToCheck["method"];
            created_at: Date;
            call_at: Date | null;
            proof_held_at: Date | null;
            answer: "staff" | "owner" | "unknown_person" | null;
            request: string | null;
            word: string | null;
            number: string | null;
            file_key: string | null;
            status: "pending" | "waiting_owner";
            owner_days: number;
          }>`
            select c.id, coalesce(nullif(c.person_name, ''), u.name, '') as person, u.email, c.says, c.method, c.created_at, c.call_at,
              c.proof_held_at, q.id as request, q.answer, c.word, c.evidence_url as number, c.file_key, c.status,
              (select m.claim_owner_days from listing y join market m on m.id = y.market_id where y.id = c.listing_id) as owner_days
            from listing_claim c left join auth_user u on u.id = c.user_id left join access_request q on q.claim_id = c.id
            where c.listing_id = ${l.id}::uuid and c.status in ('pending', 'waiting_owner')
            order by c.created_at`,
        );
        const changes = await rowsOf(
          trx,
          sql<{
            id: string;
            field: "name" | "address" | "phone";
            before: string;
            after: string;
            already_live: boolean;
            by: string | null;
            created_at: Date;
          }>`
            select c.id, c.field, c.old_value #>> '{}' as before, c.new_value #>> '{}' as after, c.already_live,
              u.name as by, c.created_at
            from page_change c left join auth_user u on u.id = c.asked_by
            where c.listing_id = ${l.id}::uuid and c.status = 'waiting' order by c.created_at`,
        );
        const reports = await trx
          .selectFrom("listing_report")
          .select(["id", "kind", "body", "email", "created_at"])
          .where("listing_id", "=", l.id)
          .where("handled_at", "is", null)
          .orderBy("created_at")
          .execute();
        const contacts = await trx
          .selectFrom("listing_contact")
          .select(["id", "how", "on_date", "note", "by_whom"])
          .where("listing_id", "=", l.id)
          .orderBy("on_date", "desc")
          .orderBy("created_at", "desc")
          .limit(20)
          .execute();
        const told = await trx
          .selectFrom("listing_suggestion")
          .select(["person_name", "email", "created_at"])
          .where("listing_id", "=", l.id)
          .orderBy("created_at")
          .execute();
        const { asked } = await trx
          .selectFrom("notify_request")
          .select((e) => e.fn.countAll<number>().as("asked"))
          .where("listing_id", "=", l.id)
          .where("notified_at", "is", null)
          .executeTakeFirstOrThrow();
        // Which one to look at after this one, in the order of the list.
        const [next] = await rowsOf(
          trx,
          sql<{ slug: string }>`
            select x.slug from ${LISTINGS(today)} x where ${SHOWN.check} and x.slug <> ${slug}
            order by ${URGENT}, (lower(x.name), x.slug) > (lower(${l.name}), ${slug}) desc, lower(x.name), x.slug limit 1`,
        );
        const hasOwner = l.shop_status !== null && l.shop_status !== "offboarded";
        return {
          now: at,
          today,
          timeZone: zone,
          slug: l.slug,
          market: l.market,
          status: l.status as ListingStatus,
          shop:
            hasOwner && l.shop && l.shop_status
              ? { slug: l.shop, status: l.shop_status, takesOrders: l.takes_orders === true }
              : null,
          facts: {
            name: l.name,
            street: l.street,
            town: l.city,
            region: l.region,
            postalCode: l.postal_code,
            area: l.area,
            phone: l.phone,
            website: l.website_url,
            instagram: l.instagram,
            contactEmail: l.contact_email,
            hours: listingHours(l.hours) as Hours[],
            prices:
              l.price_low_cents === null
                ? null
                : { from: cents(l.price_low_cents), until: cents(l.price_high_cents ?? l.price_low_cents) },
            freeShippingFrom:
              l.free_shipping_threshold_cents === null
                ? null
                : (cents(l.free_shipping_threshold_cents) as Cents),
            sellsOnline: l.sells_online,
            pickup: l.pickup_offered,
            roastNote: l.roast_note,
            sourceNote: l.source_note,
            ourNote: l.our_note,
          },
          checked: l.verified_on && l.verified_by ? { on: l.verified_on, by: l.verified_by } : null,
          down:
            l.status === "removed" && l.removed_at
              ? { at: l.removed_at, by: l.removed_by ?? "", because: l.removed_because ?? "" }
              : null,
          at: l.lat !== null && l.lng !== null ? { lat: l.lat, lng: l.lng } : null,
          typed: typed
            ? {
                slug: typed.slug,
                visitedOn: plainDate(typed.visited_on),
                sentOn: typed.sent_at && localTime(typed.sent_at, zone).day,
                person: typed.person_name,
                openedOn: typed.opened_at && localTime(typed.opened_at, zone).day,
              }
            : null,
          areas,
          photos: photos.map((p) => ({ id: p.id, key: p.url, source: p.source, note: p.license_note })),
          asked: Number(asked),
          claims: claims.map(
            (c): ClaimToCheck => ({
              id: c.id,
              person: c.person,
              email: c.email ?? "",
              says: c.says,
              ownerDays: c.owner_days,
              method: c.method,
              startedAt: c.created_at,
              provedAt: c.proof_held_at,
              ownerSaid: c.request === null ? null : c.answer === "unknown_person" ? "no" : "nothing",
              word: c.method === "instagram" || c.method === "website_word" ? c.word : null,
              license: c.file_key ? { number: c.number, fileKey: c.file_key } : null,
              visitAt: c.method === "in_person" ? c.call_at : null,
              isOurs:
                c.status === "pending" &&
                (c.proof_held_at !== null ||
                  c.method === "license" ||
                  c.method === "instagram" ||
                  c.method === "in_person"),
            }),
          ),
          changes: changes.map((c) => ({
            id: c.id,
            field: c.field,
            before: c.before,
            after: c.after,
            isLive: c.already_live,
            by: c.by,
            at: c.created_at,
          })),
          reports: reports.map((r) => ({
            id: r.id,
            kind: r.kind,
            body: r.body,
            email: r.email,
            at: r.created_at,
          })),
          toldBy: told.map((t) => ({ person: t.person_name, email: t.email, at: t.created_at })),
          contacts: contacts.map((c) => ({
            id: c.id,
            how: c.how,
            on: c.on_date,
            note: c.note,
            by: c.by_whom,
          })),
          next: next?.slug ?? null,
        };
      }),

    places: () =>
      read(async (trx) => {
        const all = await trx
          .selectFrom("market")
          .select(["id", "slug", "name", "center_city"])
          .orderBy("created_at")
          .execute();
        const areas = await trx
          .selectFrom("neighborhood")
          .select(["market_id", "slug", "name"])
          .orderBy("name")
          .execute();
        return {
          markets: all.map((m) => ({
            slug: m.slug,
            name: m.name,
            town: m.center_city,
            areas: areas.filter((a) => a.market_id === m.id).map((a) => ({ slug: a.slug, name: a.name })),
          })),
        };
      }),

    /** What somebody typed who did not find their roastery, and the ones we have that it could be. */
    suggestion: (id: string) =>
      read(async (trx, at) => {
        const s = await trx
          .selectFrom("listing_suggestion")
          .selectAll()
          .where("id", "=", id)
          .executeTakeFirst();
        if (!s) throw new NotFound("suggestion");
        const all = await trx
          .selectFrom("listing")
          .select(["slug", "name", "website_url", "street", "city", "status"])
          .where("status", "!=", "prepared")
          .execute();
        const { street, town, postalCode } = partsOfAddress(s.address);
        const web = s.web?.trim() || null;
        const isInstagram = web !== null && (/instagram\.com/i.test(web) || web.startsWith("@"));
        return {
          id: s.id,
          name: s.name,
          address: s.address,
          street,
          town,
          postalCode,
          website: isInstagram ? null : web,
          instagram: isInstagram ? web : null,
          person: s.person_name,
          email: s.email,
          at: s.created_at,
          today: localTime(at, await zoneOf(trx)).day,
          timeZone: await zoneOf(trx),
          isOpen: s.handled_at === null,
          same: all
            .filter(
              (l) =>
                sameRoastery(
                  { name: s.name, website: isInstagram ? null : web },
                  { name: l.name, website: l.website_url },
                ) ||
                (street !== null && l.street?.toLowerCase() === street.toLowerCase()),
            )
            .map((l) => ({
              slug: l.slug,
              name: l.name,
              address: [l.street, l.city].filter(Boolean).join(", "),
              status: l.status as ListingStatus,
            })),
        };
      }),

    // ---- 10.11 Listing activity --------------------------------------------------------------------

    activity: (days: 30 | 90 | null) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const since = days === null ? null : atLocal(addDays(today, -days), 0, zone);
        const rows = await rowsOf(trx, activityOf(since, sql`true`));
        const no = await whoSaidNo(
          trx,
          rows.map((r) => r.contact_email),
        );
        return {
          today,
          listings: rows.map((r) => ({
            slug: r.slug,
            name: r.name,
            viewed: r.viewed,
            website: r.website,
            asked: r.asked,
            nearby: r.nearby,
            claimedOn: r.claimed_at ? localTime(r.claimed_at, zone).day : null,
            hasPage: r.has_page,
            saidNo: r.contact_email !== null && no.has(r.contact_email),
            lastContact: r.how && r.on_date ? { how: r.how, on: r.on_date, note: r.note } : null,
          })),
        };
      }),

    /** What stands in an email to a roastery: the last whole month, and what they would keep. */
    lead: (slug: string) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const today = localTime(at, zone).day;
        const month = `${addDays(`${today.slice(0, 7)}-01` as PlainDate, -1).slice(0, 7)}-01` as PlainDate;
        const [inMonth] = await rowsOf(
          trx,
          sql<{ viewed: number; website: number; asked: number }>`
            select count(distinct coalesce(e.visitor_key, e.id::text)) filter (where e.kind = 'view')::int as viewed,
              count(distinct coalesce(e.visitor_key, e.id::text)) filter (where e.kind = 'outbound_click')::int as website,
              (select count(*)::int from notify_request q where q.listing_id = (select id from listing where slug = ${slug})) as asked
            from listing_event e
            where e.listing_id = (select id from listing where slug = ${slug})
              and e.occurred_at >= ${atLocal(month, 0, zone)}
              and e.occurred_at < ${atLocal(`${today.slice(0, 7)}-01` as PlainDate, 0, zone)}`,
        );
        const [l] = await rowsOf(trx, activityOf(ago(at, 30), sql`l.slug = ${slug}`));
        if (!l) throw new NotFound("listing");
        const m = await trx
          .selectFrom("listing as l")
          .innerJoin("market as m", "m.id", "l.market_id")
          .select(["m.slug", "m.name"])
          .where("l.id", "=", l.id)
          .executeTakeFirstOrThrow();
        return {
          today,
          slug: l.slug,
          name: l.name,
          market: m,
          email: l.contact_email,
          month,
          inMonth: inMonth ?? { viewed: 0, website: 0, asked: 0 },
          last30: { viewed: l.viewed, website: l.website, asked: l.asked },
          lastContact: l.how && l.on_date ? { how: l.how, on: l.on_date, note: l.note } : null,
          hasPage: l.has_page,
          saidNo: (await whoSaidNo(trx, [l.contact_email])).size > 0,
        };
      }),
  };
}
