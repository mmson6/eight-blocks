import {
  type AlertTopic,
  addDays,
  DETAILS_ANSWER_DAYS,
  hearsAtFirst,
  leavingDates,
  licenseOf,
  localTime,
  mayHear,
  NotFound,
  type PlainDate,
  plainDate,
  type TeamRole,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { mustWorkAt } from "../stores/shops";
import { makeTx } from "../unit";
import type { At, WorkPageDeps } from "./work-base";

// The team, what each of them hears, and the pages of leaving and of the yearly question (Web 9.4, 9.6, 9.7, 9.9, 6.22).

const TOPICS: readonly AlertTopic[] = [
  "new_order_each",
  "new_orders_daily",
  "browser_sound",
  "pickup_waiting",
  "problem",
  "monday_review",
  "order_green",
  "bank_low",
  "batch_loss",
  "tax_date",
  "regular_quiet",
  "green_price",
  "season_dates",
];

export function makeTeamPages({ database, clock, secrets }: WorkPageDeps) {
  const read = <T>(
    at: At,
    role: "member" | "manager" | "owner",
    work: (trx: Scoped, now: Date, zone: string) => Promise<T>,
  ): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, role);
      return asSystem(trx, async () => {
        const shop = await trx
          .selectFrom("roastery")
          .select("timezone")
          .where("id", "=", at.shopId)
          .executeTakeFirst();
        if (!shop) throw new NotFound("roastery");
        return work(trx, clock.now(), shop.timezone);
      });
    });
  const me = (at: At): string => (at.who.kind === "user" ? at.who.userId : "");

  return {
    team: (at: At) =>
      read(at, "member", async (trx, now, zone) => {
        const { shopId } = at;
        const owner = at.role === "owner";
        const day = (moment: Date): PlainDate => localTime(moment, zone).day;
        const people = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select([
            "u.id",
            "u.name",
            "u.email",
            "m.role",
            "m.created_at",
            "m.sees_review",
            "m.answers_customers",
          ])
          .where("m.roastery_id", "=", shopId)
          .where("m.role", "!=", "device")
          .$if(!owner, (q) => q.where("m.user_id", "=", me(at)))
          .orderBy(sql`case m.role when 'owner' then 0 when 'manager' then 1 when 'staff' then 2 else 3 end`)
          .orderBy("m.created_at")
          .execute();
        const alerts = await trx
          .selectFrom("roastery_alert")
          .select(["topic", "enabled"])
          .where("roastery_id", "=", shopId)
          .where("user_id", "=", me(at))
          .execute();
        const invites = owner
          ? await trx
              .selectFrom("staff_invite")
              .select(["id", "email", "role", "created_at", "expires_at"])
              .where("roastery_id", "=", shopId)
              .where("accepted_at", "is", null)
              .where("taken_back_at", "is", null)
              .orderBy("created_at")
              .execute()
          : [];
        const requests = owner
          ? await trx
              .selectFrom("access_request")
              .select(["id", "person_name", "says", "answer_by"])
              .where("roastery_id", "=", shopId)
              .where("answer", "is", null)
              .where("answer_by", ">", now)
              .orderBy("created_at")
              .execute()
          : [];
        const handOver = owner
          ? await trx
              .selectFrom("ownership_transfer")
              .select(["to_email", "confirmed_at", "expires_at", "from_user"])
              .where("roastery_id", "=", shopId)
              .where("accepted_at", "is", null)
              .where("cancelled_at", "is", null)
              .where("expires_at", ">", now)
              .executeTakeFirst()
          : undefined;
        const notice = await trx
          .selectFrom("roastery_notice")
          .select("last_order_on")
          .where("roastery_id", "=", shopId)
          .where("withdrawn_at", "is", null)
          .executeTakeFirst();
        const asked = await trx
          .selectFrom("details_check")
          .select("year")
          .where("roastery_id", "=", shopId)
          .where("answered_at", "is", null)
          .executeTakeFirst();
        return {
          people: people.map((p) => ({
            id: p.id,
            name: p.name,
            email: p.email,
            role: p.role as TeamRole,
            since: day(p.created_at),
            seesReview: p.sees_review,
            answersCustomers: p.answers_customers,
            me: p.id === me(at),
          })),
          alerts: Object.fromEntries(
            TOPICS.filter((t) => mayHear(t, at.role)).map((t) => [
              t,
              alerts.find((a) => a.topic === t)?.enabled ?? hearsAtFirst(t, at.role),
            ]),
          ) as Partial<Record<AlertTopic, boolean>>,
          invites: invites.map((i) => ({
            id: i.id,
            email: i.email,
            role: i.role as TeamRole,
            sentOn: day(i.created_at),
            until: day(i.expires_at),
          })),
          requests: requests.map((r) => ({
            id: r.id,
            name: r.person_name,
            says: r.says,
            answerBy: r.answer_by,
          })),
          handOver: handOver
            ? {
                to: handOver.to_email,
                confirmed: handOver.confirmed_at !== null,
                until: day(handOver.expires_at),
                mine: handOver.from_user === me(at),
              }
            : null,
          leavesOn: notice ? plainDate(notice.last_order_on) : null,
          stillRight: asked !== undefined && at.role !== "staff" && at.role !== "accountant",
        };
      }),

    request: (at: At, id: string) =>
      read(at, "owner", async (trx) => {
        const r = await trx
          .selectFrom("access_request")
          .selectAll()
          .where("id", "=", id)
          .where("roastery_id", "=", at.shopId)
          .executeTakeFirst();
        if (!r) throw new NotFound("request");
        return {
          id: r.id,
          name: r.person_name,
          email: r.email,
          says: r.says,
          askedAt: r.created_at,
          answerBy: r.answer_by,
          answer: r.answer,
        };
      }),

    leaving: (at: At) =>
      read(at, "owner", async (trx, now, zone) => {
        const { shopId } = at;
        const n = await trx
          .selectFrom("roastery_notice")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .where("withdrawn_at", "is", null)
          .executeTakeFirst();
        const market = await trx
          .selectFrom("market as m")
          .innerJoin("roastery as r", "r.market_id", "m.id")
          .select(["m.report_days", "r.status"])
          .where("r.id", "=", shopId)
          .executeTakeFirstOrThrow();
        const given = n ? localTime(n.given_at, zone).day : localTime(now, zone).day;
        const named = n ? plainDate(n.last_order_on) : null;
        const { lastOrderOn } = leavingDates(given, null, market.report_days, named);
        // The first pickup of the last roast that somebody could still order from.
        const { rows } = await sql<{ out: Date | null }>`
          select min(greatest(x.pickup_from, x.boxes_leave_at)) as out from roast x
          where x.roastery_id = ${shopId}::uuid and x.status <> 'cancelled'
            and (x.cutoff_at at time zone ${zone})::date >= ${lastOrderOn}::date`.execute(trx);
        const out = rows[0]?.out ? localTime(rows[0].out, zone).day : null;
        return {
          givenOn: n ? given : null,
          fromUs: n?.by_us ? (n.because ?? "") : null,
          ...leavingDates(given, out, market.report_days, named),
          removePage: n?.remove_listing ?? false,
          isDone: market.status === "offboarded",
        };
      }),

    details: (at: At) =>
      read(at, "manager", async (trx, now, zone) => {
        const { shopId } = at;
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const s = await tx.setups.get(shopId);
        const row = await trx
          .selectFrom("details_check")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .orderBy("year", "desc")
          .limit(1)
          .executeTakeFirst();
        const listing = await trx
          .selectFrom("listing as l")
          .innerJoin("roastery as r", "r.id", "l.roastery_id")
          .leftJoin("auth_user as u", (j) => j.on("u.id", "=", row?.answered_by ?? ""))
          .select(["l.street", "l.city", "l.region", "l.postal_code", "r.bank_last4", "u.name"])
          .where("r.id", "=", shopId)
          .executeTakeFirstOrThrow();
        const day = (moment: Date): PlainDate => localTime(moment, zone).day;
        const license = licenseOf(s.papers);
        const asked = row && !row.answered_at ? (row.asked_again_at ?? row.asked_at) : null;
        return {
          year: row?.year ?? Number(localTime(now, zone).day.slice(0, 4)),
          legalName: s.legalName,
          address: listing.street
            ? `${listing.street}, ${listing.city ?? ""}, ${listing.region} ${listing.postal_code ?? ""}`.trim()
            : null,
          phone: s.phone,
          email: await tx.setups.ownerEmail(shopId),
          bankLast4: listing.bank_last4,
          license: license.approved ? { until: license.validUntil } : null,
          open:
            row && asked
              ? {
                  answerBy: addDays(day(asked), DETAILS_ANSWER_DAYS),
                  holdsFrom: addDays(day(asked), (row.asked_again_at ? 1 : 2) * DETAILS_ANSWER_DAYS + 1),
                }
              : null,
          answered: row?.answered_at ? { on: day(row.answered_at), by: listing.name ?? "" } : null,
        };
      }),
  };
}
