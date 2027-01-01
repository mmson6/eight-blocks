import {
  type Database,
  isDatabaseAway,
  MONEY_KINDS,
  makeTx,
  US,
  withActor,
  withLook,
} from "@eightblocks/adapters";
import {
  BROWSERS_BEFORE_WE_HEAR,
  type Clock,
  HelperSilent,
  MAIL_HEALTH_DAYS,
  MISTAKES_THAT_RING,
  type Mistake,
  type makeOurMistakes,
  type Secrets,
  saidBy,
  tooManyCameBack,
  type WalletCards,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { JobSpec } from "./worker";

// What wakes us up when the machine itself is ill (docs/JOBS_AND_MESSAGES.md, part 4). It looks at the queue, at the
// jobs, at how often a company that we lean on was silent, and at the mistakes of our own programs.

export interface WatchDeps {
  readonly database: Database;
  readonly clock: Clock;
}

const system = { kind: "system" } as const;
const MINUTE = 60_000;

/** More than so many silences of one company in ten minutes. */
const SILENCES = 3;
/** An email that is due waits at most so long. */
const EMAIL_MINUTES = 15;

/** A company did not answer, and that is why something stopped. */
export const silenceIn = (error: unknown): HelperSilent | null => {
  const why = error instanceof HelperSilent ? error : error instanceof Error ? error.cause : null;
  return why instanceof HelperSilent ? why : null;
};

/** Writes down that a company did not answer. Never makes the failure itself worse. */
export const makeNoteSilence =
  ({ database, clock }: WatchDeps) =>
  async (error: unknown): Promise<void> => {
    const silent = silenceIn(error);
    if (!silent) return;
    const at = clock.now();
    try {
      if (silent.until) {
        // It works, and our plan is used up. That is not silence, and we hear of it once a day.
        const { helper, until } = silent;
        const day = at.toISOString().slice(0, 10);
        await tellOnce(database, at, {
          key: `plan_used_up:${helper}:${day}`,
          about: { what: "plan_used_up", helper, until: until.toISOString() },
        });
        return;
      }
      await withActor(database, system, (trx) =>
        trx.insertInto("trouble").values({ what: silent.helper, at }).execute(),
      );
    } catch {
      // The database is ill, too. Then the site does not answer from outside, and that alarm rings.
    }
  };

/** Writes down that a program of ours stopped where it should not (Web 10.30). Never makes the failure itself worse. */
export const makeNoteMistake =
  ({ ourMistakes }: { readonly ourMistakes: Pick<ReturnType<typeof makeOurMistakes>, "note"> }) =>
  async (
    where: Pick<Mistake, "side" | "place"> & { readonly trace: string },
    error: unknown,
  ): Promise<void> => {
    if (silenceIn(error) || isDatabaseAway(error)) return;
    try {
      await ourMistakes.note({ ...where, said: saidBy(error), device: null });
    } catch {
      // The database is ill, too: see above.
    }
  };

/** The watch itself ran in the last quarter of an hour. */
export const makeWorkerRuns =
  ({ database, clock }: WatchDeps) =>
  async (): Promise<boolean> => {
    const row = await withLook(database, system, (trx) =>
      trx.selectFrom("job").select("last_run_at").where("name", "=", "are_we_well").executeTakeFirst(),
    );
    return Boolean(row?.last_run_at && clock.now().getTime() - row.last_run_at.getTime() < 15 * MINUTE);
  };

interface Trouble {
  readonly key: string;
  readonly about: Readonly<Record<string, string>>;
}

/** One alarm for one key, however often it is found. True: this was the first time. */
const tellOnce = (database: Database, now: Date, { key, about }: Trouble): Promise<boolean> =>
  withActor(database, system, async (trx) => {
    const first = await trx
      .insertInto("idempotency_key")
      .values({ key, actor: "system", request_hash: "", created_at: now })
      .onConflict((c) => c.doNothing())
      .executeTakeFirst();
    if (first.numInsertedOrUpdatedRows !== 1n) return false;
    await trx
      .insertInto("outbox")
      .values({ kind: "alarm", payload: JSON.stringify({ about }), available_at: now, created_at: now })
      .execute();
    return true;
  });

/** So many days before Apple stops believing our cards for the wallet. */
const WALLET_WARNINGS = [30, 7] as const;

export function makeWatch({
  database,
  clock,
  secrets,
  walletCards,
}: WatchDeps & { readonly secrets: Secrets; readonly walletCards: Pick<WalletCards, "appleUntil"> }) {
  const at = () => clock.now();
  const hour = (d: Date) => d.toISOString().slice(0, 13);

  /** A job is silent for twice its usual time, or fails again and again. */
  async function silentJobs(jobs: readonly JobSpec[], now: Date): Promise<Trouble[]> {
    const rows = await withLook(database, system, (trx) =>
      trx.selectFrom("job").select(["name", "due_at", "last_run_at", "failures"]).execute(),
    );
    return jobs.flatMap((job) => {
      const row = rows.find((r) => r.name === job.name);
      // It has never run: the worker has only just started.
      if (!row) return [];
      const from = row.last_run_at ?? row.due_at;
      const usual = job.next(from).getTime() - from.getTime();
      const silent = now.getTime() - from.getTime() > 2 * usual + 10 * MINUTE;
      return silent || row.failures >= SILENCES
        ? [
            {
              key: `silent_job:${job.name}:${now.toISOString().slice(0, 10)}`,
              about: { what: "silent_job", job: job.name },
            },
          ]
        : [];
    });
  }

  async function queue(now: Date): Promise<Trouble[]> {
    const { rows } = await withLook(database, system, (trx) =>
      sql<{ id: string; kind: string; stuck: boolean; email: boolean; money: boolean }>`
        select id::text, kind, attempts > 5 and (available_at <= ${now} or kind = any (${[...MONEY_KINDS]})) as stuck,
               kind = any (${[...MONEY_KINDS]}) as money,
               kind = 'email' and attempts <= 5 as email
        from outbox
        where delivered_at is null and kind <> 'alarm'
          and ((attempts > 5 and (available_at <= ${now} or kind = any (${[...MONEY_KINDS]})))
            or (kind = 'email' and attempts <= 1 and available_at < ${new Date(now.getTime() - EMAIL_MINUTES * MINUTE)}
                and not exists (select 1 from switch where key = 'send_messages' and not enabled)))
        order by id limit 200`.execute(trx),
    );
    const late = rows.filter((r) => r.email && !r.stuck);
    return [
      ...rows
        .filter((r) => r.stuck)
        .map((r) => {
          const about = { what: "stuck", id: r.id, kind: r.kind };
          const day = hour(now).slice(0, 10);
          return r.money
            ? { key: `stuck:${r.id}:${day}`, about: { ...about, what: "money_stuck", day } }
            : { key: `stuck:${r.id}`, about };
        }),
      ...(late.length > 0
        ? [
            {
              key: `emails_wait:${hour(now)}`,
              about: { what: "emails_wait", many: String(late.length), hour: hour(now) },
            },
          ]
        : []),
    ];
  }

  async function silences(now: Date): Promise<Trouble[]> {
    const rows = await withLook(database, system, (trx) =>
      trx
        .selectFrom("trouble")
        .select((e) => ["what", e.fn.countAll<number>().as("n")])
        .where("at", ">", new Date(now.getTime() - 10 * MINUTE))
        .where("what", "!=", US)
        .groupBy("what")
        .execute(),
    );
    return rows
      .filter((r) => Number(r.n) > SILENCES)
      .map((r) => ({
        key: `helper_silent:${r.what}:${hour(now)}`,
        about: { what: "helper_silent", helper: r.what, hour: hour(now) },
      }));
  }

  /** Each mistake of ours once, and once more when it comes back after somebody called it fixed. Many at once ring. */
  async function mistakes(now: Date): Promise<Trouble[]> {
    const { rows, many } = await withLook(database, system, async (trx) => ({
      rows: await trx
        .selectFrom("mistake")
        .select(["id", "first_at"])
        .where("fixed_at", "is", null)
        .where((e) =>
          e.or([e("side", "not in", ["browser", "app"]), e("times", ">=", BROWSERS_BEFORE_WE_HEAR)]),
        )
        .orderBy("first_at")
        .execute(),
      many: await trx
        .selectFrom("trouble")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("what", "=", US)
        .where("at", ">", new Date(now.getTime() - 10 * MINUTE))
        .executeTakeFirst(),
    }));
    const n = Number(many?.n ?? 0);
    return [
      ...rows.map((r) => ({
        key: `mistake:${r.id}:${r.first_at.toISOString()}`,
        about: { what: "mistake", id: r.id, since: r.first_at.toISOString() },
      })),
      ...(n > MISTAKES_THAT_RING
        ? [
            {
              key: `mistakes_often:${hour(now)}`,
              about: { what: "mistakes_often", many: String(n), hour: hour(now) },
            },
          ]
        : []),
    ];
  }

  /** Resend stops an account that writes to many addresses that do not exist, and then nobody gets a receipt or a code. */
  async function letters(now: Date): Promise<Trouble[]> {
    const health = await withLook(database, system, (trx) =>
      makeTx(trx, system, clock, secrets).telling.howMailGoes(
        new Date(now.getTime() - MAIL_HEALTH_DAYS * 24 * 60 * MINUTE),
      ),
    );
    return tooManyCameBack(health)
      ? [
          {
            key: `mail_comes_back:${now.toISOString().slice(0, 10)}`,
            about: { what: "mail_comes_back", sent: String(health.sent), bounced: String(health.bounced) },
          },
        ]
      : [];
  }

  /** Without a new certificate no card changes anymore, and nobody can take one. Nothing else would tell us before (decision 0042). */
  function wallet(now: Date): Trouble[] {
    const until = walletCards.appleUntil;
    if (!until) return [];
    const left = Math.floor((until.getTime() - now.getTime()) / (24 * 60 * MINUTE));
    const passed = WALLET_WARNINGS.filter((days) => left < days).at(-1);
    const day = until.toISOString().slice(0, 10);
    return passed === undefined
      ? []
      : [
          {
            key: `wallet_ends:${day}:${passed}`,
            about: { what: "wallet_ends", day, soon: passed === 7 ? "yes" : "no" },
          },
        ];
  }

  return async (jobs: readonly JobSpec[]): Promise<number> => {
    const now = at();
    const found = [
      ...(await silentJobs(jobs, now)),
      ...(await queue(now)),
      ...(await silences(now)),
      ...(await mistakes(now)),
      ...(await letters(now)),
      ...wallet(now),
    ];
    let told = 0;
    for (const t of found) told += (await tellOnce(database, now, t)) ? 1 : 0;
    return told;
  };
}
