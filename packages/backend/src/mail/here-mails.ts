import { makeTx } from "@eightblocks/adapters";
import { plainDate, SYSTEM, windowsOn } from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";
import { forCustomer, inApp, oneOrder, toCustomer } from "./order-mails";

// What a customer hears about the counter: a new time, other hours on one day, and an answer to "I am here" (App C.2 to C.12).

const hasFriend = async ({ trx }: MailContext, orderId: string): Promise<boolean> =>
  (await trx
    .selectFrom("friend_pickup")
    .select("order_id")
    .where("order_id", "=", orderId)
    .where("ended_at", "is", null)
    .executeTakeFirst()) !== undefined;

const newTime = toCustomer(
  (about, o) => `new_time:${o.id}:${about.at}`,
  (context, about) => async (o, raw) => {
    // It is on the shelf in the meantime, or the shop has said another one.
    if (!["placed", "scheduled", "roasted"].includes(raw.status)) return null;
    if (raw.pickupFrom?.toISOString() !== about.at) return null;
    const withFriend = await hasFriend(context, raw.id);
    const was = about.was || null;
    return {
      mail: mails.newTime(o, { was, hasFriend: withFriend }),
      app: { words: w.notices.new_time(o, { was, withFriend }) },
    };
  },
  { atOnce: true },
);

const isOnTheShelf = (o: { readonly status: string }): boolean => ["ready", "expired"].includes(o.status);
const otherHours = toCustomer(
  (about, o) => `other_hours:${o.id}:${about.on}:${about.at}${about.after ? ":back" : ""}`,
  (context, about) => async (o, raw) => {
    const on = plainDate(about.on ?? o.today);
    if (on < o.today || !["placed", "scheduled", "roasted", "ready", "expired"].includes(raw.status))
      return null;
    const row = await context.trx
      .selectFrom("other_day")
      .select(["is_closed", "opens", "closes", "note"])
      .where("roastery_id", "=", raw.shopId)
      .where("day", "=", on)
      .executeTakeFirst();
    const isBack = about.after === "all";
    // Changed once more in between: the newer message says it.
    if (isBack !== (row === undefined)) return null;
    const tx = makeTx(context.trx, SYSTEM, context.clock, context.secrets);
    const [shop] = await tx.shopping.shops([raw.shopId]);
    const windows = shop ? windowsOn(shop, on) : [];
    const how = isBack
      ? windows.length > 0
        ? "as_usual"
        : "closed_after_all"
      : row?.is_closed
        ? "closed"
        : row?.opens != null && row.closes != null
          ? "extra"
          : row?.closes != null
            ? "earlier"
            : "later";
    const day = { on, how, windows } as const;
    const withFriend = await hasFriend(context, raw.id);
    const readyFrom = isOnTheShelf(raw) ? null : o.pickupFrom;
    return {
      mail: mails.otherHours(o, { ...day, note: row?.note ?? null, readyFrom, hasFriend: withFriend }),
      app: { words: w.notices.other_hours(o, { ...day, readyFrom, withFriend }) },
    };
  },
  // Somebody may be on the way already.
  { atOnce: true },
);

const shopMoved = toCustomer(
  (about, o) => `shop_moved:${o.id}:${about.at}`,
  (context) => async (o, raw) => {
    if (!["placed", "scheduled", "roasted", "ready", "expired"].includes(raw.status)) return null;
    const withFriend = await hasFriend(context, raw.id);
    const readyFrom = isOnTheShelf(raw) ? null : o.pickupFrom;
    return {
      mail: mails.shopMoved(o, {
        directionsUrl: w.directions(`${o.shop}, ${o.address}`),
        hasFriend: withFriend,
        readyFrom,
      }),
      app: { words: w.notices.shop_moved(o, { withFriend, isThere: readyFrom === null }) },
    };
  },
  { atOnce: true },
);

/** Only on the phone: whoever has no app has the page open that says the same. */
const onPhone =
  (
    key: (about: Readonly<Record<string, string>>, orderId: string) => string,
    words: (
      o: Awaited<ReturnType<typeof forCustomer>>,
      about: Readonly<Record<string, string>>,
    ) => w.NoticeWords,
    minutes: number,
  ): WriteMail =>
  async (context, about) => {
    const order = await oneOrder(context, about.orderId);
    const until = new Date(new Date(about.at ?? 0).getTime() + minutes * 60_000);
    // Later it would only be wrong.
    if (!order?.userId || !order.email || until < context.now) return [];
    return [
      {
        to: order.email,
        key: key(about, order.id),
        orderId: order.id,
        timeZone: order.timeZone,
        mail: null,
        app: {
          ...inApp(order, order.userId),
          words: words(await forCustomer(context, order), about),
          until,
        },
        atOnce: true as const,
      },
    ];
  };

/** "My phone is not here": six numbers for the tablet of the shop (roasters 12.8). */
const isItYouCode: WriteMail = async (context, about) => {
  const ask = await context.trx
    .selectFrom("its_me as i")
    .innerJoin("auth_user as u", "u.id", "i.user_id")
    .innerJoin("shop_device as d", "d.id", "i.device_id")
    .innerJoin("roastery as r", "r.id", "d.roastery_id")
    .select(["i.id", "i.answer", "i.until", "u.email", "r.name", "r.timezone", "d.kind", "d.platform"])
    .where("i.id", "=", about.askId ?? "")
    .executeTakeFirst();
  if (!ask || ask.answer || ask.until <= context.now || !about.code) return [];
  const device = ask.kind === "phone" ? "phone" : ask.platform === "ios" ? "iPad" : "tablet";
  return [
    {
      to: ask.email,
      key: `is_it_you:${ask.id}:${about.code}`,
      atOnce: true,
      timeZone: ask.timezone,
      mail: mails.isItYou({ code: about.code, device, shop: ask.name }),
    },
  ];
};

/** What does not open on a device of the shop goes to whoever has pressed "It is me" (rule 92). Their phone hears it, too (team-mails.ts). */
const goOnHere: WriteMail = async (context, about) => {
  const found = await context.trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .innerJoin("roastery as r", "r.id", "m.roastery_id")
    .innerJoin("shop_device as d", "d.roastery_id", "r.id")
    .select(["u.email", "r.name", "r.slug", "r.timezone", "d.kind", "d.platform"])
    .where("m.roastery_id", "=", about.shopId ?? "")
    .where("m.user_id", "=", about.userId ?? "")
    .where("d.user_id", "=", about.device ?? "")
    .executeTakeFirst();
  if (!found) return [];
  return [
    {
      to: found.email,
      key: `go_on_here:${about.userId}:${about.to}:${about.at}`,
      atOnce: true,
      timeZone: found.timezone,
      mail: mails.goOnHere({
        what: about.what === "file" ? "file" : "page",
        device: found.kind === "phone" ? "phone" : found.platform === "ios" ? "iPad" : "tablet",
        shop: found.name,
        url: `${context.config.webUrl}/roaster/${found.slug}${about.to}`,
      }),
    },
  ];
};

export const hereMails = {
  is_it_you_code: isItYouCode,
  go_on_here: goOnHere,
  new_time: newTime,
  other_hours: otherHours,
  shop_moved: shopMoved,
  opens_soon: onPhone(
    (about, id) => `opens_soon:${id}:${about.at}`,
    (o, about) => w.notices.opens_soon(o, about.at ?? ""),
    20,
  ),
  not_here_yet: onPhone(
    (about, id) => `not_here:${id}:${about.at}`,
    (o) => w.notices.not_here_yet(o),
    20,
  ),
  friend_at_closed_door: onPhone(
    (about, id) => `friend_door:${id}:${about.at}`,
    (o) => w.notices.friend_at_closed_door(o),
    60,
  ),
} satisfies Record<string, WriteMail>;
