import { loadMenu, loadShops } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import { localTime, stopToken } from "@eightblocks/core";
import { cityOpens, roasterIsBack, tellMeWhen } from "@eightblocks/emails";
import type { WriteMail } from "./mail-room";

const tellMeWhenMail: WriteMail = async ({ trx, config, secrets }, about) => {
  const to = about.to ?? "";
  const listing = await trx
    .selectFrom("listing as l")
    .innerJoin("market as m", "m.id", "l.market_id")
    .innerJoin("waitlist as n", "n.listing_id", "l.id")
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
        forgetUrl: `${config.webUrl}${paths.stop(stopToken(secrets, to, "tell_me_when", null))}`,
      }),
    },
  ];
};

/** This runs again when it was night the first time. The key of the email keeps it from going out twice. */
const HELD_BACK_MS = 24 * 3_600_000;

/** The pause of a shop is over. Each person who waited hears it once. */
const roasterIsBackMail: WriteMail = async ({ trx, note, now, config }, about) => {
  const wait = await trx
    .selectFrom("waitlist")
    .select(["id", "email"])
    .where("id", "=", about.waitId ?? "")
    .where((e) =>
      e.or([e("notified_at", "is", null), e("notified_at", ">", new Date(now.getTime() - HELD_BACK_MS))]),
    )
    .executeTakeFirst();
  const shop = (await loadShops(trx, now, [about.roasteryId ?? ""])).get(about.roasteryId ?? "");
  if (!wait || !shop?.takesOrders) return [];
  await note((w) => w.updateTable("waitlist").set({ notified_at: now }).where("id", "=", wait.id).execute());
  const menu = await loadMenu(trx, now, { roasteryIds: [shop.id] });
  const next = menu.flatMap((c) => c.roasts).sort((a, b) => a.roastOn.localeCompare(b.roastOn))[0];
  return [
    {
      to: wait.email,
      key: `roaster_is_back:${wait.id}`,
      timeZone: shop.timeZone,
      stop: { topic: "tell_me_when", roasteryId: shop.id },
      mail: roasterIsBack({
        shop: shop.name,
        next: next ? { roastOn: next.roastOn, orderBy: next.orderBy.toISOString() } : null,
        timeZone: shop.timeZone,
        today: localTime(now, shop.timeZone).day,
        url: `${config.webUrl}${paths.roaster(shop.market.slug, shop.slug)}`,
      }),
    },
  ];
};

/** A city opened, and somebody had asked to hear so. */
const cityOpensMail: WriteMail = async ({ trx, config }, { waitId, market }) => {
  const wait = await trx
    .selectFrom("waitlist")
    .select(["id", "email"])
    .where("id", "=", waitId ?? "")
    .executeTakeFirst();
  const city = await trx
    .selectFrom("market")
    .select((e) => [
      "id",
      "slug",
      "name",
      "timezone",
      e
        .selectFrom("listing as l")
        .select((x) => x.fn.countAll<number>().as("n"))
        .whereRef("l.market_id", "=", "market.id")
        .where("l.status", "in", ["public_info", "roastery_confirmed", "orderable"])
        .as("roasters"),
      e
        .selectFrom("roastery as r")
        .select((x) => x.fn.countAll<number>().as("n"))
        .whereRef("r.market_id", "=", "market.id")
        .where("r.takes_orders", "=", true)
        .as("open"),
    ])
    .where("id", "=", market ?? "")
    .where("status", "=", "live")
    .executeTakeFirst();
  if (!wait || !city) return [];
  return [
    {
      to: wait.email,
      key: `city_opens:${wait.id}`,
      timeZone: city.timezone,
      stop: { topic: "tell_me_when" },
      mail: cityOpens({
        city: city.name,
        roasters: Number(city.roasters ?? 0),
        open: Number(city.open ?? 0),
        url: `${config.webUrl}${paths.city(city.slug)}`,
      }),
    },
  ];
};

export const askedMails = {
  tell_me_when: tellMeWhenMail,
  roaster_is_back: roasterIsBackMail,
  city_opens: cityOpensMail,
} satisfies Record<string, WriteMail>;
