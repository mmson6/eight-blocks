import { stopToken } from "@hereabouts/core";
import { tellMeWhen } from "@hereabouts/emails";
import type { WriteMail } from "./mail-room";

const tellMeWhenMail: WriteMail = async ({ trx, config, secrets }, about) => {
  const to = about.to ?? "";
  const listing = await trx
    .selectFrom("listing as l")
    .innerJoin("market as m", "m.id", "l.market_id")
    .innerJoin("notify_request as n", "n.listing_id", "l.id")
    .where("l.slug", "=", about.listing ?? "")
    .where("n.email", "=", to)
    .where("n.notified_at", "is", null)
    .select(["n.id", "l.name", "m.timezone"])
    .executeTakeFirst();
  if (!listing) return [];
  return [
    {
      to,
      key: `tell_me_when:${listing.id}`,
      atOnce: true,
      timeZone: listing.timezone,
      mail: tellMeWhen({
        shop: listing.name,
        forgetUrl: `${config.webUrl}/stop/${stopToken(secrets, to, "tell_me_when", null)}`,
      }),
    },
  ];
};

export const askedMails = { tell_me_when: tellMeWhenMail } satisfies Record<string, WriteMail>;
