import { localTime } from "@hereabouts/core";
import { newSignIn, welcome } from "@hereabouts/emails";
import type { MailContext, WriteMail } from "./mail-room";

async function personOf({ trx }: MailContext, userId: string) {
  const user = await trx
    .selectFrom("auth_user")
    .select(["id", "email", "name"])
    .where("id", "=", userId)
    .executeTakeFirst();
  const market = await trx
    .selectFrom("market")
    .select(["slug", "timezone"])
    .where("status", "in", ["live", "paused"])
    .orderBy("created_at")
    .limit(1)
    .executeTakeFirst();
  return user && market ? { ...user, market } : null;
}

const welcomeMail: WriteMail = async (context, about) => {
  const person = await personOf(context, about.userId ?? "");
  if (!person) return [];
  const rule = await context.trx
    .selectFrom("promo_rule")
    .select("amount_cents")
    .where("kind", "=", "first_order_at_roastery")
    .where("active", "=", true)
    .executeTakeFirst();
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
        firstOrderCents: rule?.amount_cents ?? null,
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

export const accountMails = {
  welcome: welcomeMail,
  new_sign_in: newSignInMail,
} satisfies Record<string, WriteMail>;
