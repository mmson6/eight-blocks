import { sql } from "kysely";
import { withActor } from "./actor";
import type { Database } from "./database";

export interface Waiting {
  readonly id: number;
  readonly kind: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly attempts: number;
  readonly createdAt: Date;
  /** The word of the request or the job that wrote it. */
  readonly trace: string | null;
}

/** If a service does not answer, again after so many minutes. Then the message is stuck, and we get an alarm. */
export const TRY_AGAIN_AFTER_MINUTES = [1, 5, 30, 120, 720] as const;

const TWICE_A_DAY = 720;
/** Money that somebody is waiting for. It never ends: every twelve hours it is tried again, and the alarm rings each day until it has left. */
export const MONEY_KINDS = ["payout", "refund"] as const;

/** What becomes an email. It waits while one of us has stopped them (Web 10.22). */
export const MAIL_KINDS = [
  "email",
  "week_ready",
  "month_ready",
  "number_missing",
  "order_green",
  "tax_date",
  "cash_low",
  "source_stopped",
] as const;

/** The outbox as a queue. Several workers can take from it at the same time and never get the same row. */
export function makeOutboxQueue(db: Database) {
  const system = { kind: "system" } as const;
  return {
    /** Takes rows that are due. Until they are done they are due again later, so a worker that dies loses nothing. */
    take: (now: Date, most: number): Promise<Waiting[]> =>
      withActor(db, system, async (trx) => {
        const { rows } = await sql<{
          id: number;
          kind: string;
          payload: Record<string, unknown>;
          attempts: number;
          created_at: Date;
          trace: string | null;
        }>`
          update outbox set attempts = attempts + 1, available_at = ${now}::timestamptz + interval '5 minutes'
          where id in (
            select id from outbox
            where delivered_at is null and available_at <= ${now}
              and (attempts <= ${TRY_AGAIN_AFTER_MINUTES.length} or kind = any (${[...MONEY_KINDS]}))
              and (kind <> all (${[...MAIL_KINDS]})
                   or not exists (select 1 from switch where key = 'send_messages' and not enabled))
            order by available_at, id limit ${most} for update skip locked)
          returning id, kind, payload, attempts, created_at, trace`.execute(trx);
        return rows
          .sort((a, b) => a.id - b.id)
          .map((r) => ({
            id: r.id,
            kind: r.kind,
            payload: r.payload,
            attempts: r.attempts,
            createdAt: r.created_at,
            trace: r.trace,
          }));
      }),

    done: (id: number, now: Date): Promise<void> =>
      withActor(db, system, async (trx) => {
        // Some messages carry the address they go to. Once they are out, nobody needs it here.
        await trx
          .updateTable("outbox")
          .set({ delivered_at: now, last_error: null, payload: sql`payload #- '{about,to}'` })
          .where("id", "=", id)
          .execute();
      }),

    /** Not now: quiet hours, or ten minutes in which a tap can be undone. It does not count as a try. */
    later: (id: number, at: Date): Promise<void> =>
      withActor(db, system, async (trx) => {
        await trx
          .updateTable("outbox")
          .set((e) => ({ available_at: at, attempts: e("attempts", "-", 1) }))
          .where("id", "=", id)
          .execute();
      }),

    failed: (message: Waiting, error: string, now: Date): Promise<"again" | "stuck"> =>
      withActor(db, system, async (trx) => {
        const isMoney = (MONEY_KINDS as readonly string[]).includes(message.kind);
        const wait = TRY_AGAIN_AFTER_MINUTES[message.attempts - 1] ?? (isMoney ? TWICE_A_DAY : undefined);
        await trx
          .updateTable("outbox")
          .set({
            last_error: error.slice(0, 500),
            available_at: new Date(now.getTime() + (wait ?? 0) * 60_000),
          })
          .where("id", "=", message.id)
          .execute();
        return message.attempts > TRY_AGAIN_AFTER_MINUTES.length ? "stuck" : "again";
      }),
  };
}

/** Timed work: which jobs are due, and one worker for each at a time. */
export function makeJobBoard(db: Database) {
  const system = { kind: "system" } as const;
  return {
    /** True: it is due, and this worker has it for the next ten minutes. */
    take: (name: string, now: Date): Promise<boolean> =>
      withActor(db, system, async (trx) => {
        const { rows } = await sql<{ name: string }>`
          insert into job (name, due_at, taken_until) values (${name}, ${now}, ${now}::timestamptz + interval '10 minutes')
          on conflict (name) do update set taken_until = excluded.taken_until
          where job.due_at <= ${now} and (job.taken_until is null or job.taken_until < ${now})
          returning name`.execute(trx);
        return rows.length > 0;
      }),
    done: (name: string, now: Date, nextAt: Date, error: string | null): Promise<void> =>
      withActor(db, system, async (trx) => {
        await trx
          .updateTable("job")
          .set((e) => ({
            due_at: nextAt,
            taken_until: null,
            last_error: error,
            failures: error === null ? 0 : e("failures", "+", 1),
            ...(error === null ? { last_run_at: now } : {}),
          }))
          .where("name", "=", name)
          .execute();
      }),
  };
}
