import { type LogKind, localTime, OUR_TIME_ZONE, type OurSwitch } from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { makeTx } from "../unit";
import type { OursPageDeps } from "./ours-day";

// Our own people, what each of us changed, and the switches for a bad day (Web 10.17, 10.22).

const LINES = 40;

/** What a line of the log is about, by the name it has today. Whoever is deleted has none any more. */
const NAMES: Partial<Record<LogKind, (ids: readonly string[]) => ReturnType<typeof sql<Named>>>> = {
  roastery: (ids) => sql`select slug as id, name from roastery where slug = any(${[...ids]})`,
  listing: (ids) => sql`select slug as id, name from listing where slug = any(${[...ids]})`,
  customer: (ids) => sql`
    select id, coalesce(nullif(name, ''), email) as name from auth_user where id = any(${[...ids]})`,
  plan: (ids) => sql`
    select distinct on (family) family as id, name from fee_plan where family = any(${[...ids]}) order by family, created_at`,
  market: (ids) => sql`select slug as id, name from market where slug = any(${[...ids]})`,
  staff: (ids) => sql`select email::text as id, name from our_staff where email::text = any(${[...ids]})`,
  batch: (ids) => sql`
    select b.id::text as id, r.name from batch_stop b join roastery r on r.id = b.roastery_id where b.id::text = any(${[...ids]})`,
  dispute: (ids) => sql`
    select d.id::text as id, (select regexp_replace(min(o.number), '-[A-Z]+$', '') from orders o
                              where o.checkout_id = d.checkout_id) as name
    from bank_dispute d where d.id::text = any(${[...ids]})`,
};
interface Named {
  readonly id: string;
  readonly name: string | null;
}

export interface LogRead {
  readonly id: string;
  readonly by: string;
  readonly what: string;
  readonly about: { readonly kind: string; readonly id: string; readonly name: string | null };
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown> | null;
  readonly because: string | null;
  readonly at: Date;
}

export function makeOursHousePages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));

  const today = () => ({ today: localTime(clock.now(), OUR_TIME_ZONE).day, timeZone: OUR_TIME_ZONE });

  return {
    // ---- 10.17 Staff and log --------------------------------------------------------------------------------------

    staff: () => read((trx) => makeTx(trx, { kind: "system" }, clock, secrets).ourStaff.all()),

    /** Forty lines, the newest first. `before` is the last one that somebody has seen. */
    log: (o: { readonly before?: string | undefined; readonly by?: string | undefined }) =>
      read(async (trx) => {
        let query = trx
          .selectFrom("audit_log as a")
          .leftJoin("our_staff as s", "s.email", "a.actor")
          .select([
            "a.id",
            "a.actor",
            "s.name",
            "a.action",
            "a.target_kind",
            "a.target_id",
            "a.before",
            "a.after",
            "a.because",
            "a.created_at",
          ])
          .orderBy("a.id", "desc")
          .limit(LINES + 1);
        if (o.before) query = query.where("a.id", "<", Number(o.before));
        if (o.by) query = query.where("a.actor", "=", o.by);
        const rows = await query.execute();
        const shown = rows.slice(0, LINES);
        const names = new Map<string, string | null>();
        for (const kind of new Set(shown.map((r) => r.target_kind))) {
          const find = NAMES[kind as LogKind];
          if (!find) continue;
          const ids = [...new Set(shown.filter((r) => r.target_kind === kind).map((r) => r.target_id))];
          for (const n of (await find(ids).execute(trx)).rows) names.set(`${kind} ${n.id}`, n.name);
        }
        return {
          ...today(),
          lines: shown.map(
            (r): LogRead => ({
              id: String(r.id),
              by: r.name ?? r.actor,
              what: r.action,
              about: {
                kind: r.target_kind,
                id: r.target_id,
                name: names.get(`${r.target_kind} ${r.target_id}`) ?? null,
              },
              before: r.before as Record<string, unknown> | null,
              after: r.after as Record<string, unknown> | null,
              because: r.because,
              at: r.created_at,
            }),
          ),
          next: rows.length > LINES ? String(shown.at(-1)?.id) : null,
        };
      }),

    // ---- 10.22 Switches --------------------------------------------------------------------------------------------

    switches: () =>
      read(async (trx) => {
        const rows = await trx
          .selectFrom("switch as w")
          .leftJoin("our_staff as s", "s.email", "w.changed_by")
          .select(["w.key", "w.enabled", "w.value", "w.changed_by", "w.changed_at", "s.name"])
          .execute();
        const { rows: reasons } = await sql<{ key: string; because: string | null }>`
          select distinct on (target_id) target_id as key, because from audit_log
          where target_kind = 'switch' order by target_id, id desc`.execute(trx);
        const get = (key: string) => rows.find((r) => r.key === key);
        const state = (key: OurSwitch) => {
          const row = get(key);
          const isOn = row?.enabled !== false;
          return {
            key,
            isOn,
            // Who turned it off, when and why. The books have no name.
            off: isOn
              ? null
              : {
                  at: row?.changed_at ?? null,
                  by: row?.name ?? row?.changed_by ?? null,
                  because: reasons.find((r) => r.key === key)?.because ?? null,
                },
          };
        };
        const { rows: open } = await sql<{ n: number }>`
          select count(*)::int as n from stripe_day where settled_at is null and differences <> '[]'::jsonb`.execute(
          trx,
        );
        const { rows: waiting } = await sql<{ n: number }>`
          select count(*)::int as n from outbox where kind = 'email' and delivered_at is null`.execute(trx);
        return {
          ...today(),
          switches: (
            [
              "take_orders",
              "take_payments",
              "send_payouts",
              "send_messages",
              "first_order_discount",
            ] as const satisfies readonly OurSwitch[]
          ).map(state),
          /** Days on which our books and the payment company differ, and nobody knows why yet. */
          booksDiffer: open[0]?.n ?? 0,
          emailsWait: waiting[0]?.n ?? 0,
          oldestApp: get("min_app_version")?.value ?? "1.0",
          oldestRoasterApp: get("min_roaster_app_version")?.value ?? "1.0",
          banner: get("banner")?.enabled ? (get("banner")?.value ?? null) : null,
        };
      }),
  };
}
