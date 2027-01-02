import { localTime, OUR_TIME_ZONE } from "@eightblocks/core";
import { withLook } from "../actor";
import { noticeHours } from "../cities";
import type { Database } from "../database";
import { looksOf, PLAIN } from "../looks";
import { phoneTopics } from "../phones";

/** So many fit on a few screens. Nobody scrolls back further. */
const SHOWN = 60;

/** What we told somebody lately (App 2.7). */
export const readNotices = (
  db: Database,
  userId: string,
  { now, fileUrl }: { readonly now: Date; readonly fileUrl: (key: string) => string },
) =>
  withLook(db, { kind: "user", userId }, async (trx) => {
    const rows = await trx
      .selectFrom("notice")
      .select(["id", "kind", "title", "body", "opens", "product_id", "created_at"])
      .where("user_id", "=", userId)
      .orderBy("created_at", "desc")
      .orderBy("id")
      .limit(SHOWN)
      .execute();
    const looks = await looksOf(
      trx,
      rows.flatMap((r) => r.product_id ?? []),
    );
    return {
      today: localTime(now, OUR_TIME_ZONE).day,
      timeZone: OUR_TIME_ZONE,
      notices: rows.map((r) => {
        const { color, cut } = (r.product_id ? looks.get(r.product_id) : undefined) ?? PLAIN;
        return {
          id: r.id,
          kind: r.kind,
          title: r.title,
          body: r.body,
          opens: r.opens,
          look: r.product_id ? { color, bag: cut ? fileUrl(cut) : null } : null,
          at: r.created_at.toISOString(),
        };
      }),
    };
  });

/** Which notices somebody wants, and between which hours nothing comes (App 8.17). */
export const readPhoneTopics = (db: Database, userId: string) =>
  withLook(db, { kind: "system" }, async (trx) => {
    const { from, until } = await noticeHours(trx, OUR_TIME_ZONE);
    return { topics: await phoneTopics(trx, userId), quiet: { from: until, until: from } };
  });
