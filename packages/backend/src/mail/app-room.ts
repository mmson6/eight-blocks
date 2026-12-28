import { type Database, phonesFor, withActor } from "@eightblocks/adapters";
import type { NoticeSender, PhoneTopic } from "@eightblocks/core";
import { type NoticeWords, shorten } from "@eightblocks/words";
import { sql } from "kysely";

/** What the app shows of a message: in its list of notices (App 2.7), and on the lock screen of whoever wants it there (App 0.8). */
export interface ForTheApp {
  readonly userId: string;
  readonly words: NoticeWords;
  /** The address of its page, as on the website. */
  readonly opens: string;
  /** Its bag stands beside it. */
  readonly productId?: string | null;
  /** Null: it stands in the list, and no phone lights up. */
  readonly topic: PhoneTopic | null;
  /** Notices about the same order lie on one pile. */
  readonly pile?: string;
  /** Day and night, and through a silence: "Please do not drink this one". */
  readonly urgent?: true;
  /** Whoever sees it on the phone does not get the email, too. Only for what we send because it may interest them. */
  readonly insteadOfEmail?: true;
  /** After this moment it helps nobody any more. */
  readonly until?: Date | null;
}

/** A phone that was off for longer does not show it any more. The list still has it. */
const GOOD_FOR_HOURS = 24;
/** Four lines on a lock screen. The database takes no more, either (`notice`). */
const LONGEST = { title: 120, body: 300 } as const;

export type TellApp = (o: {
  readonly app: ForTheApp;
  /** Which message it is. */
  readonly name: string;
  readonly key: string;
  readonly to: string;
  readonly orderId: string | null;
  readonly isNight: boolean;
  readonly now: Date;
}) => Promise<boolean>;

/** Keeps it for the list, and shows it on every phone of this person that wants it. True: at least one has it. */
export function makeTellApp({
  database,
  notices,
}: {
  readonly database: Database;
  readonly notices: NoticeSender;
}): TellApp {
  const system = { kind: "system" } as const;
  return async ({ app, name, key, to, orderId, isNight, now }) => {
    const { userId, topic } = app;
    const words = {
      title: shorten(app.words.title, LONGEST.title),
      body: shorten(app.words.body, LONGEST.body),
    };
    const phoneKey = `phone:${key}`;
    const before = await withActor(database, system, async (trx) => {
      // Whoever has deleted their account in this minute gets none.
      await sql`
        insert into notice (user_id, key, kind, title, body, opens, product_id, created_at)
        select u.id, ${key}, ${name}, ${words.title}, ${words.body}, ${app.opens},
               (select p.id from product p where p.id = ${app.productId ?? null}::uuid), ${now}
        from auth_user u where u.id = ${userId}
        on conflict (user_id, key) do nothing`.execute(trx);
      if (topic === null || (isNight && !app.urgent)) return { phones: [], shown: false };
      const sent = await trx
        .selectFrom("message_sent")
        .select("id")
        .where("dedupe_key", "=", phoneKey)
        .where("recipient", "=", to)
        .executeTakeFirst();
      return sent
        ? { phones: [], shown: true }
        : { phones: await phonesFor(trx, userId, topic), shown: false };
    });
    if (topic === null || before.phones.length === 0) return before.shown;

    let shown: { readonly id: string | null } | null = null;
    for (const phone of before.phones) {
      if (!notices.ready[phone.platform]) continue;
      const result = await notices.send(
        phone,
        {
          ...words,
          kind: name,
          topic,
          opens: app.opens,
          pile: app.pile ?? name,
          urgent: app.urgent ?? false,
          until: app.until ?? new Date(now.getTime() + GOOD_FOR_HOURS * 3_600_000),
        },
        key,
      );
      if (result === "gone") {
        await withActor(database, system, (trx) =>
          trx.deleteFrom("device").where("id", "=", phone.id).execute(),
        );
      } else {
        shown ??= result;
      }
    }
    if (!shown) return false;
    const { id } = shown;
    await withActor(database, system, (trx) =>
      trx
        .insertInto("message_sent")
        .values({
          dedupe_key: phoneKey,
          template: name,
          channel: "push",
          recipient: to,
          order_id: orderId
            ? sql<string | null>`(select id from orders where id = ${orderId}::uuid for key share)`
            : null,
          provider_ref: id,
          created_at: now,
        })
        .onConflict((c) => c.doNothing())
        .execute(),
    );
    return true;
  };
}
