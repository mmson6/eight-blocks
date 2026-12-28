import { type Database, noticeHours, type Scoped, withActor, withLook } from "@eightblocks/adapters";
import {
  atLocal,
  type Clock,
  type EmailSender,
  localTime,
  type lookWith,
  type NoticeSender,
  type Secrets,
  type StopTopic,
  stopToken,
} from "@eightblocks/core";
import { type Mail, render } from "@eightblocks/emails";
import { sql } from "kysely";
import type { Config } from "../config";
import { accountMails } from "./account-mails";
import { addressQuestion } from "./address-mail";
import { type ForTheApp, makeTellApp } from "./app-room";
import { askedMails } from "./asked-mails";
import { giftMails } from "./gift-mails";
import { joiningMails } from "./joining-mails";
import { morningMails } from "./morning-mails";
import { newsMails } from "./news-mails";
import { numbersMails } from "./numbers-mails";
import { orderMails } from "./order-mails";
import { pointsMails } from "./points-mails";
import { problemMails } from "./problem-mails";
import { regularMails } from "./regular-mails";
import { shelfNotices } from "./shelf-notices";
import { shopMails } from "./shop-mails";
import { wholesaleMails } from "./wholesale-mails";

type LookAtNumbers = ReturnType<typeof lookWith>;

/** One message, ready to be written, for one person. */
export interface Outgoing {
  readonly to: string;
  /** Null: only the app shows it. */
  readonly mail: Mail | null;
  /** For somebody with an account. */
  readonly app?: ForTheApp;
  /** The same key twice is one email (`message_sent.dedupe_key`). */
  readonly key: string;
  readonly orderId?: string;
  /** An answer to something the person did in this minute, or a danger. Everything else waits until 7:00 am. */
  readonly atOnce?: true;
  /** It can be stopped: we ask first whether this person did, and put a link under it. */
  readonly stop?: { readonly topic: StopTopic; readonly roasteryId?: string };
  /** The last email to somebody who left. That it went out is remembered, and not to whom. */
  readonly forget?: true;
  /** For the quiet hours, those of the shop or of the market. */
  readonly timeZone: string;
}

export interface MailContext {
  /** Only to look. Several emails are written at once, and none of them holds up the page of a customer. */
  readonly trx: Scoped;
  /** For the few that write something down before they leave: a code, or who has been told. */
  readonly note: <T>(work: (trx: Scoped) => Promise<T>) => Promise<T>;
  readonly now: Date;
  readonly clock: Clock;
  readonly config: Config;
  readonly secrets: Secrets;
  readonly photo: (key: string | null) => string | null;
  /** The owner's numbers, for an email about them. Only `numbers-mails.ts` asks for them. */
  readonly numbers: LookAtNumbers;
}

/** Reads what is true now and writes the emails that belong to it. Nothing comes back if it is not true any more. */
export type WriteMail = (
  context: MailContext,
  about: Readonly<Record<string, string>>,
) => Promise<Outgoing[]>;

const MAILS: Readonly<Record<string, WriteMail>> = {
  ...orderMails,
  ...giftMails,
  address_question: addressQuestion,
  ...problemMails,
  ...shopMails,
  ...askedMails,
  ...accountMails,
  ...joiningMails,
  ...morningMails,
  ...newsMails,
  ...numbersMails,
  ...pointsMails,
  ...regularMails,
  ...shelfNotices,
  ...wholesaleMails,
};
/** Every message of ours by its name. The last three are sent by somebody else: the two codes, and "Say something to them" of a shop. */
export const MAIL_NAMES: readonly string[] = [
  ...Object.keys(MAILS),
  "sign_in_code",
  "new_email_code",
  "from_the_roaster",
];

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
  readonly notices: NoticeSender;
  readonly lookAtNumbers: LookAtNumbers;
}

/** The night begins when the notices of the city end, and ends when they begin again (Web 10.16). */
function afterTheNight(
  now: Date,
  timeZone: string,
  hours: { readonly from: number; readonly until: number },
): Date | null {
  const { day, minutes } = localTime(now, timeZone);
  const [opens, closes] = [hours.from * 60, hours.until * 60];
  if (minutes >= opens && minutes < closes) return null;
  const morning = atLocal(day, opens, timeZone);
  return morning > now
    ? morning
    : atLocal(localTime(new Date(now.getTime() + 12 * 3_600_000), timeZone).day, opens, timeZone);
}

/**
 * Puts an email together when it is sent, not when it was planned, and sends it once. Ids come from the outbox,
 * everything else is read again here.
 */
export function makeSendMail({
  config,
  clock,
  secrets,
  database,
  mailbox,
  notices,
  lookAtNumbers,
}: SendMailDeps): SendMail {
  const look = { webUrl: config.webUrl, postalAddress: config.postalAddress };
  const tellApp = makeTellApp({ database, notices });
  const system = { kind: "system" } as const;
  const isStopped = (email: string, topic: StopTopic, roasteryId: string | null) =>
    withLook(database, system, async (trx) => {
      const row = await trx
        .selectFrom("email_off")
        .select("topic")
        .where("email_hash", "=", secrets.fingerprint(email.toLowerCase()))
        .where((e) =>
          e.or([
            e("topic", "=", "everything"),
            e.and([
              e("topic", "=", topic),
              roasteryId === null
                ? e("roastery_id", "is", null)
                : e.or([e("roastery_id", "is", null), e("roastery_id", "=", roasteryId)]),
            ]),
          ]),
        )
        .executeTakeFirst();
      return row !== undefined;
    });

  const sendEmail = async (name: string, one: Outgoing, mail: Mail): Promise<void> => {
    const sentBefore = await withLook(database, system, (trx) =>
      trx
        .selectFrom("message_sent")
        .select("id")
        .where("dedupe_key", "=", one.key)
        .where("recipient", "=", one.forget ? "" : one.to)
        .executeTakeFirst(),
    );
    if (sentBefore) return;
    if (one.stop && (await isStopped(one.to, one.stop.topic, one.stop.roasteryId ?? null))) return;
    const stopUrl = one.stop
      ? `${config.webUrl}/stop/${stopToken(secrets, one.to, one.stop.topic, one.stop.roasteryId ?? null)}`
      : null;
    const { html, text } = render(stopUrl ? { ...mail, stopUrl } : mail, look);
    // The mail company knows the key too. If we die between its answer and our row, nothing goes out twice.
    const { id } = await mailbox.send(
      {
        to: one.to,
        subject: mail.subject,
        html,
        text,
        template: name,
        replyTo: config.mail.replyTo,
        // The button of the mail program calls the API, which stops at once (RFC 8058).
        ...(stopUrl ? { stopUrl: stopUrl.replace("/stop/", "/v1/shop/stop/") } : {}),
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
          recipient: one.forget ? "" : one.to,
          // A test order may have been removed while its email was on the way.
          order_id: one.orderId
            ? sql<string | null>`(select id from orders where id = ${one.orderId}::uuid for key share)`
            : null,
          provider_ref: id,
          created_at: clock.now(),
        })
        .onConflict((c) => c.doNothing())
        .execute(),
    );
  };

  return async (name, about) => {
    const write = MAILS[name];
    if (!write) throw new Error(`No email is called "${name}"`);
    const now = clock.now();
    const outgoing = await withLook(database, system, (trx) =>
      write(
        {
          trx,
          note: (work) => withActor(database, system, work),
          now,
          clock,
          config,
          secrets,
          photo: (key) => (key ? `${config.filesUrl}/${key}` : null),
          numbers: lookAtNumbers,
        },
        about,
      ),
    );

    const nights = new Map<string, Date | null>();
    const morningAfter = async ({ timeZone }: Outgoing): Promise<Date | null> => {
      const known = nights.get(timeZone);
      if (known !== undefined) return known;
      const hours = await withLook(database, system, (trx) => noticeHours(trx, timeZone));
      const morning = afterTheNight(now, timeZone, hours);
      nights.set(timeZone, morning);
      return morning;
    };
    for (const one of outgoing) {
      const waitUntil = one.atOnce ? null : await morningAfter(one);
      if (waitUntil) return { waitUntil };
    }

    for (const one of outgoing) {
      const { app } = one;
      const showIt = async (): Promise<boolean> =>
        app !== undefined &&
        (await tellApp({
          app,
          name,
          key: one.key,
          to: one.to,
          orderId: one.orderId ?? null,
          isNight: (await morningAfter(one)) !== null,
          now,
        }));
      // If Apple or Google does not answer, or says no, the email goes out instead.
      const isEnough = app?.insteadOfEmail === true && (await showIt().catch(() => false));
      if (one.mail && !isEnough) await sendEmail(name, one, one.mail);
      // The phone comes last. If that goes wrong, the outbox tries it all again, and the email does not go out twice.
      if (!app?.insteadOfEmail) await showIt();
    }
    return "sent";
  };
}
