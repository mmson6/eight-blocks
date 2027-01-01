import { withLook } from "../actor";
import type { At, WorkPageDeps } from "./work-base";

// The review for somebody on the team who may see it and nothing else (docs/NUMBERS.md, part 5). They read what was
// written on Monday morning, never the numbers behind it. The database decides who that is.

export function makeNumbersPages({ database }: Pick<WorkPageDeps, "database">) {
  return {
    sharedWeek: (at: At) =>
      withLook(database, at.who, async (trx) => {
        const row = await trx
          .selectFrom("weekly_review as w")
          .innerJoin("roastery as r", "r.id", "w.roastery_id")
          .select(["w.numbers", "w.prepared_at", "r.timezone"])
          .where("w.roastery_id", "=", at.shopId)
          .orderBy("w.week_start", "desc")
          .orderBy("w.edition", "desc")
          .limit(1)
          .executeTakeFirst();
        return row ? { numbers: row.numbers, preparedAt: row.prepared_at, timeZone: row.timezone } : null;
      }),
  };
}
