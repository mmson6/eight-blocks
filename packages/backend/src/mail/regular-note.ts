import { type Database, withLook } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import { type EmailSender, type RegularNote, type Secrets, stopToken } from "@eightblocks/core";
import { fromTheRoaster, render } from "@eightblocks/emails";
import type { Config } from "../config";

/**
 * The one email that does not wait in the outbox (docs/JOBS_AND_MESSAGES.md, part 3): from a roaster to a regular who
 * allowed it. The address is the shop's own and closed to our code, so nothing about it is written down here: no row
 * in `message_sent`, no line in the log.
 */
export function makeSendRegularNote({
  config,
  secrets,
  mailbox,
  database,
}: {
  readonly config: Config;
  readonly secrets: Secrets;
  readonly mailbox: EmailSender;
  readonly database: Database;
}) {
  return async (note: RegularNote, key: string): Promise<void> => {
    const { usual } = note;
    // Where the coffee stands is public. Everything else came with the note.
    const coffee = usual
      ? await withLook(database, { kind: "system" }, (trx) =>
          trx
            .selectFrom("product as p")
            .innerJoin("roastery as r", "r.id", "p.roastery_id")
            .innerJoin("market as m", "m.id", "r.market_id")
            .select(["p.slug", "r.slug as shop", "m.slug as market"])
            .where("p.id", "=", usual.coffeeId)
            .where("p.status", "=", "published")
            .where("r.takes_orders", "=", true)
            .executeTakeFirst(),
        )
      : undefined;
    const query = new URLSearchParams({
      bags: String(usual?.quantity ?? 1),
      ...(usual?.grams ? { grams: String(usual.grams) } : {}),
    });
    const stop = stopToken(secrets, note.to.email, "from_roaster", note.shopId);
    const mail = {
      ...fromTheRoaster({
        shop: note.shop.name,
        address: note.shop.address,
        from: note.from,
        body: note.body,
        usual:
          usual && coffee
            ? {
                name: usual.name,
                quantity: usual.quantity,
                url: `${config.webUrl}${paths.coffee(coffee.market, coffee.shop, coffee.slug)}?${query}`,
              }
            : null,
      }),
      stopUrl: `${config.webUrl}${paths.stop(stop)}`,
    };
    const { html, text } = render(mail, { webUrl: config.webUrl, postalAddress: config.postalAddress });
    await mailbox.send(
      {
        to: note.to.email,
        subject: mail.subject,
        html,
        text,
        template: "from_the_roaster",
        replyTo: config.mail.replyTo,
        stopUrl: `${config.webUrl}/v1/shop/stop/${stop}`,
      },
      key,
    );
  };
}
