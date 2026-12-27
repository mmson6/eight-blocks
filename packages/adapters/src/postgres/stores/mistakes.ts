import type { OurMistakes } from "@eightblocks/core";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** Under this name a mistake of ours stands in `trouble`, beside the companies that did not answer. */
export const US = "Eight Blocks";
/** Nobody reads more on one page. The rest is still there for the count. */
const MOST = 200;

/** What our own programs could not do (Web 10.30). */
export const mistakeStore = (trx: Scoped): OurMistakes => ({
  note: (m, at) =>
    asSystem(trx, async () => {
      await trx
        .insertInto("mistake")
        .values({
          side: m.side,
          place: m.place,
          said: m.said,
          trace: m.trace,
          device: m.device,
          first_at: at,
          last_at: at,
        })
        .onConflict((c) =>
          c.columns(["side", "place", "said"]).doUpdateSet((e) => ({
            // It was fixed, and here it is again.
            times: e
              .case()
              .when("mistake.fixed_at", "is", null)
              .then(e("mistake.times", "+", 1))
              .else(1)
              .end(),
            first_at: e
              .case()
              .when("mistake.fixed_at", "is", null)
              .then(e.ref("mistake.first_at"))
              .else(at)
              .end(),
            last_at: at,
            trace: m.trace,
            device: m.device,
            fixed_at: null,
          })),
        )
        .execute();
      await trx.insertInto("trouble").values({ what: US, at }).execute();
    }),
  all: () =>
    asSystem(trx, async () => {
      const rows = await trx
        .selectFrom("mistake")
        .selectAll()
        .orderBy((e) => e("fixed_at", "is not", null))
        .orderBy("last_at", "desc")
        .limit(MOST)
        .execute();
      return rows.map((r) => ({
        id: r.id,
        side: r.side,
        place: r.place,
        said: r.said,
        times: r.times,
        firstAt: r.first_at,
        lastAt: r.last_at,
        trace: r.trace,
        device: r.device,
        fixedAt: r.fixed_at,
      }));
    }),
  fix: (id, at) =>
    asSystem(trx, async () => {
      const done = await trx
        .updateTable("mistake")
        .set({ fixed_at: at })
        .where("id", "=", id)
        .where("fixed_at", "is", null)
        .executeTakeFirst();
      return done.numUpdatedRows === 1n;
    }),
});
