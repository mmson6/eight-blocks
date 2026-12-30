import { makeTx } from "@eightblocks/adapters";
import { copyToken, emailBackToken, localTime, OUR_TIME_ZONE, plainDate, SYSTEM } from "@eightblocks/core";
import {
  accountDeleted,
  copyOfData,
  emailChanged,
  newSignIn,
  passkeyAdded,
  termsChange,
  termsStay,
  welcome,
} from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";

export async function personOf({ trx }: MailContext, userId: string) {
  const user = await trx
    .selectFrom("auth_user")
    .select(["id", "email", "name"])
    .where("id", "=", userId)
    .executeTakeFirst();
  const market = await trx
    .selectFrom("market")
    .select(["id", "slug", "timezone"])
    .where("status", "in", ["live", "paused"])
    .orderBy("created_at")
    .limit(1)
    .executeTakeFirst();
  return user && market ? { ...user, market } : null;
}

const welcomeMail: WriteMail = async (context, about) => {
  const person = await personOf(context, about.userId ?? "");
  if (!person) return [];
  const { shopping } = makeTx(context.trx, SYSTEM, context.clock, context.secrets);
  const rule = (await shopping.isOff("first_order_discount"))
    ? null
    : (await shopping.discountRules([person.market.id], context.now)).get(person.market.id);
  return [
    {
      to: person.email,
      key: `welcome:${person.id}`,
      atOnce: true,
      stop: { topic: "offers" },
      timeZone: person.market.timezone,
      mail: welcome({
        photo: `${context.config.webUrl}/pictures/trio.jpg`,
        coffeeUrl: `${context.config.webUrl}/${person.market.slug}/coffee`,
        firstOrderCents: rule?.amount ?? null,
      }),
    },
  ];
};

const newSignInMail: WriteMail = async (context, about) => {
  const person = await personOf(context, about.userId ?? "");
  if (!person || !about.at) return [];
  const { webUrl } = context.config;
  const { timezone } = person.market;
  return [
    {
      to: person.email,
      key: `new_sign_in:${person.id}:${about.at}`,
      atOnce: true,
      timeZone: timezone,
      mail: newSignIn({
        at: about.at,
        timeZone: timezone,
        today: localTime(context.now, timezone).day,
        device: about.device ?? "A browser",
        accountUrl: `${webUrl}/account`,
        endAllUrl: `${webUrl}/sign-everyone-out/${context.secrets.sign(`end:${person.id}:${about.at}`)}`,
      }),
    },
  ];
};

/** Whoever did not do it hears of it at once, and the second button takes that passkey away, too. */
const passkeyAddedMail: WriteMail = async (context, about) => {
  const person = await personOf(context, about.userId ?? "");
  if (!person || !about.at) return [];
  const { webUrl } = context.config;
  const { timezone } = person.market;
  return [
    {
      to: person.email,
      key: `passkey_added:${person.id}:${about.at}`,
      atOnce: true,
      timeZone: timezone,
      mail: passkeyAdded({
        at: about.at,
        timeZone: timezone,
        today: localTime(context.now, timezone).day,
        name: about.name || "A passkey",
        accountUrl: `${webUrl}/account`,
        endAllUrl: `${webUrl}/sign-everyone-out/${context.secrets.sign(`end:${person.id}:${about.at}`)}`,
      }),
    },
  ];
};

/** The clock of our first city. Whoever left has no other one any more. */
async function ourTimeZone({ trx }: MailContext): Promise<string> {
  const m = await trx
    .selectFrom("market")
    .select("timezone")
    .orderBy("created_at")
    .limit(1)
    .executeTakeFirst();
  return m?.timezone ?? OUR_TIME_ZONE;
}

const emailChangedMail: WriteMail = async (context, about) => {
  const c = await context.trx
    .selectFrom("email_change")
    .selectAll()
    .where("id", "=", about.changeId ?? "")
    .executeTakeFirst();
  if (!c || c.undone_at || c.undo_until <= context.now) return [];
  const token = emailBackToken(context.secrets, { userId: c.user_id, at: c.changed_at });
  return [
    {
      to: c.old_email,
      key: `email_changed:${c.id}`,
      atOnce: true,
      timeZone: await ourTimeZone(context),
      mail: emailChanged({ to: c.new_email, backUrl: `${context.config.webUrl}/email-back/${token}` }),
    },
  ];
};

const copyOfDataMail: WriteMail = async (context, about) => {
  const person = await personOf(context, about.userId ?? "");
  if (!person || !about.day) return [];
  const { timezone } = person.market;
  const today = localTime(context.now, timezone).day;
  const until = localTime(new Date(context.now.getTime() + 7 * 86_400_000), timezone).day;
  return [
    {
      to: person.email,
      key: `copy:${person.id}:${about.day}`,
      atOnce: true,
      timeZone: timezone,
      mail: copyOfData({
        url: `${context.config.webUrl}/account/copy/${copyToken(context.secrets, person.id, context.now)}`,
        until: w.day(plainDate(until), today),
      }),
    },
  ];
};

const accountDeletedMail: WriteMail = async (context, about) =>
  about.to && about.id
    ? [
        {
          to: about.to,
          key: `account_deleted:${about.id}`,
          atOnce: true,
          forget: true,
          timeZone: await ourTimeZone(context),
          mail: accountDeleted(),
        },
      ]
    : [];

/** 30 days before our terms change. Nobody can switch this one off, because the law wants everybody to hear it. */
const termsChangeMail: WriteMail = async (context, { userId, startsOn }) => {
  const person = await personOf(context, userId ?? "");
  const row = await context.trx
    .selectFrom("terms_change")
    .select(["starts_on", "changes"])
    .where("starts_on", "=", plainDate(startsOn ?? ""))
    .executeTakeFirst();
  // Taken back before this one left. Then there is nothing to say.
  if (!person || !row) return [];
  return [
    {
      to: person.email,
      key: `terms_change:${row.starts_on}`,
      timeZone: person.market.timezone,
      mail: termsChange({
        startsOn: row.starts_on,
        changes: row.changes,
        termsUrl: `${context.config.webUrl}/terms`,
        accountUrl: `${context.config.webUrl}/account/delete`,
      }),
    },
  ];
};

/** Only for whoever had the first letter. */
const termsStayMail: WriteMail = async (context, { userId, startsOn }) => {
  const person = await personOf(context, userId ?? "");
  if (!person) return [];
  const heard = await context.trx
    .selectFrom("message_sent")
    .select("id")
    .where("dedupe_key", "=", `terms_change:${startsOn}`)
    .where("recipient", "=", person.email)
    .executeTakeFirst();
  if (!heard) return [];
  return [
    {
      to: person.email,
      key: `terms_stay:${startsOn}:${localTime(context.now, OUR_TIME_ZONE).day}`,
      timeZone: person.market.timezone,
      mail: termsStay({ startsOn: startsOn ?? "" }),
    },
  ];
};

export const accountMails = {
  welcome: welcomeMail,
  new_sign_in: newSignInMail,
  passkey_added: passkeyAddedMail,
  email_changed: emailChangedMail,
  copy_of_data: copyOfDataMail,
  account_deleted: accountDeletedMail,
  terms_change: termsChangeMail,
  terms_stay: termsStayMail,
} satisfies Record<string, WriteMail>;
