import {
  addDays,
  atLocal,
  type ClaimRecord,
  type ClaimStep,
  DEFAULT_FEE_PLAN_CODE,
  DISAGREE_DAYS,
  type FeePlan,
  feesFrom,
  feesToSign,
  leavesNow,
  localTime,
  lookedAtBy,
  missingToSign,
  NotFound,
  newestOf,
  openingDays,
  type PlainDate,
  paperNow,
  plainDate,
  rateIn,
  stepOfClaim,
  stepsLeft,
  visitTimes,
  weekPaidIn,
  whatIsMissing,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { loadPlanned, loadRhythms } from "../stores/days";
import { mustWorkAt } from "../stores/shops";
import { makeTx } from "../unit";
import type { At, WorkPageDeps } from "./work-base";

/** No shop: only the plans themselves. */
const NOBODY = "00000000-0000-0000-0000-000000000000";

// From a page to a shop (Web group 6): finding it, proving it, the seven steps, the agreement, the bank.

export interface ClaimOnPage {
  readonly claim: ClaimRecord;
  readonly step: ClaimStep;
  readonly callAt: Date | null;
  readonly checkedBy: Date | null;
  readonly answerBy: Date | null;
  readonly note: string | null;
}

export function makeJoiningPages({ database, clock, secrets }: WorkPageDeps) {
  const system = <T>(work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => work(trx, clock.now()));
  const read = <T>(
    at: At,
    role: "manager" | "owner",
    work: (trx: Scoped, now: Date) => Promise<T>,
  ): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, role);
      return asSystem(trx, () => work(trx, clock.now()));
    });

  return {
    /** By name, by street or by website. Pages that have an owner are found too. */
    find: (q: string) =>
      system(async (trx) => {
        const words = q
          .toLowerCase()
          .split(/\s+/)
          .filter((x) => x.length > 0)
          .slice(0, 5);
        if (words.length === 0) return [];
        const { rows } = await sql<{
          slug: string;
          market: string;
          name: string;
          street: string | null;
          city: string | null;
          region: string;
          postal_code: string | null;
          website_url: string | null;
          has_owner: boolean;
        }>`
          select l.slug, m.slug as market, l.name, l.street, l.city, l.region, l.postal_code, l.website_url,
                 shop_of_page(l.id) is not null as has_owner
          from listing l join market m on m.id = l.market_id
          where l.status not in ('draft', 'prepared', 'removed')
            and ${sql.join(
              words.map(
                (word) =>
                  sql`lower(concat_ws(' ', l.name, l.street, l.city, l.website_url)) like ${`%${word.replace(/[\\%_]/g, "\\$&")}%`}`,
              ),
              sql` and `,
            )}
          order by lower(l.name) like ${`${words[0]?.replace(/[\\%_]/g, "\\$&")}%`} desc, l.name
          limit 12`.execute(trx);
        return rows.map((r) => ({
          slug: r.slug,
          market: r.market,
          name: r.name,
          address: addressOf(r),
          website: r.website_url,
          hasOwner: r.has_owner,
        }));
      }),

    /** The standard plan of a city, what its first shops pay, and the card company's part. */
    fees: (marketSlug: string) =>
      system(async (trx) => {
        const market = await trx
          .selectFrom("market")
          .select(["id", "partner_places", "partner_months"])
          .where("slug", "=", marketSlug)
          .where("status", "=", "live")
          .executeTakeFirst();
        if (!market) throw new NotFound("market");
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const { plans } = (await tx.shopping.plans([NOBODY])).get(NOBODY) ?? { plans: [] };
        const ratesOf = (code: string) => {
          // Whoever joins now signs the newest rates, also if they begin in a few weeks.
          const plan = newestOf(plans, code);
          return {
            own: rateIn(plan, "roastery", "first"),
            first: rateIn(plan, "platform", "first"),
            repeat: rateIn(plan, "platform", "repeat"),
          };
        };
        const left = market.partner_places - (await tx.setups.partnersSoFar(market.id));
        return {
          card: await tx.shopping.cardRate(market.id),
          rates: ratesOf(DEFAULT_FEE_PLAN_CODE),
          partner:
            left > 0
              ? {
                  firstBps: ratesOf("partner").first,
                  months: market.partner_months,
                  places: market.partner_places,
                  left,
                }
              : null,
        };
      }),

    claim: (userId: string | null, slug: string) =>
      system(async (trx, now) => {
        const { rows } = await sql<{
          id: string;
          slug: string;
          market: string;
          name: string;
          street: string | null;
          city: string | null;
          region: string;
          postal_code: string | null;
          contact_email: string | null;
          phone: string | null;
          website_url: string | null;
          instagram: string | null;
          hours: unknown;
          timezone: string;
          roastery_id: string | null;
          claimed_at: Date | null;
          claim_owner_days: number;
          claim_protected_days: number;
          member: boolean;
        }>`
          select l.id, l.slug, m.slug as market, l.name, l.street, l.city, l.region, l.postal_code,
                 l.contact_email::text, l.phone, l.website_url, l.instagram, l.hours, m.timezone, r.id as roastery_id,
                 r.claimed_at, m.claim_owner_days, m.claim_protected_days,
                 exists (select 1 from roastery_member x where x.roastery_id = r.id and x.user_id = ${userId}) as member
          from listing l
          join market m on m.id = l.market_id
          left join roastery r on r.id = shop_of_page(l.id)
          where l.slug = ${slug} and l.status not in ('draft', 'prepared', 'removed')`.execute(trx);
        const l = rows[0];
        if (!l) throw new NotFound("listing");
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        let mine: ClaimOnPage | null = null;
        if (userId) {
          // The newest one, also one that was refused: the page says why, and what helps.
          const { rows: found } = await sql<{ id: string }>`
            select id from listing_claim where user_id = ${userId} and listing_id = ${l.id}::uuid
            order by status in ('pending', 'waiting_owner') desc, created_at desc limit 1`.execute(trx);
          if (found[0]) mine = await claimOnPage(trx, await tx.claims.get(found[0].id), now);
        }
        return {
          listing: { slug: l.slug, market: l.market, name: l.name, address: addressOf(l) },
          ownerSince: l.roastery_id && l.claimed_at ? localTime(l.claimed_at, l.timezone).day : null,
          hasOwner: l.roastery_id !== null,
          contact: {
            email: l.contact_email,
            phone: l.phone,
            website: l.website_url,
            instagram: l.instagram,
          },
          opensAt: opensNext(l.hours, now, l.timezone),
          visits: visitTimes(now, l.timezone),
          mine,
          shop: l.member ? l.slug : null,
          protectedDays: l.claim_protected_days,
          ownerDays: l.claim_owner_days,
          timeZone: l.timezone,
        };
      }),

    setup: (at: At) =>
      read(at, "manager", async (trx, now) => {
        const { shopId } = at;
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const s = await tx.setups.get(shopId);
        const day = (moment: Date): PlainDate => localTime(moment, s.timeZone).day;
        const today = day(now);
        const papers = await trx
          .selectFrom("roastery_license")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("kind", "!=", "organic")
          .orderBy("created_at", "desc")
          .limit(6)
          .execute();
        const { rows: facts } = await sql<{
          on_sale: number;
          drafts: number;
          photos: number;
          story: string | null;
          asked: number;
          typed_by: string | null;
          typed_on: string | null;
        }>`
          select (select count(*)::int from product p where p.roastery_id = r.id and p.status = 'published') as on_sale,
                 (select count(*)::int from product p where p.roastery_id = r.id and p.status = 'draft') as drafts,
                 (select count(*)::int from listing_photo f where f.listing_id = l.id) as photos, r.story,
                 t.visited_on::text as typed_on,
                 (select o.name from our_staff o where o.email = t.prepared_by::citext) as typed_by,
                 (select count(*)::int from waitlist q
                  where q.listing_id = coalesce(t.listing_id, l.id) and q.notified_at is null) as asked
          from roastery r join listing l on l.roastery_id = r.id
          left join prepared_shop t on t.roastery_id = r.id and t.finished_at is null
          where r.id = ${shopId}::uuid`.execute(trx);
        const f = facts[0];
        const signed = await trx
          .selectFrom("roastery_agreement")
          .select(["signed_at", "signed_name"])
          .where("roastery_id", "=", shopId)
          .orderBy("signed_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const sent = await trx
          .selectFrom("opening_check")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .orderBy("sent_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const shop = (await loadShops(trx, now, [shopId])).get(shopId);
        const rhythms = await loadRhythms(trx, shopId);
        const planned = shop ? await loadPlanned(trx, shopId, today) : [];
        const opensOn = sent && sent.answer !== "change" ? day(sent.opens_at) : null;
        const [first] = planned.filter((p) => p.orderBy > now && (!opensOn || day(p.orderBy) >= opensOn));
        return {
          setup: s,
          left: stepsLeft({
            legalNameGiven: Boolean(s.legalName),
            addressGiven: Boolean(s.legalAddress),
            taxAccountGiven: Boolean(s.taxAccount) || s.market.taxFiledBy !== "roastery",
            license: papers[0]?.status ?? null,
            coffeesOnSale: f?.on_sale ?? 0,
            roastDays: rhythms.length,
            pickup: s.pickup,
            ships: s.ships,
            hoursGiven: (shop?.hours.length ?? 0) > 0,
            photos: f?.photos ?? 0,
            storyWritten: Boolean(f?.story),
            agreementSigned: signed !== undefined && s.agreement !== null,
            bankReady: s.bank.canBePaid,
          }),
          missing: await whatIsMissing(tx, s, opensOn ?? today),
          papers: papers.map((p) => ({
            kind: p.kind as "retail_food" | "wholesale_food" | "renewal_receipt",
            number: p.number,
            state: paperNow({
              status: p.status,
              until: p.valid_until && plainDate(p.valid_until),
              note: p.decided_note,
              checkedOn: p.decided_at && day(p.decided_at),
              today,
            }),
            sentOn: day(p.created_at),
            fileKey: p.file_key,
          })),
          coffees: { onSale: f?.on_sale ?? 0, drafts: f?.drafts ?? 0 },
          rhythms: rhythms.map((r) => ({ weekday: r.weekday, closes: r.closes })),
          hours: (shop?.hours.length ?? 0) > 0,
          photos: f?.photos ?? 0,
          story: Boolean(f?.story),
          typedBy: f?.typed_on
            ? { name: (f.typed_by ?? "").split(" ")[0] || "One of us", on: plainDate(f.typed_on) }
            : null,
          asked: f?.asked ?? 0,
          signed: signed && s.agreement ? { on: day(signed.signed_at), by: signed.signed_name } : null,
          opening: sent
            ? {
                on: day(sent.opens_at),
                sentAt: sent.sent_at,
                answer: sent.answer,
                whatToChange: sent.what_to_change,
                lookedBy: lookedAtBy(sent.sent_at, s.timeZone),
              }
            : null,
          daysToChoose: openingDays(today),
          firstRoast: first ? { on: first.on, orderBy: first.orderBy } : null,
          roasts: planned.filter((p) => p.orderBy > now).map((p) => ({ on: p.on, orderBy: p.orderBy })),
        };
      }),

    agreement: (at: At) =>
      read(at, "manager", async (trx, now) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const s = await tx.setups.get(at.shopId);
        const newest = await trx
          .selectFrom("agreement_version")
          .selectAll()
          .orderBy("starts_on", "desc")
          .limit(1)
          .executeTakeFirst();
        if (!newest) throw new NotFound("agreement");
        const signed = await trx
          .selectFrom("roastery_agreement")
          .selectAll()
          .where("roastery_id", "=", at.shopId)
          .orderBy("signed_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const { offer, rates, laterFirst } = await feesToSign(tx, s, now);
        const pricing = s.plan ? (await tx.shopping.plans([s.id])).get(s.id) : undefined;
        const fees = pricing ? feesFrom(pricing, now) : null;
        const ratesOf = (plan: FeePlan) => ({
          own: rateIn(plan, "roastery", "first"),
          first: rateIn(plan, "platform", "first"),
          repeat: rateIn(plan, "platform", "repeat"),
        });
        const market = await trx
          .selectFrom("market")
          .select(["partner_places", "report_days"])
          .where("id", "=", s.market.id)
          .executeTakeFirstOrThrow();
        return {
          version: newest.version,
          startsOn: plainDate(newest.starts_on),
          changes: signed && signed.version !== newest.version ? newest.changes : [],
          fileKey: newest.file_key,
          legalName: s.legalName,
          missing: missingToSign(s),
          offer,
          rates,
          laterFirst,
          /** What it pays now, and what changes. null: it does not sell yet. */
          fees: fees && {
            now: ratesOf(fees.now),
            next: fees.next && {
              on: localTime(fees.next.from, s.timeZone).day,
              rates: ratesOf(fees.next.plan),
            },
          },
          partnerPlaces: market.partner_places,
          reportDays: market.report_days,
          disagreeDays: DISAGREE_DAYS,
          signed:
            signed && s.agreement
              ? {
                  version: signed.version,
                  on: localTime(signed.signed_at, s.timeZone).day,
                  name: signed.signed_name,
                  title: signed.signed_title,
                }
              : null,
        };
      }),

    bank: (at: At) =>
      read(at, "owner", async (trx, now) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const s = await tx.setups.get(at.shopId);
        const here = localTime(now, s.timeZone);
        const week = weekPaidIn(here.day);
        // Connected before Wednesday, the money of last week still comes on this Friday.
        const arrives = leavesNow(week.arrives, here) ? addDays(week.arrives, 7) : week.arrives;
        const r = await trx
          .selectFrom("roastery")
          .select("bank_last4")
          .where("id", "=", at.shopId)
          .executeTakeFirst();
        return {
          ready: s.bank.canBePaid,
          isDisputed: await tx.claims.isOpenFor(at.shopId),
          last4: r?.bank_last4 ?? null,
          waiting: await tx.setups.waitingMoney(at.shopId),
          next: { by: addDays(arrives, -3), arrives },
          days: s.market.bankDays,
          pausesOn:
            s.firstOrderAt && !s.bank.canBePaid
              ? addDays(localTime(s.firstOrderAt, s.timeZone).day, s.market.bankDays + 1)
              : null,
        };
      }),
  };

  async function claimOnPage(trx: Scoped, claim: ClaimRecord, now: Date): Promise<ClaimOnPage> {
    const row = await trx
      .selectFrom("listing_claim as c")
      .leftJoin("access_request as q", "q.claim_id", "c.id")
      .select(["c.call_at", "c.decided_note", "q.answer_by"])
      .where("c.id", "=", claim.id)
      .executeTakeFirst();
    const byPerson =
      claim.method === "license" || claim.method === "instagram" || claim.method === "in_person";
    return {
      claim,
      step: stepOfClaim(claim, now),
      callAt: row?.call_at ?? null,
      checkedBy:
        claim.status === "pending" && byPerson
          ? lookedAtBy(claim.createdAt, claim.listing.market.timeZone)
          : null,
      answerBy: row?.answer_by ?? null,
      note: row?.decided_note ?? null,
    };
  }
}

const addressOf = (l: {
  readonly street: string | null;
  readonly city: string | null;
  readonly region: string;
  readonly postal_code: string | null;
}): string | null =>
  l.street
    ? `${l.street}, ${l.city ?? ""}, ${l.region} ${l.postal_code ?? ""}`.replace(/\s+/g, " ").trim()
    : null;

/** "Shop closed right now? Call me tomorrow at 8:00 am." Null: it is open, or we do not know its hours. */
function opensNext(hours: unknown, now: Date, zone: string): Date | null {
  if (!Array.isArray(hours) || hours.length === 0) return null;
  const minutes = (time: unknown) => {
    const [h = 0, m = 0] = String(time).split(":").map(Number);
    return h * 60 + m;
  };
  const here = localTime(now, zone);
  for (let ahead = 0; ahead < 8; ahead++) {
    const day = addDays(here.day, ahead);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    for (const h of hours as { weekday?: number; opens?: string; closes?: string }[]) {
      if (h.weekday !== weekday) continue;
      const [opens, closes] = [minutes(h.opens), minutes(h.closes)];
      if (ahead === 0 && here.minutes >= opens && here.minutes < closes) return null;
      if (ahead > 0 || opens > here.minutes) return atLocal(day, opens, zone);
    }
  }
  return null;
}
