import {
  type DisputeFacts,
  disputeCosts,
  disputeNow,
  localTime,
  NotFound,
  type ProblemKind,
  strengthOf,
  whatIsTold,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { DISPUTE_IS_OPEN } from "../open-matters";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase } from "./ours-base";

/** A roast that nobody should drink, and a bank that takes its money back (Web 10.5, 10.25). */
export function stopPages(deps: OursPageDeps) {
  const { clock, secrets } = deps;
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  const txOf = (trx: Scoped) => makeTx(trx, { kind: "system" }, clock, secrets);
  const dispute = async (trx: Scoped, id: string, at: Date) => {
    const d = await trx.selectFrom("bank_dispute").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    const facts: DisputeFacts = await txOf(trx).ourDisputes.facts(id);
    const text = (d.evidence as unknown as { text?: string }).text ?? null;
    return {
      id: d.id,
      number: facts.number,
      reason: d.reason,
      state: disputeNow({
        status: d.status,
        answeredAt: d.answered_at,
        respondBy: d.respond_by,
        costOn: d.cost_on,
      }),
      cents: d.amount_cents,
      at: d.created_at,
      facts,
      strength: strengthOf(facts, at),
      costs: disputeCosts(d.amount_cents),
      answered: d.answered_at && d.answered_by ? { by: d.answered_by, at: d.answered_at, text } : null,
    };
  };
  return {
    // ---- Banks -------------------------------------------------------------------------------------

    disputes: () =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const ids = await rowsOf(
          trx,
          sql<{ id: string }>`select d.id from bank_dispute d
            order by ${DISPUTE_IS_OPEN} desc, case when ${DISPUTE_IS_OPEN} then d.respond_by end nulls last, d.created_at desc limit 60`,
        );
        const disputes = [];
        for (const { id } of ids) disputes.push(await dispute(trx, id, at));
        return { now: at, today: localTime(at, zone).day, timeZone: zone, disputes };
      }),

    // ---- 10.25 A roast that nobody should drink ----------------------------------------------------

    stop: (id: string) =>
      read(async (trx, at) => {
        const s = await trx
          .selectFrom("batch_stop as s")
          .innerJoin("product as p", "p.id", "s.product_id")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .leftJoin("listing as l", "l.roastery_id", "r.id")
          .selectAll("s")
          .select([
            "p.name as coffee",
            "p.slug as coffee_slug",
            "r.slug",
            "r.name",
            "r.timezone",
            "l.phone",
            sql<
              string | null
            >`(select nullif(u.name, '') from roastery_member m join auth_user u on u.id = m.user_id
              where m.roastery_id = r.id and m.role = 'owner' order by m.created_at limit 1)`.as("owner"),
          ])
          .where("s.id", "=", id)
          .executeTakeFirst();
        if (!s) throw new NotFound("stop");
        const reports = await rowsOf(
          trx,
          sql<{
            id: string;
            kind: ProblemKind;
            name: string;
            phone: string | null;
            note: string | null;
            photos: string[];
            at: Date;
            number: string;
            isOpen: boolean;
          }>`
            select x.id, x.reason as kind, coalesce(o.pickup_name, o.ship_to ->> 'recipient', '') as name,
              x.call_phone as phone, x.note, x.photo_keys as photos, x.created_at as at, o.number,
              x.status in ('calling', 'open', 'second_look') as "isOpen"
            from problem_report x join orders o on o.id = x.order_id
            where x.product_id = ${s.product_id} and x.roasted_on = ${s.roasted_on} and x.status <> 'tip_given'
              and x.reason in ('bad_smell_or_mold', 'foreign_object', 'felt_ill', 'burnt_or_stale', 'old_date')
            order by x.created_at`,
        );
        const done = await rowsOf(
          trx,
          sql<{ what: string; who: string | null; by: string; at: Date }>`
            select a.action as what, a.after ->> 'who' as who,
              coalesce((select w.name from our_staff w where w.email = a.actor limit 1), a.actor) as by, a.created_at as at
            from audit_log a where a.target_kind = 'batch' and a.target_id = ${id} order by a.id`,
        );
        const shopDid = await trx
          .selectFrom("batch_stop_step")
          .select(["step", "note", "done_at as at"])
          .where("batch_stop_id", "=", id)
          .orderBy("done_at")
          .execute();
        const sums = await oneOf(
          trx,
          sql<{
            people: number;
            bags: number;
            newBag: number;
            refund: number;
            settled: number;
            back: number;
          }>`
            select count(*)::int as people, coalesce(sum(b.bags), 0) as bags,
              (count(*) filter (where b.choice = 'new_bag'))::int as "newBag",
              (count(*) filter (where b.choice = 'refund'))::int as refund,
              (count(*) filter (where b.choice in ('settled', 'other_roast')))::int as settled,
              coalesce(sum((select sum(f.amount_cents) from refund f where f.order_id = b.order_id
                            and f.reason in ('batch_stopped', 'problem') and f.created_at >= ${s.stopped_at})), 0) as back
            from batch_stop_order b where b.batch_stop_id = ${id}`,
        );
        return {
          id,
          kind: s.kind,
          now: at,
          today: localTime(at, s.timezone).day,
          timeZone: s.timezone,
          shop: { slug: s.slug, name: s.name, phone: s.phone, owner: s.owner },
          coffee: s.coffee,
          coffeeSlug: s.coffee_slug,
          roastedOn: s.roasted_on,
          stoppedBy: s.stopped_by,
          stoppedAt: s.stopped_at,
          ...whatIsTold({ message: s.message, toldAt: s.told_at }),
          toldAt: s.told_at,
          chooseBy: s.choose_by,
          reopenedAt: s.reopened_at,
          closed: s.closed_at && { at: s.closed_at, cause: s.cause ?? "" },
          authorityToldAt: s.authority_told_at,
          reports,
          done,
          shopDid,
          people: sums.people,
          bags: sums.bags,
          chose: {
            newBag: sums.newBag,
            refund: sums.refund,
            settled: sums.settled,
            open: sums.people - sums.newBag - sums.refund - sums.settled,
          },
          refund: sums.back,
        };
      }),
  };
}
