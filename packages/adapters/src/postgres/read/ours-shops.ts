import {
  addDays,
  commissionFor,
  firstDayForPlan,
  type HeldBecause,
  lastDayOf,
  lastPayoutDay,
  licenseOf,
  localTime,
  NotFound,
  type NotReady,
  type PlainDate,
  plainDate,
  planOn,
  rateIn,
  taxRateOn,
  versionOn,
  whatIsMissing,
} from "@hereabouts/core";
import { type RawBuilder, sql } from "kysely";
import { type Scoped, withActor } from "../actor";
import { asSystem } from "../roles";
import { loadRhythms } from "../stores/days";
import { makeTx } from "../unit";
import { type OursPageDeps, PROMISES } from "./ours-day";

// The shops, for us: all of them with how they do, and one of them with everything that we decide about it (Web 10.7, 10.8).
// What an owner's numbers say is not here: those are only for whoever the owner lets in.

/** Where a shop stands. `prepared`: we type it in, or its owner has not opened it yet. `waiting`: one of us has to look at something. */
export type ShopState =
  "prepared" | "waiting" | "open" | "held" | "paused" | "leaving" | "setting_up" | "page_only" | "left";
export type ShopsShown = "all" | "waiting" | "open" | "paused" | "setting_up" | "left";

const DAY = 86_400_000;
const STATE = sql`case
  when r.status = 'offboarded' then 'left'
  when exists (select 1 from prepared_shop t where t.roastery_id = r.id and t.opened_at is null) then 'prepared'
  when exists (select 1 from opening_check c where c.roastery_id = r.id and c.answer is null)
    or exists (select 1 from roastery_license x where x.roastery_id = r.id and x.status = 'pending') then 'waiting'
  when r.held_because is not null and r.status in ('active', 'paused') then 'held'
  when r.status = 'onboarding' then 'setting_up'
  when r.status = 'page_only' then 'page_only'
  when n.roastery_id is not null then 'leaving'
  when r.status = 'paused' or not r.accepts_orders then 'paused'
  else 'open' end`;
const IN_LIST: Readonly<Record<ShopsShown, readonly ShopState[]>> = {
  all: ["waiting", "open", "held", "paused", "leaving", "prepared", "setting_up", "page_only"],
  waiting: ["waiting"],
  open: ["open", "leaving"],
  paused: ["held", "paused"],
  setting_up: ["prepared", "setting_up", "page_only"],
  left: ["left"],
};

export function makeOursShopPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withActor(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));
  const rowsOf = async <T>(trx: Scoped, query: RawBuilder<T>): Promise<T[]> =>
    (await query.execute(trx)).rows;

  /** Orders, kept promises and problems of thirty days. */
  const howItGoes = (at: Date) => {
    const since = new Date(at.getTime() - 30 * DAY);
    return sql`
      (select count(*)::int from orders o where o.roastery_id = r.id and not o.is_test
         and o.status not in ('draft', 'cancelled') and o.placed_at > ${since}) as orders,
      (select count(*)::int from ${PROMISES} p where p.roastery_id = r.id
         and p.due > ${since} and p.due <= ${at}) as due,
      (select count(*)::int from ${PROMISES} p where p.roastery_id = r.id
         and p.due > ${since} and p.due <= ${at} and p.kept_at <= p.due) as kept,
      (select count(*)::int from problem_report x join orders o on o.id = x.order_id
         where o.roastery_id = r.id and not o.is_test and x.created_at > ${since}) as problems`;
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
        const rows = await rowsOf(
          trx,
          sql<{
            slug: string;
            name: string;
            state: ShopState;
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
            select r.slug, r.name, ${STATE} as state, r.held_because, n.last_order_on::text as last_order_on, r.timezone,
              -- What it pays, or what it signed for the day on which it opens.
              case when r.status in ('active', 'paused') then coalesce(f.code, s.code)
                when r.status <> 'offboarded' then g.code end as plan,
              case when r.status in ('active', 'paused') then coalesce(f.name, s.name)
                when r.status <> 'offboarded' then g.name end as plan_name,
              case when r.payouts_enabled then 'connected' when r.stripe_account_id is not null then 'begun'
                else 'none' end as bank,
              ${howItGoes(at)}
            from roastery r
            left join roastery_notice n on n.roastery_id = r.id and n.withdrawn_at is null
            left join lateral (
              select p.code, p.name from roastery_fee_assignment a join fee_plan p on p.id = a.fee_plan_id
              where a.roastery_id = r.id and a.starts_at <= ${at} and (a.ends_at is null or a.ends_at > ${at})
              order by a.starts_at desc limit 1) f on true
            left join lateral (
              select p.code, p.name from roastery_agreement x join fee_plan p on p.id = x.fee_plan_id
              where x.roastery_id = r.id and x.signed_at > coalesce(r.left_at, '-infinity')
              order by x.signed_at desc limit 1) g on true
            cross join (select code, name from fee_plan where family = 'standard' and starts_at is null) s
            order by array_position(array['waiting', 'held'], ${STATE}) nulls last, lower(r.name), r.slug`,
        );
        const count = (which: ShopsShown) => rows.filter((r) => IN_LIST[which].includes(r.state)).length;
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
            .filter((r) => IN_LIST[show].includes(r.state))
            .map((r) => ({
              slug: r.slug,
              name: r.name,
              state: r.state,
              heldBecause: r.state === "held" ? r.held_because : null,
              leavesOn: r.state === "leaving" ? r.last_order_on : null,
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
        const [r] = await rowsOf(
          trx,
          sql<{
            id: string;
            state: ShopState;
            status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
            takes_orders: boolean;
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
            select r.id, ${STATE} as state, r.status, r.takes_orders, r.held_note, r.held_at, r.paused_at,
              coalesce((select o.name from our_staff o where o.email = r.held_by), r.held_by) as held_by,
              r.pause_reason, r.paused_until::text as paused_until, r.bank_last4, r.story, r.link_name, r.claimed_at,
              r.left_at, m.slug as market, m.name as market_name, m.id as market_id, m.report_days, m.shipping_regions,
              l.street, l.city, l.region, l.postal_code, l.status as listing_status,
              (select count(*)::int from listing_photo f where f.listing_id = l.id) as photos,
              (select count(*)::int from orders o where o.roastery_id = r.id and not o.is_test
                 and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')) as open_orders,
              ${howItGoes(at)}
            from roastery r join market m on m.id = r.market_id join listing l on l.roastery_id = r.id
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

        const papers = await trx
          .selectFrom("roastery_license")
          .selectAll()
          .where("roastery_id", "=", r.id)
          .orderBy("created_at", "desc")
          .limit(8)
          .execute();
        const team = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select(["u.id", "u.name", "u.email", "m.role"])
          .where("m.roastery_id", "=", r.id)
          .orderBy(sql`array_position(array['owner', 'manager', 'staff', 'accountant'], m.role)`)
          .orderBy("m.created_at")
          .execute();
        const [coffees] = await rowsOf(
          trx,
          sql<{ published: number; drafts: number; without_taste: number; without_price: number }>`
            select count(*) filter (where p.status = 'published')::int as published,
              count(*) filter (where p.status = 'draft')::int as drafts,
              count(*) filter (where p.status = 'published' and p.flavor_family is null)::int as without_taste,
              count(*) filter (where p.status = 'published' and not exists (
                select 1 from product_variant v where v.product_id = p.id and v.available and v.price_cents > 0))::int
                as without_price
            from product p where p.roastery_id = ${r.id}::uuid`,
        );
        const signed = await trx
          .selectFrom("roastery_agreement as g")
          .innerJoin("fee_plan as p", "p.id", "g.fee_plan_id")
          .select(["g.version", "g.signed_at", "g.signed_name", "g.signed_title", "g.fee_plan_months"])
          .select(["p.code", "p.name"])
          .where("g.roastery_id", "=", r.id)
          .orderBy("g.signed_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const sent = await trx
          .selectFrom("opening_check as c")
          .leftJoin("auth_user as u", "u.id", "c.sent_by")
          .select(["c.sent_at", "c.opens_at", "c.answer", "c.what_to_change", "u.name as by"])
          .where("c.roastery_id", "=", r.id)
          .orderBy("c.sent_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const notice = await trx
          .selectFrom("roastery_notice")
          .selectAll()
          .where("roastery_id", "=", r.id)
          .where("withdrawn_at", "is", null)
          .executeTakeFirst();
        const look = await trx
          .selectFrom("support_access")
          .select("until_at")
          .where("roastery_id", "=", r.id)
          .where("revoked_at", "is", null)
          .where("until_at", ">", at)
          .orderBy("until_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const hints = await trx
          .selectFrom("license_hint")
          .select(["place", "paper"])
          .where("market_id", "=", r.market_id)
          .orderBy("sort_order")
          .execute();
        const details = await trx
          .selectFrom("details_check")
          .select(["year", "asked_at", "answered_at"])
          .where("roastery_id", "=", r.id)
          .orderBy("year", "desc")
          .limit(1)
          .executeTakeFirst();
        const history = await trx
          .selectFrom("audit_log as a")
          .leftJoin("our_staff as o", "o.email", "a.actor")
          .select([
            "a.id",
            "a.actor",
            "o.name",
            "a.action",
            "a.before",
            "a.after",
            "a.because",
            "a.created_at",
          ])
          .where("a.target_kind", "=", "roastery")
          .where("a.target_id", "=", slug)
          .orderBy("a.id", "desc")
          .limit(12)
          .execute();

        // The town takes something on coffee, and something else on mugs. Neighbors differ, so somebody looks it up.
        const rates = await tx.shopping.taxRates([s.region]);
        const town = s.town ? { region: s.region, town: s.town } : null;
        const coffeeTax = town && taxRateOn(rates, town, "groceries", today);
        const otherTax = town && taxRateOn(rates, town, "general", today);
        const lookedUp = town
          ? await trx
              .selectFrom("sales_tax_rate")
              .select((e) => e.fn.max("checked_on").as("on"))
              .where("region", "=", s.region)
              .where("town", "=", s.town)
              .executeTakeFirst()
          : null;

        const pricing = (await tx.shopping.plans([r.id])).get(r.id);
        if (!pricing) throw new NotFound("fee plan");
        // One name for all the versions of a plan. The newest one says how it is called.
        const names = await trx
          .selectFrom("fee_plan")
          .select(["family", "name"])
          .orderBy("created_at")
          .execute();
        const planName = (family: string) => names.findLast((p) => p.family === family)?.name ?? family;
        const familyOf = (code: string) => pricing.plans.find((p) => p.code === code)?.family ?? code;
        const covers = (a: { readonly startsAt: Date; readonly endsAt: Date | null }, moment: Date) =>
          a.startsAt <= moment && (a.endsAt === null || a.endsAt > moment);
        const running = pricing.assignments
          .filter((a) => covers(a, at))
          .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
        const coming = pricing.assignments
          .filter((a) => a.startsAt > at)
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
        const nowCode = familyOf(
          commissionFor(pricing, { acquisition: "platform", orderSeq: "first", at }).planCode,
        );
        const opensOn = sent && sent.answer !== "change" ? day(sent.opens_at) : null;
        const signedLast =
          signed && opensOn
            ? lastDayOf({ planCode: signed.code, months: signed.fee_plan_months }, opensOn)
            : null;
        /** What counts now or from the opening day on, and what comes after it. */
        const plan = isOpen
          ? {
              code: nowCode,
              name: planName(nowCode),
              from: running ? day(running.startsAt) : null,
              until: running?.endsAt ? addDays(day(running.endsAt), -1) : null,
              next: running?.endsAt
                ? { on: day(running.endsAt), name: planName(planOn(pricing, running.endsAt).family) }
                : coming
                  ? { on: day(coming.startsAt), name: planName(planOn(pricing, coming.startsAt).family) }
                  : null,
            }
          : s.agreement && signed
            ? {
                code: familyOf(signed.code),
                name: signed.name,
                from: opensOn,
                until: signedLast,
                next: signedLast ? { on: addDays(signedLast, 1), name: planName("standard") } : null,
              }
            : null;
        const given = isOpen ? null : coming || running;

        return {
          now: at,
          today,
          timeZone: zone,
          slug,
          name: s.name,
          market: { slug: r.market, name: r.market_name },
          state: r.state,
          status: r.status,
          takesOrders: r.takes_orders,
          canBeFreed: r.status === "page_only" || r.status === "onboarding",
          isListed: r.listing_status !== "removed" && r.listing_status !== "draft",
          held: s.heldBecause
            ? { because: s.heldBecause, note: r.held_note, by: r.held_by, at: r.held_at }
            : null,
          paused: r.paused_at ? { at: r.paused_at, note: r.pause_reason, until: r.paused_until } : null,
          leftOn: r.left_at && s.status === "offboarded" ? day(r.left_at) : null,
          opening: sent
            ? {
                on: day(sent.opens_at),
                sentAt: sent.sent_at,
                by: sent.by,
                answer: sent.answer,
                whatToChange: sent.what_to_change,
              }
            : null,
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
          tax: {
            town: s.town,
            coffeeBps: coffeeTax,
            otherBps: otherTax,
            checkedOn: lookedUp?.on ? plainDate(lookedUp.on) : null,
          },
          papers: papers.map((p) => ({
            id: p.id,
            kind: p.kind,
            number: p.number,
            status: p.status,
            until: p.valid_until && plainDate(p.valid_until),
            note: p.decided_note,
            sentOn: day(p.created_at),
            fileKey: p.file_key,
          })),
          license: { ...licenseOf(s.papers) },
          hints,
          coffees: {
            published: coffees?.published ?? 0,
            drafts: coffees?.drafts ?? 0,
            withoutTaste: coffees?.without_taste ?? 0,
            withoutPrice: coffees?.without_price ?? 0,
          },
          roastDays: (await loadRhythms(trx, r.id)).map((x) => ({
            weekday: x.weekday,
            everyWeeks: x.everyWeeks,
            closes: x.closes,
          })),
          ways: { pickup: s.pickup, ships: s.ships, shipsTo: r.shipping_regions },
          page: { photos: r.photos, story: Boolean(r.story) },
          agreement:
            signed && s.agreement
              ? {
                  version: signed.version,
                  on: day(signed.signed_at),
                  name: signed.signed_name,
                  title: signed.signed_title,
                  isNewest: s.newest === null || s.newest.version === signed.version,
                }
              : null,
          bank: {
            connected: s.bank.canBePaid,
            begun: s.bank.accountId !== null,
            last4: r.bank_last4,
            days: s.market.bankDays,
            firstOrderOn: s.firstOrderAt && day(s.firstOrderAt),
          },
          details: details
            ? {
                askedOn: day(details.asked_at),
                answeredOn: details.answered_at ? day(details.answered_at) : null,
              }
            : null,
          team,
          month: {
            orders: r.orders,
            onTimeBps: r.due > 0 ? Math.round((r.kept / r.due) * 10_000) : null,
            problems: r.problems,
          },
          openOrders: r.open_orders,
          plan,
          /** Something cheaper that we gave it before it opens. */
          given:
            given && s.agreement
              ? {
                  name: planName(pricing.plans.find((p) => p.id === given.feePlanId)?.family ?? ""),
                  from: day(given.startsAt),
                  until: given.endsAt ? addDays(day(given.endsAt), -1) : null,
                }
              : null,
          plans: [...new Set(names.map((n) => n.family))].map((family) => {
            const p = versionOn(pricing.plans, family, at);
            return {
              code: family,
              name: planName(family),
              first: rateIn(p, "platform", "first"),
              repeat: rateIn(p, "platform", "repeat"),
              own: rateIn(p, "roastery", "first"),
              /** The first day on which this shop could have it. */
              firstDay: isOpen ? firstDayForPlan(pricing, p, today, today, zone) : today,
            };
          }),
          notice: notice
            ? {
                byUs: notice.by_us,
                because: notice.because ?? notice.feedback,
                givenOn: day(notice.given_at),
                lastOrderOn: plainDate(notice.last_order_on),
                lastPayoutOn: lastPayoutDay(addDays(plainDate(notice.last_order_on), 5), r.report_days),
              }
            : null,
          /** Until then the owner lets us look at its numbers. */
          lookUntil: look?.until_at ?? null,
          history: history.map((h) => ({
            id: String(h.id),
            by: h.name ?? h.actor,
            what: h.action,
            before: h.before as Record<string, unknown> | null,
            after: h.after as Record<string, unknown> | null,
            because: h.because,
            at: h.created_at,
          })),
        };
      }),
  };
}
