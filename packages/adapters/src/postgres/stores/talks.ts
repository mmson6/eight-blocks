import { NotFound, type Talks, type UploadKind, type Uploads, type Who } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import { talksNow } from "../talk-now";

export function talkStore(trx: Scoped, now: () => Date): Talks {
  return {
    start: (o) =>
      asSystem(trx, async () => {
        const order = o.orderId
          ? await trx
              .selectFrom("orders as o")
              .innerJoin("checkout as c", "c.id", "o.checkout_id")
              .leftJoin("customer as k", "k.id", "c.customer_id")
              .select(["c.user_id as userId", "k.email"])
              .where("o.id", "=", o.orderId)
              .executeTakeFirstOrThrow()
          : null;
        const person = order ?? o.person;
        return trx
          .insertInto("support_thread")
          .values({
            user_id: person?.userId ?? null,
            email: person?.userId ? null : (person?.email ?? null),
            order_id: o.orderId,
            roastery_id: o.roasteryId,
            about: o.about,
            problem_report_id: o.reportId,
            created_at: o.at,
            last_line_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
      }),

    async get(id) {
      const seen = await trx
        .selectFrom("support_thread")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!seen) throw new NotFound("conversation");
      return asSystem(trx, async () => {
        const t = await trx
          .selectFrom("support_thread")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        return {
          id: t.id,
          orderId: t.order_id,
          roasteryId: t.roastery_id,
          person: { userId: t.user_id, email: t.email },
          about: t.about,
          state: (await talksNow(trx, [id], now()))(id),
          solvedAt: t.solved_at,
        };
      });
    },

    ofReport: (reportId) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("support_thread")
          .select("id")
          .where("problem_report_id", "=", reportId)
          .executeTakeFirst();
        return t ?? null;
      }),

    openOf: (orderId, with_) =>
      asSystem(trx, async () => {
        const t = await trx
          .selectFrom("support_thread")
          .select(["id", "about"])
          .where("order_id", "=", orderId)
          .where("roastery_id", with_ === "shop" ? "is not" : "is", null)
          .$if(with_ === "us", (q) => q.where("status", "!=", "closed"))
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return t ?? null;
      }),

    say: (id, line) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("support_message")
          .values({
            thread_id: id,
            author: line.author,
            author_id: line.authorId,
            body: line.body,
            created_at: line.at,
          })
          .execute();
        await trx
          .updateTable("support_thread")
          .set({ last_line_at: sql`greatest(last_line_at, ${line.at})` })
          .where("id", "=", id)
          .execute();
      }),

    set: (id, c) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("support_thread")
          .set({
            status: c.status,
            solved_at: c.solvedAt,
            was_all_right: c.wasAllRight,
          })
          .where("id", "=", id)
          .execute();
      }),
  };
}

/** A user, or the payment that a guest opened. */
const senderOf = (who: Who): string =>
  who.kind === "user" ? who.userId : who.kind === "guest" ? `checkout:${who.checkoutId}` : who.kind;

export function uploadStore(trx: Scoped, who: Who): Uploads {
  return {
    add: (o) =>
      asSystem(trx, () =>
        trx
          .insertInto("upload")
          .values({
            key: o.key,
            kind: o.kind,
            sent_by: senderOf(who),
            roastery_id: o.roasteryId,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

    use: (ids: readonly string[], kind: UploadKind, at: Date) =>
      asSystem(trx, async () => {
        if (ids.length === 0) return [];
        const rows = await trx
          .updateTable("upload")
          .set({ used_at: at })
          .where("id", "in", [...ids])
          .where("kind", "=", kind)
          .where("sent_by", "=", senderOf(who))
          .returning(["id", "key"])
          .execute();
        if (rows.length !== new Set(ids).size) throw new NotFound("picture");
        return ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => r.key));
      }),

    unused: (before) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("upload")
          .select("key")
          .where("used_at", "is", null)
          .where("created_at", "<", before)
          .limit(500)
          .execute();
        return rows.map((r) => r.key);
      }),

    forget: (keys) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("upload")
          .where("key", "in", [...keys])
          .where("used_at", "is", null)
          .execute();
      }),
  };
}
