import { type Database, type PhoneOfTeam, teamPhones, withActor, withLook } from "@eightblocks/adapters";
import {
  type Audience,
  type ForWhom,
  isNightAt,
  localTime,
  type NoticeSender,
  type TeamTopic,
  whoRings,
} from "@eightblocks/core";
import { type NoticeWords, shorten, shortShop, teamNotices } from "@eightblocks/words";
import { sql } from "kysely";

// What the phones of a team show, and the list "What happened" (roasters 2.8). One place decides whose phone rings, how loud, and when it is
// over again.

export interface ForTheTeam {
  readonly shopId: string;
  readonly shop: string;
  /** Without an answer of the phone, these are the hours of the night. */
  readonly timeZone: string;
  /** The same key twice is one line, and one place on a lock screen. */
  readonly key: string;
  /** Which buttons are under it, and which picture stands beside it. */
  readonly kind: string;
  readonly words: NoticeWords;
  /** The address of its page, as on the website. */
  readonly opens: string;
  readonly audience: Audience;
  /** Only this person. */
  readonly person?: string;
  /** Which of the ten lines switches it off. null: nobody can. */
  readonly topic: TeamTopic | null;
  /** Without it, it only stands in the list. */
  readonly phones?: {
    /** Rings: half a minute long, because somebody waits. */
    readonly sound: "rings" | "once" | "none";
    /** It may break a silence, and it sounds at night, too. */
    readonly urgent?: true;
    /** They have asked for it themselves: "Later tonight". */
    readonly alsoAtNight?: true;
    /** The second time, because nobody has answered. */
    readonly round?: string;
    readonly until?: Date;
  } & Omit<ForWhom, "audience">;
  /** What the buttons under it need. */
  readonly data?: Readonly<Record<string, string>>;
  /** Whoever has done it does not hear of it, on the device on which they did. */
  readonly notFor?: string | null;
  /** false: it does not stand in the list. */
  readonly inTheList?: false;
}

/** A phone that was off for longer does not show it any more. */
const GOOD_FOR_HOURS = 16;
const LONGEST = { title: 120, body: 240 } as const;
const system = { kind: "system" } as const;

export interface TeamRoom {
  tell(
    one: ForTheTeam,
    from: { readonly name: string; readonly about: Readonly<Record<string, string>>; readonly now: Date },
  ): Promise<void>;
  /** Somebody has answered it, or it is not true any more: it leaves every phone. */
  over(o: {
    readonly shopId: string;
    readonly key: string;
    readonly who: string | null;
    readonly now: Date;
  }): Promise<void>;
}

/** The screen of a phone knows only this place, so the second round takes the place of the first one. */
const placeOf = (shopId: string, key: string): string => `team:${shopId}:${key}`;
const phoneKey = (shopId: string, key: string, round: string): string =>
  `phone:${placeOf(shopId, key)}#${round}`;

export function makeTeamRoom({
  database,
  notices,
}: {
  readonly database: Database;
  readonly notices: NoticeSender;
}): TeamRoom {
  const forget = (id: string) =>
    withActor(database, system, (trx) => trx.deleteFrom("device").where("id", "=", id).execute());

  /** Its own words for this phone: the name of the shop comes first for whoever has two. */
  const wordsFor = (one: ForTheTeam, p: PhoneOfTeam): NoticeWords => ({
    title: shorten(
      p.severalShops ? `${shortShop(one.shop)}: ${one.words.title}` : one.words.title,
      LONGEST.title,
    ),
    body: shorten(one.words.body, LONGEST.body),
  });

  return {
    async tell(one, { name, about, now }) {
      const { phones: how } = one;
      const round = how?.round ?? "1";
      const key = phoneKey(one.shopId, one.key, round);
      const phones = await withActor(database, system, async (trx) => {
        if (one.inTheList !== false) {
          await trx
            .insertInto("shop_note")
            .values({
              roastery_id: one.shopId,
              key: one.key,
              kind: one.kind,
              message: name,
              about: JSON.stringify(about),
              audience: one.person ? "one" : one.audience,
              user_id: one.person ?? null,
              title: shorten(one.words.title, LONGEST.title),
              body: shorten(one.words.body, LONGEST.body),
              opens: one.opens,
              created_at: now,
            })
            .onConflict((c) => c.columns(["roastery_id", "key"]).doNothing())
            .execute();
        }
        if (!how) return [];
        const all = await teamPhones(trx, one.shopId, one.topic, now);
        const theirs = one.person
          ? all.filter((p) => p.userId === one.person)
          : whoRings(
              // A tablet of the shop asks us by itself, unless it lies behind a cash register.
              all.filter((p) => p.kind !== "tablet" || p.isBehind),
              { ...how, audience: one.audience },
            );
        if (theirs.length === 0) return [];
        const sent = await trx
          .selectFrom("message_sent")
          .select("recipient")
          .where("dedupe_key", "=", key)
          .where(
            "recipient",
            "in",
            theirs.map((p) => p.id),
          )
          .execute();
        return theirs.filter((p) => p.sessionId !== one.notFor && !sent.some((s) => s.recipient === p.id));
      });
      if (!how) return;

      for (const p of phones) {
        if (!notices.ready[p.platform]) continue;
        const isNight = isNightAt(localTime(now, p.timeZone ?? one.timeZone).minutes);
        const isQuiet = isNight && !how.urgent && !how.alsoAtNight;
        const result = await notices.send(
          { platform: p.platform, token: p.token, app: "roaster" },
          {
            ...wordsFor(one, p),
            kind: one.kind,
            topic: one.topic ?? "always",
            opens: one.opens,
            pile: placeOf(one.shopId, one.kind),
            urgent: how.urgent ?? false,
            sound: isQuiet ? "none" : how.sound,
            until: how.until ?? new Date(now.getTime() + GOOD_FOR_HOURS * 3_600_000),
            data: {
              ...one.data,
              shop: one.shopId,
              note: one.key,
              ...(p.kind === "own" ? {} : { ofShop: "yes" }),
            },
          },
          placeOf(one.shopId, one.key),
        );
        if (result === "gone") {
          await forget(p.id);
          continue;
        }
        await withActor(database, system, (trx) =>
          trx
            .insertInto("message_sent")
            .values({
              dedupe_key: key,
              template: name,
              channel: "push",
              recipient: p.id,
              order_id: null,
              provider_ref: result.id,
              created_at: now,
            })
            .onConflict((c) => c.doNothing())
            .execute(),
        );
      }
    },

    async over({ shopId, key, who, now }) {
      const place = placeOf(shopId, key);
      const { phones, note } = await withLook(database, system, async (trx) => {
        const { rows } = await sql<{ id: string; platform: "ios" | "android"; push_token: string }>`
          select distinct d.id, d.platform, d.push_token from message_sent m join device d on d.id::text = m.recipient
          where m.channel = 'push' and m.dedupe_key >= ${`phone:${place}#`} and m.dedupe_key < ${`phone:${place}$`}`.execute(
          trx,
        );
        const noted = await trx
          .selectFrom("shop_note")
          .select(["kind", "opens", "ended_at"])
          .where("roastery_id", "=", shopId)
          .where("key", "=", key)
          .executeTakeFirst();
        return { phones: rows, note: noted ?? null };
      });
      if (note?.ended_at) return;
      const words = teamNotices.somebody_has_it({ who });
      for (const p of phones) {
        if (!notices.ready[p.platform]) continue;
        const result = await notices.takeBack(
          { platform: p.platform, token: p.push_token, app: "roaster" },
          { ...words, kind: note?.kind ?? "over", opens: note?.opens ?? "/" },
          place,
        );
        if (result === "gone") await forget(p.id);
      }
      await withActor(database, system, async (trx) => {
        await trx
          .updateTable("shop_note")
          .set({ ended_at: now })
          .where("roastery_id", "=", shopId)
          .where("key", "=", key)
          .where("ended_at", "is", null)
          .execute();
      });
    },
  };
}
