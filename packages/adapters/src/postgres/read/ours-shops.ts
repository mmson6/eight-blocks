import {
  type HeldBecause,
  licenseOf,
  localTime,
  NotFound,
  type NotReady,
  type PlainDate,
  shopNow,
  whatIsMissing,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { loadRhythms } from "../stores/days";
import { makeTx } from "../unit";
import { type OursPageDeps, PROMISES } from "./ours-day";
import {
  coffeesOf,
  detailsOf,
  feesOf,
  hintsOf,
  historyOf,
  mayLookUntil,
  noticeOf,
  openingOf,
  papersOf,
  signedBy,
  taxOf,
  teamOf,
} from "./ours-one-shop";

// The shops, for us: all of them with how they do, and one of them with everything that we decide about it (Web 10.7, 10.8).
// What an owner's numbers say is not here: those are only for whoever the owner lets in.

/** A shop in our list. Counted and sorted by it, so the database decides: what one of us has to look at goes before how the shop itself stands. */
type InList =
  "prepared" | "waits_for_us" | "open" | "held" | "paused" | "leaving" | "setting_up" | "page_only" | "left";
export type ShopsShown = "all" | "waiting" | "open" | "paused" | "setting_up" | "left";

const DAY = 86_400_000;
const IN_LIST = sql`case
  when r.status = 'offboarded' then 'left'
  when exists (select 1 from prepared_shop t where t.roastery_id = r.id and t.opened_at is null) then 'prepared'
  when exists (select 1 from opening_check c where c.roastery_id = r.id and c.answer is null)
    or exists (select 1 from roastery_license x where x.roastery_id = r.id and x.status = 'pending') then 'waits_for_us'
  when r.held_because is not null and r.status in ('active', 'paused') then 'held'
  when r.status = 'onboarding' then 'setting_up'
  when r.status = 'page_only' then 'page_only'
  when n.roastery_id is not null then 'leaving'
  when r.status = 'paused' or not r.accepts_orders then 'paused'
  else 'open' end`;
const SHOWN: Readonly<Record<ShopsShown, readonly InList[]>> = {
  all: ["waits_for_us", "open", "held", "paused", "leaving", "prepared", "setting_up", "page_only"],
  waiting: ["waits_for_us"],
  open: ["open", "leaving"],
  paused: ["held", "paused"],
  setting_up: ["prepared", "setting_up", "page_only"],
  left: ["left"],
};

const shownAs = (r: {
  readonly in_list: InList;
  readonly held_because: HeldBecause | null;
  readonly last_order_on: PlainDate | null;
}) => {
  const is = r.in_list;
  if (is === "held") return { is, because: r.held_because ?? ("us" as const) };
  if (is === "leaving") return { is, lastOrderOn: r.last_order_on as PlainDate };
  return { is };
};

export function makeOursShopPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;

  /** Orders, kept promises and problems of thirty days, counted once for all shops (`r`) or for one. */
  const howItGoes = (at: Date, slug?: string) => {
    const since = new Date(at.getTime() - 30 * DAY);
    const here = (shop: string) =>
      slug ? sql`${sql.ref(shop)} = (select id from roastery where slug = ${slug})` : sql`true`;
    return {
      columns: sql`coalesce(bought.n, 0) as orders, coalesce(promised.due, 0) as due, coalesce(promised.kept, 0) as kept,
              coalesce(wrong.n, 0) as problems`,
      joins: sql`
            left join (
              select o.roastery_id, count(*)::int as n from orders o
              where ${here("o.roastery_id")} and not o.is_test and o.status not in ('draft', 'cancelled') and o.placed_at > ${since}
              group by 1) bought on bought.roastery_id = r.id
            left join (
              select p.roastery_id, count(*)::int as due, count(*) filter (where p.kept_at <= p.due)::int as kept from ${PROMISES} p
              where ${here("p.roastery_id")} and p.due > ${since} and p.due <= ${at}
              group by 1) promised on promised.roastery_id = r.id
            left join (
              select o.roastery_id, count(*)::int as n from problem_report x join orders o on o.id = x.order_id
              where ${here("o.roastery_id")} and not o.is_test and x.created_at > ${since}
              group by 1) wrong on wrong.roastery_id = r.id`,
    };
  };

  return {
    idOf: (slug: string) =>
      read(async (trx) => {
        const r = await trx.selectFrom("roastery").select("id").where("slug", "=", slug).executeTakeFirst();
        return r?.id ?? null;
      }),

    // ---- 10.7 Roasteries ---------------------------------------------------------------------------

    list: (show: ShopsShown) =>
      read(async (trx, at) => {
        const goes = howItGoes(at);
        const rows = await rowsOf(
          trx,
          sql<{
            slug: string;
            name: string;
            in_list: InList;
            held_because: HeldBecause | null;
            last_order_on: PlainDate | null;
            plan: string | null;
            plan_name: string | null;
            bank: "connected" | "begun" | "none";
            orders: number;
            due: number;
            kept: number;
            problems: number;
            timezone: string;
          }>`
            select r.slug, r.name, ${IN_LIST} as in_list, r.held_because, n.last_order_on::text as last_order_on, r.timezone,
              -- What it pays, or what it signed for the day on which it opens.
              case when r.status in ('active', 'paused') then coalesce(f.code, s.code)
                when r.status <> 'offboarded' then g.code end as plan,
              case when r.status in ('active', 'paused') then coalesce(f.name, s.name)
                when r.status <> 'offboarded' then g.name end as plan_name,
              case when r.payouts_enabled then 'connected' when r.stripe_account_id is not null then 'begun'
                else 'none' end as bank,
              ${goes.columns}
            from roastery r
            ${goes.joins}
            left join roastery_notice n on n.roastery_id = r.id and n.withdrawn_at is null
            left join lateral (
              select p.code, p.name from roastery_fee_assignment a join fee_plan p on p.id = a.fee_plan_id
              where a.roastery_id = r.id and a.starts_at <= ${at} and (a.ends_at is null or a.ends_at > ${at})
              order by a.starts_at desc limit 1) f on true
            left join lateral (
              select p.code, p.name from signature_that_counts(r.id) x
              join fee_plan p on p.id = x.fee_plan_id) g on true
            cross join (select code, name from fee_plan where family = 'standard' and starts_at is null) s
            order by array_position(array['waits_for_us', 'held'], ${IN_LIST}) nulls last, lower(r.name), r.slug`,
        );
        const count = (which: ShopsShown) => rows.filter((r) => SHOWN[which].includes(r.in_list)).length;
        return {
          today: localTime(at, rows[0]?.timezone ?? "UTC").day,
          counts: {
            all: count("all"),
            waiting: count("waiting"),
            open: count("open"),
            paused: count("paused"),
            setting_up: count("setting_up"),
            left: count("left"),
          },
          shops: rows
            .filter((r) => SHOWN[show].includes(r.in_list))
            .map((r) => ({
              slug: r.slug,
              name: r.name,
              state: shownAs(r),
              plan: r.plan && r.plan_name ? { code: r.plan, name: r.plan_name } : null,
              orders: r.orders,
              onTimeBps: r.due > 0 ? Math.round((r.kept / r.due) * 10_000) : null,
              problems: r.problems,
              bank: r.bank,
            })),
        };
      }),

    // ---- 10.8 One roastery -------------------------------------------------------------------------

    one: (slug: string) =>
      read(async (trx, at) => {
        const goes = howItGoes(at, slug);
        const [r] = await rowsOf(
          trx,
          sql<{
            id: string;
            in_list: InList;
            status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
            takes_orders: boolean;
            accepts_orders: boolean;
            last_order_on: PlainDate | null;
            held_note: string | null;
            held_by: string | null;
            held_at: Date | null;
            paused_at: Date | null;
            pause_reason: string | null;
            paused_until: PlainDate | null;
            bank_last4: string | null;
            story: string | null;
            link_name: string | null;
            claimed_at: Date | null;
            left_at: Date | null;
            market: string;
            market_name: string;
            market_id: string;
            report_days: number;
            shipping_regions: string[];
            street: string | null;
            city: string | null;
            region: string;
            postal_code: string | null;
            listing_status: string;
            photos: number;
            orders: number;
            due: number;
            kept: number;
            problems: number;
            open_orders: number;
          }>`
            select r.id, ${IN_LIST} as in_list, r.status, r.takes_orders, r.accepts_orders, n.last_order_on::text as last_order_on, r.held_note, r.held_at, r.paused_at,
              coalesce((select o.name from our_staff o where o.email = r.held_by), r.held_by) as held_by,
              r.pause_reason, r.paused_until::text as paused_until, r.bank_last4, r.story, r.link_name, r.claimed_at,
              r.left_at, m.slug as market, m.name as market_name, m.id as market_id, m.report_days, m.shipping_regions,
              l.street, l.city, l.region, l.postal_code, l.status as listing_status,
              (select count(*)::int from listing_photo f where f.listing_id = l.id) as photos,
              (select count(*)::int from orders o where o.roastery_id = r.id and not o.is_test
                 and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')) as open_orders,
              ${goes.columns}
            from roastery r join market m on m.id = r.market_id join listing l on l.roastery_id = r.id
            ${goes.joins}
            left join roastery_notice n on n.roastery_id = r.id and n.withdrawn_at is null
            where r.slug = ${slug}`,
        );
        if (!r) throw new NotFound("roastery");
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const s = await tx.setups.get(r.id);
        const zone = s.timeZone;
        const day = (moment: Date): PlainDate => localTime(moment, zone).day;
        const today = day(at);
        const isOpen = s.status === "active" || s.status === "paused";

        const shop = r.id;
        const signed = await signedBy(trx, shop);
        const opening = await openingOf(trx, shop, day);
        const opensOn = opening && opening.answer !== "change" ? opening.on : null;
        const pricing = (await tx.shopping.plans([shop])).get(shop);
        if (!pricing) throw new NotFound("fee plan");
        const counts = s.agreement && signed ? signed : null;
        const fees = await feesOf(trx, pricing, { isOpen, opensOn, signed: counts, timeZone: zone }, at, day);

        return {
          now: at,
          today,
          timeZone: zone,
          slug,
          name: s.name,
          market: { slug: r.market, name: r.market_name },
          state: shopNow({
            status: r.status,
            takesOrders: r.takes_orders,
            accepts: r.accepts_orders,
            held: s.heldBecause && { because: s.heldBecause, note: r.held_note, licenseEnded: null },
            pause: { since: r.paused_at, until: r.paused_until, note: r.pause_reason },
            lastOrderOn: r.last_order_on,
            leftOn: r.left_at && day(r.left_at),
          }),
          inList: shownAs({ ...r, held_because: s.heldBecause }),
          canBeFreed: r.status === "page_only" || r.status === "onboarding",
          isListed: r.listing_status !== "removed" && r.listing_status !== "draft",
          held: s.heldBecause
            ? { because: s.heldBecause, note: r.held_note, by: r.held_by, at: r.held_at }
            : null,
          opening,
          /** Before it opens. Empty: only our yes is missing. */
          missing: isOpen
            ? ([] as NotReady[])
            : (await whatIsMissing(tx, s, opensOn ?? today)).filter((m) => m !== "our_look"),
          business: {
            legalName: s.legalName,
            legalAddress: s.legalAddress,
            address: r.street ? `${r.street}, ${r.city ?? ""}, ${r.region} ${r.postal_code ?? ""}` : null,
            phone: s.phone,
            taxAccount: s.taxAccount,
            needsTaxAccount: s.market.taxFiledBy === "roastery",
            region: r.region,
          },
          tax: await taxOf(trx, tx, s, today),
          papers: await papersOf(trx, shop, day, today),
          license: { ...licenseOf(s.papers) },
          hints: await hintsOf(trx, r.market_id),
          coffees: await coffeesOf(trx, shop),
          roastDays: (await loadRhythms(trx, shop)).map((x) => ({
            weekday: x.weekday,
            everyWeeks: x.everyWeeks,
            closes: x.closes,
          })),
          ways: { pickup: s.pickup, ships: s.ships, shipsTo: r.shipping_regions },
          page: { photos: r.photos, story: Boolean(r.story) },
          agreement: counts && {
            version: counts.version,
            on: day(counts.signed_at),
            name: counts.signed_name,
            title: counts.signed_title,
            isNewest: s.newest === null || s.newest.version === counts.version,
          },
          bank: {
            connected: s.bank.canBePaid,
            begun: s.bank.accountId !== null,
            last4: r.bank_last4,
            days: s.market.bankDays,
            firstOrderOn: s.firstOrderAt && day(s.firstOrderAt),
          },
          details: await detailsOf(trx, shop, day),
          team: await teamOf(trx, shop),
          month: {
            orders: r.orders,
            onTimeBps: r.due > 0 ? Math.round((r.kept / r.due) * 10_000) : null,
            problems: r.problems,
          },
          openOrders: r.open_orders,
          ...fees,
          notice: await noticeOf(trx, shop, day, r.report_days),
          lookUntil: await mayLookUntil(trx, shop, at),
          history: await historyOf(trx, slug),
        };
      }),
  };
}
