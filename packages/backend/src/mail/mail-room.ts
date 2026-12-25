import { type Database, type Scoped, withActor } from "@hereabouts/adapters";
import { atLocal, type Clock, type EmailSender, localTime, type Secrets } from "@hereabouts/core";
import { type Mail, render } from "@hereabouts/emails";
import type { Config } from "../config";
import { orderMails } from "./order-mails";

/** One email, ready to be written, for one person. */
export interface Outgoing {
  readonly to: string;
  readonly mail: Mail;
  /** The same key twice is one email (`message_sent.dedupe_key`). */
  readonly key: string;
  readonly orderId?: string;
  /** An answer to something the person did in this minute, or a danger. Everything else waits until 7:00 am. */
  readonly atOnce?: true;
  /** For the quiet hours, those of the shop or of the market. */
  readonly timeZone: string;
}

export interface MailContext {
  readonly trx: Scoped;
  readonly now: Date;
  readonly config: Config;
  readonly secrets: Secrets;
  readonly photo: (key: string | null) => string | null;
}

/** Reads what is true now and writes the emails that belong to it. Nothing comes back if it is not true any more. */
export type WriteMail = (
  context: MailContext,
  about: Readonly<Record<string, string>>,
) => Promise<Outgoing[]>;

const MAILS: Readonly<Record<string, WriteMail>> = { ...orderMails };

export type SendMail = (
  name: string,
  about: Readonly<Record<string, string>>,
) => Promise<"sent" | { readonly waitUntil: Date }>;

export interface SendMailDeps {
  readonly config: Config;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly database: Database;
  readonly mailbox: EmailSender;
}

/** `market.notice_from_hour` and `notice_until_hour` hold the same numbers for everybody today. */
const QUIET = { from: 21 * 60, until: 7 * 60 };

function afterTheNight(now: Date, timeZone: string): Date | null {
  const { day, minutes } = localTime(now, timeZone);
  if (minutes >= QUIET.until && minutes < QUIET.from) return null;
  const morning = atLocal(day, QUIET.until, timeZone);
  return morning > now
    ? morning
    : atLocal(localTime(new Date(now.getTime() + 12 * 3_600_000), timeZone).day, QUIET.until, timeZone);
}

/**
 * Puts an email together when it is sent, not when it was planned, and sends it once. Ids come from the outbox,
 * everything else is read again here.
 */
export function makeSendMail({ config, clock, secrets, database, mailbox }: SendMailDeps): SendMail {
  const look = { webUrl: config.webUrl, postalAddress: config.postalAddress };
  const system = { kind: "system" } as const;
  return async (name, about) => {
    const write = MAILS[name];
    if (!write) throw new Error(`No email is called "${name}"`);
    const now = clock.now();
    const outgoing = await withActor(database, system, (trx) =>
      write({ trx, now, config, secrets, photo: (key) => (key ? `${config.filesUrl}/${key}` : null) }, about),
    );

    for (const one of outgoing) {
      if (one.atOnce) continue;
      const waitUntil = afterTheNight(now, one.timeZone);
      if (waitUntil) return { waitUntil };
    }

    for (const one of outgoing) {
      const sentBefore = await withActor(database, system, (trx) =>
        trx
          .selectFrom("message_sent")
          .select("id")
          .where("dedupe_key", "=", one.key)
          .where("recipient", "=", one.to)
          .executeTakeFirst(),
      );
      if (sentBefore) continue;
      const { html, text } = render(one.mail, look);
      // The mail company knows the key too. If we die between its answer and our row, nothing goes out twice.
      const { id } = await mailbox.send(
        {
          to: one.to,
          subject: one.mail.subject,
          html,
          text,
          template: name,
          replyTo: config.mail.replyTo,
          ...(one.mail.stopUrl ? { stopUrl: one.mail.stopUrl } : {}),
        },
        `${one.key}:${one.to}`,
      );
      await withActor(database, system, (trx) =>
        trx
          .insertInto("message_sent")
          .values({
            dedupe_key: one.key,
            template: name,
            channel: "email",
            recipient: one.to,
            order_id: one.orderId ?? null,
            provider_ref: id,
            created_at: clock.now(),
          })
          .onConflict((c) => c.doNothing())
          .execute(),
      );
    }
    return "sent";
  };
}
