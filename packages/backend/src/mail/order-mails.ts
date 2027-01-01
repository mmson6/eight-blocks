import { type OrderForMail, ordersForMail, whoHears } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  FIND_LINK_HOURS,
  isBehind,
  isUnderWay,
  leftLate,
  localTime,
  mailOf,
  mayChooseFrom,
  OUR_TIME_ZONE,
  placeOf,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import { type OrderInMail, receipt, shopNewOrder } from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import { sql } from "kysely";
import type { ForTheApp } from "./app-room";
import type { MailContext, WriteMail } from "./mail-room";

/** A page of a shop, behind the name of the website. */
export const shopUrl = ({ config }: MailContext, slug: string, page = ""): string =>
  `${config.webUrl}${paths.shop(slug)}${page}`;

/** The link in a receipt opens the order without signing in. It counts as "this email is mine". */
const LINK_DAYS = 180;

export async function orderLink(
  { note, secrets, config, now }: MailContext,
  checkoutId: string,
  days = LINK_DAYS,
): Promise<string> {
  const token = secrets.token();
  await note((trx) =>
    trx
      .insertInto("order_access_token")
      .values({
        checkout_id: checkoutId,
        token_hash: secrets.fingerprint(token),
        expires_at: new Date(now.getTime() + days * 86_400_000),
      })
      .execute(),
  );
  return `${config.webUrl}${paths.receipt(token)}`;
}

/** What is on its way to them. Nobody reads "Guji is ready" about a bag that we stopped. */
export const theirs = ({ bags }: Pick<OrderForMail, "bags">) =>
  bags.every((b) => b.stays) ? bags : bags.filter((b) => !b.stays);

export function inMail(
  o: OrderForMail,
  { photo, config, now }: MailContext,
  /** `all`: those of a stopped roast, too. */
  which: "theirs" | "all" = "theirs",
): OrderInMail {
  return {
    number: o.number,
    shop: o.shop,
    timeZone: o.timeZone,
    today: o.today,
    get: o.get,
    bags: (which === "all" ? o.bags : theirs(o)).map((b) => ({ ...b, photo: photo(b.photoKey) })),
    roastOn: o.roastOn,
    roastedOn: o.roastedOn,
    pickupFrom: o.pickupFrom?.toISOString() ?? null,
    address: o.street,
    neighborhood: o.neighborhood,
    hours: o.hours,
    week: o.week,
    closedDays: o.closedDays,
    otherDays: o.otherDays,
    arrives: o.arrives,
    // A regular order is charged in the minute in which its roast closes, and a receipt can be sent once more weeks later.
    changeUntil: o.changeUntil && o.changeUntil > now ? o.changeUntil.toISOString() : null,
    holdUntil: o.holdUntil,
    name: o.name,
    code: o.code,
    url: `${config.webUrl}${paths.order(o.number)}`,
    promises: o.promises,
    best: theirs(o)[0]?.best ?? null,
    town: o.shipTo ? `${o.shipTo.city}, ${o.shipTo.region}` : null,
    gift: o.gift && {
      to: w.firstName(o.gift.to) || "your friend",
      note: o.gift.note,
      waits: placeOf(o.state).is === "waits_for_address",
    },
  };
}

/** "Visa ending 6411" */
export const cardName = (o: Pick<OrderForMail, "card">): string | null =>
  o.card && `${w.sentence(o.card.brand)} ending ${o.card.last4}`;

/**
 * A page about an order. Somebody without an account gets a key with it, because the mailbox is all we know of them.
 */
export async function linkTo(context: MailContext, o: OrderForMail, path = ""): Promise<string> {
  const page = `${paths.order(o.number)}${path}`;
  if (o.userId) return `${context.config.webUrl}${page}`;
  return `${await orderLink(context, o.checkoutId)}?to=${encodeURIComponent(page)}`;
}

/** The order as an email shows it, with links that open for this person. */
export async function forCustomer(context: MailContext, o: OrderForMail): Promise<OrderInMail> {
  return { ...inMail(o, context), url: await linkTo(context, o) };
}

/**
 * An order "o" with a bag out of the roast of this day, and nobody has said that it is roasted. With "one trip" (Web 2.8) the day of the order can be
 * that of a later roast.
 */
export const waitsForRoast = (on: string) => sql<boolean>`exists (
  select 1 from order_item i join roast r on r.id = i.roast_id
  where i.order_id = o.id and i.roasted_on is null and r.roast_on = ${on})`;

export const oneOrder = async (
  { trx, now }: MailContext,
  orderId: string | undefined,
): Promise<OrderForMail | null> => (await ordersForMail(trx, now, { orderId: orderId ?? "" }))[0] ?? null;

/** The words for the phone, and whatever is different there than for most news about an order. */
type AppPart = Pick<ForTheApp, "words"> & Partial<Omit<ForTheApp, "userId" | "words">>;
/** Only an email, or both. */
type Written = mails.Mail | { readonly mail: mails.Mail; readonly app: AppPart } | null;
type Write = (order: OrderInMail, raw: OrderForMail) => Promise<Written> | Written;

/** News about an order opens the order, and lies on its pile. */
export const inApp = (o: OrderForMail, userId: string) => ({
  userId,
  opens: `/orders/${o.number}`,
  pile: o.number,
  productId: o.bags[0]?.productId ?? null,
  topic: "orders" as const,
});

/** Whoever tries it out reads what a customer reads, and that it is only a test: "Test: Your coffee is ready at Blue Door Roasters". */
const inTest = <K extends string, T extends Readonly<Record<K, string>>>(
  o: Pick<OrderForMail, "isTest">,
  words: T,
  head: K,
): T => (o.isTest ? { ...words, [head]: `Test: ${words[head]}` } : words);

/** Most emails go to the customer of one order, once, and in its shop's daylight. */
export function toCustomer(
  key: (about: Readonly<Record<string, string>>, o: OrderForMail) => string,
  write: (context: MailContext, about: Readonly<Record<string, string>>) => Write,
  o: { readonly atOnce?: true } = {},
): WriteMail {
  return async (context, about) => {
    const order = await oneOrder(context, about.orderId);
    if (!order?.email) return [];
    const written = await write(context, about)(await forCustomer(context, order), order);
    if (!written) return [];
    const { mail, app } = "mail" in written ? written : { mail: written, app: null };
    const words = app && inTest(order, app.words, "title");
    return [
      {
        to: order.email,
        key: key(about, order),
        orderId: order.id,
        timeZone: order.timeZone,
        mail: inTest(order, mail, "subject"),
        ...(app && words && order.userId ? { app: { ...inApp(order, order.userId), ...app, words } } : {}),
        ...(o.atOnce ? { atOnce: true as const } : {}),
      },
    ];
  };
}

/** Coffee, our discount for each shop, shipping, tax, and what was paid. */
export function moneyOf(orders: readonly OrderForMail[], paidWith: string | null) {
  const isTest = orders.some((o) => o.isTest);
  const sum = (pick: (o: OrderForMail) => number) => orders.reduce((n, o) => n + pick(o), 0);
  const boxes = orders.filter((o) => o.get === "shipping");
  return [
    { label: "Coffee", amount: w.usd(sum((o) => o.money.coffee)) },
    ...orders
      .filter((o) => o.money.discount > 0)
      .map((o) => ({
        label: `First order at ${o.shop}`,
        amount: w.usd(-o.money.discount),
        kind: "ours" as const,
      })),
    ...(sum((o) => o.money.points) > 0
      ? [
          {
            label: `Points, ${w.points(sum((o) => o.money.points))}`,
            amount: w.usd(-sum((o) => o.money.pointsWorth)),
            kind: "ours" as const,
          },
        ]
      : []),
    ...(boxes.length > 0
      ? [
          {
            label: boxes.length === 1 ? `Shipping from ${w.shortShop(boxes[0]?.shop ?? "")}` : "Shipping",
            amount: w.usd(sum((o) => o.money.shipping)),
          },
        ]
      : []),
    { label: "Sales tax", amount: w.usd(sum((o) => o.money.tax)) },
    {
      label: isTest ? "It would cost" : paidWith ? `Paid with ${paidWith}` : "Paid",
      amount: w.usd(sum((o) => o.money.total)),
      kind: "total" as const,
    },
  ];
}

const receiptMail: WriteMail = async (context, about) => {
  const checkoutId = about.checkoutId ?? "";
  const orders = await ordersForMail(context.trx, context.now, { checkoutId });
  const first = orders[0];
  if (!first?.email) return [];
  const card = await context.trx
    .selectFrom("checkout")
    .select(["card_brand", "card_last4"])
    .where("id", "=", checkoutId)
    .executeTakeFirst();
  const isGuest = first.userId === null;
  const url = isGuest
    ? await orderLink(context, checkoutId)
    : `${context.config.webUrl}${orders.length === 1 ? paths.order(first.number) : paths.orders}`;
  return [
    {
      to: first.email,
      key: `receipt:${checkoutId}:${about.round ?? "1"}`,
      orderId: first.id,
      atOnce: true,
      timeZone: first.timeZone,
      mail: receipt({
        isTest: first.isTest,
        number: first.number.replace(/-[A-Z]$/, ""),
        firstName: w.firstName(first.name),
        // What was paid, also when somebody asks for it once more after a bag of it could not be made.
        orders: orders.map((o) => inMail({ ...o, bags: [...o.bags, ...o.without] }, context)),
        money: moneyOf(
          orders,
          card?.card_last4 ? `${w.sentence(card.card_brand ?? "card")} ending ${card.card_last4}` : null,
        ),
        url,
        notMeUrl: isGuest ? `${url}/not-me` : null,
      }),
      ...(first.userId
        ? {
            app: {
              ...inApp(first, first.userId),
              ...(orders.length > 1 ? { opens: "/orders" } : {}),
              words: w.notices.order_in(orders.map((o) => inMail(o, context))),
              // They have just paid, with the app in their hand.
              topic: null,
            },
          }
        : {}),
    },
  ];
};

const justRoasted = toCustomer(
  (_, o) => `just_roasted:${o.id}:${o.roastedOn}`,
  () => (o, raw) =>
    placeOf(raw.state).is === "roasted"
      ? {
          mail: mails.justRoasted(o, isBehind(raw.state)),
          app: { words: w.notices.just_roasted(o, isBehind(raw.state)) },
        }
      : null,
);

const readyMail = toCustomer(
  (about, o) => `ready:${o.id}:${about.at}`,
  ({ now }, about) =>
    (o, raw) => {
      if (placeOf(raw.state).is !== "ready") return null;
      // The wrong name was tapped and taken back, and a minute later it was the right one: only the second tap has a letter.
      if (!about.again && raw.readyAt && raw.readyAt.toISOString() !== about.at) return null;
      const why = (["longer", "hours", "wrong_tap", "forgot", "somebody_else"] as const).find(
        (x) => x === about.again,
      );
      return {
        mail: mails.ready(o, w.directions(`${o.shop}, ${o.address}`), why),
        app: { words: w.notices.ready(o, now, why) },
      };
    },
  { atOnce: true },
);

const pickedUp = toCustomer(
  (about, o) => `picked_up:${o.id}:${about.at}`,
  (context) => async (o, raw) => {
    const { state } = raw;
    // "Enjoy it" is nothing for a bag that nobody should drink, or that somebody else has.
    const place = placeOf(state);
    if (state.is === "do_not_drink" || place.is !== "with_them" || !place.at) return null;
    const at = place.at.toISOString();
    const notMe = "/problem/counter?what=given_to_someone_else";
    return {
      mail: mails.pickedUp(o, { at, notMeUrl: await linkTo(context, raw, notMe) }),
      app: { words: w.notices.picked_up(o, at) },
    };
  },
  { atOnce: true },
);

const stillWaiting = toCustomer(
  (_, o) => `still_waiting:${o.id}`,
  () => (o, raw) =>
    placeOf(raw.state).is === "ready" && raw.readyAt
      ? mails.stillWaiting(o, { readyOn: localTime(raw.readyAt, raw.timeZone).day, shipCents: raw.shipCents })
      : null,
);

const lastDay = toCustomer(
  (_, o) => `last_day:${o.id}:${o.holdUntil}`,
  () => (o, raw) => {
    if (placeOf(raw.state).is !== "ready" || !raw.readyAt) return null;
    const weekday = new Date(`${raw.today}T00:00:00Z`).getUTCDay();
    const closes = Math.max(0, ...raw.hours.filter((h) => h.weekday === weekday).map((h) => h.closes));
    return {
      mail: mails.lastDay(o, {
        readyOn: localTime(raw.readyAt, raw.timeZone).day,
        closes: closes > 0 ? w.clock(closes) : "closing time",
        shipCents: raw.shipCents,
      }),
      app: { words: w.notices.last_day(o, closes > 0 ? closes : null) },
    };
  },
);

/** Money for the bags of this very order. A new bag was free, so its money comes from the payment of the first one. */
const refundsFor = (orderId: string) =>
  sql`(f.new_bag_id = ${orderId} or (f.order_id = ${orderId} and f.new_bag_id is null))`;

/** What has gone back for it, all in all, and the points that came back with it. */
export async function wentBack({ trx }: MailContext, orderId: string) {
  const { rows } = await sql<{ cents: number; points: number }>`
    select coalesce(sum(f.amount_cents), 0) as cents,
      (select coalesce(sum(l.delta), 0) from points_ledger l where l.reason = 'give_back'
         and exists (select 1 from refund f where l.order_id = f.order_id and l.created_at = f.created_at and ${refundsFor(orderId)})) as points
    from refund f where ${refundsFor(orderId)}`.execute(trx);
  return rows[0] ?? { cents: 0, points: 0 };
}

/** What went back last. The bags, and postage that was paid later, are two rows of one minute. */
export async function lastBack({ trx }: MailContext, orderId: string, reportId: string | null) {
  const { rows } = await sql<{ id: string; cents: number; points: number; at: Date }>`
    with last as (
      select f.id, f.created_at from refund f
      where ${refundsFor(orderId)} and (${reportId}::uuid is null or f.problem_report_id = ${reportId}::uuid)
      order by f.created_at desc, f.id limit 1)
    select last.id, last.created_at as at, sum(f.amount_cents) as cents,
      (select coalesce(sum(l.delta), 0) from points_ledger l
       where l.reason = 'give_back' and l.created_at = last.created_at and l.order_id = min(f.order_id::text)::uuid) as points
    from last join refund f on f.created_at = last.created_at and ${refundsFor(orderId)}
    group by last.id, last.created_at`.execute(trx);
  return rows[0] ?? null;
}

const orderCancelled = toCustomer(
  (_, o) => `order_cancelled:${o.id}`,
  (context) => async (o, raw) => {
    const back = await wentBack(context, raw.id);
    // Those that still come. A new bag is cancelled for an order that was over long before.
    const others = (await ordersForMail(context.trx, context.now, { checkoutId: raw.checkoutId })).filter(
      (x) => x.id !== raw.id && isUnderWay(x.state),
    );
    return mails.orderCancelled(o, {
      amountCents: back.cents,
      card: cardName(raw),
      others: others.map((x) => x.shop),
      ordersUrl: raw.userId ? `${context.config.webUrl}${paths.orders}` : o.url,
      points: back.points,
    });
  },
  { atOnce: true },
);

/** The question that waits for an answer, or the last one. */
const choiceOf = (
  context: MailContext,
  orderId: string,
  kind: "moved" | "cannot_make" | "not_ready" | "returned",
) =>
  context.trx
    .selectFrom("order_choice")
    .selectAll()
    .where("order_id", "=", orderId)
    .where("kind", "=", kind)
    .where("chosen", "is", null)
    .executeTakeFirst();
/** The ways that the customer can choose from. */
const waysOf = (options: unknown): readonly string[] =>
  (options as { options?: readonly string[] } | null)?.options ?? [];
export const offersOf = (options: unknown): Record<string, string | undefined> =>
  (options as { offers?: Record<string, string> }).offers ?? {};

const roastMoved = toCustomer(
  (about, o) => `roast_moved:${o.id}:${about.at}`,
  (context) => async (o, raw) => {
    const c = await choiceOf(context, raw.id, "moved");
    if (!c) return null;
    return {
      mail: mails.roastMoved(o, {
        from: offersOf(c.options).from ?? o.today,
        shopSays: c.shop_says ?? "",
        answerBy: c.answer_by.toISOString(),
        second: c.default_option === "refund",
        moved: inMail({ ...raw, bags: raw.bags.filter((b) => b.isAwaited) }, context).bags,
      }),
      app: { words: w.notices.roast_moved(o) },
    };
  },
  { atOnce: true },
);

const notReady = toCustomer(
  (about, o) => `not_ready:${o.id}:${about.at}`,
  (context) => async (o, raw) => {
    const c = await choiceOf(context, raw.id, "not_ready");
    if (!c) return null;
    const { newTime } = raw;
    const place = placeOf(raw.state);
    const answer = {
      answerBy: c.answer_by.toISOString(),
      second: c.default_option === "refund",
      newTime,
      isRoasted: place.is === "roasted" || place.is === "came_back",
      cameBack: place.is === "came_back",
    };
    return { mail: mails.notReady(o, answer), app: { words: w.notices.not_ready(o, newTime) } };
  },
);

const cannotMake = toCustomer(
  (about, o) => `cannot_make:${o.id}:${about.at}`,
  (context) => async (o, raw) => {
    const c = await choiceOf(context, raw.id, "cannot_make");
    if (!c) return null;
    const { options } = c.options as { options?: string[] };
    const offers = offersOf(c.options);
    const ids = offers.items?.split(",") ?? [];
    const some = raw.bags.filter((b) => ids.includes(b.id));
    const isPart = some.length > 0 && some.length < raw.bags.length;
    const missing = isPart ? { ...o, bags: inMail({ ...raw, bags: some }, context).bags } : o;
    const isGone = offers.gone === "yes" || !o.roastOn;
    return {
      mail: mails.cannotMake(missing, {
        shopSays: c.shop_says ?? "",
        isPart,
        isGone,
        nextRoast: options?.includes("next_roast") ? (offers.roastOn ?? null) : null,
        swap: options?.includes("swap") ? (offers.swapName ?? null) : null,
        answerBy: c.answer_by.toISOString(),
      }),
      app: { words: w.notices.cannot_make(missing, isGone) },
    };
  },
  { atOnce: true },
);

const orderChanged = toCustomer(
  (about, o) => `order_changed:${o.id}:${about.at}`,
  (context, about) => async (o, raw) => {
    const what = (about.what ?? "").split(",");
    const paid = what.includes("ship")
      ? await context.trx
          .selectFrom("postage_payment")
          .select("amount_cents")
          .where("order_id", "=", raw.id)
          .where("status", "=", "paid")
          .orderBy("paid_at", "desc")
          .executeTakeFirst()
      : undefined;
    const back = what.includes("pickup")
      ? await context.trx
          .selectFrom("refund")
          .select((e) => e.fn.coalesce(e.fn.sum<number>("amount_cents"), e.lit(0)).as("cents"))
          .where("order_id", "=", raw.id)
          .where("reason", "=", "became_pickup")
          .where("created_at", "=", new Date(about.at ?? 0))
          .executeTakeFirst()
      : undefined;
    return mails.orderChanged(o, {
      what,
      postageCents: paid?.amount_cents ?? null,
      backCents: Number(back?.cents ?? 0),
    });
  },
  { atOnce: true },
);

export const boxOf = (context: MailContext, orderId: string) =>
  context.trx
    .selectFrom("shipment")
    .selectAll()
    .where("order_id", "=", orderId)
    .where("status", "not in", ["buying", "cancelled"])
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();

/**
 * The box that is on its way now. null: it is at the door, or on its way back, since the letter was written. It waited for the morning then, and
 * another letter has said what is true.
 */
async function boxOnItsWay(context: MailContext, orderId: string) {
  const box = await boxOf(context, orderId);
  return box?.first_scan_at && !["delivered", "returning", "returned"].includes(box.status)
    ? { ...box, first_scan_at: box.first_scan_at }
    : null;
}

/** The day that the mail names for a box, or ours if the shop was late with it. One that is over says nothing. */
export function namedDay({ state }: Pick<OrderForMail, "state">): string | null {
  const box = mailOf(state);
  if (box?.is === "late_in_the_mail") return box.now;
  return box?.is === "on_its_way" && box.isNamed ? box.due : null;
}

const shipped = toCustomer(
  (about, o) => `shipped:${o.id}:${about.boxId}`,
  (context) => async (o, raw) => {
    const box = await boxOnItsWay(context, raw.id);
    if (!box) return null;
    const on = namedDay(raw);
    // Whoever has their money for it, or another bag, has nothing to choose.
    const place = placeOf(raw.state);
    const late =
      place.is === "late_in_the_mail" && on
        ? {
            was: place.was,
            chooseFrom: place.chooseFrom,
            leftLate: leftLate(raw.leavesOn, box.first_scan_at, raw.timeZone),
          }
        : null;
    return {
      mail: mails.shipped(o, {
        at: box.first_scan_at.toISOString(),
        trackingUrl: box.tracking_number ? w.tracking(box.tracking_number) : null,
        on,
        late,
      }),
      app: { words: w.notices.shipped(o, on, late !== null) },
    };
  },
);

const delivered = toCustomer(
  (about, o) => `delivered:${o.id}:${about.boxId}`,
  (context) => async (o, raw) => {
    const box = await boxOf(context, raw.id);
    if (!box?.delivered_at) return null;
    const unsafe = raw.bags.filter((b) => b.unsafe).map((b) => b.name);
    return {
      mail: mails.delivered(unsafe.length > 0 ? { ...o, bags: inMail(raw, context, "all").bags } : o, {
        at: box.delivered_at.toISOString(),
        note: box.last_news,
        missingUrl: await linkTo(context, raw, "/problem/missing"),
        unsafe,
        notRight: raw.bags.every((b) => b.stays),
      }),
      app: { words: unsafe[0] ? w.notices.do_not_drink(o, unsafe[0], false) : w.notices.delivered(o) },
    };
  },
);

const boxLate = toCustomer(
  (about, o) => `box_late:${o.id}:${about.choose ? `choose:${about.at}` : about.on}`,
  (context, about) => async (o, raw) => {
    const place = placeOf(raw.state);
    // It is there by now, or they have something else for it.
    if (place.is !== "late_in_the_mail" && place.is !== "on_its_way" && place.is !== "goes_back") return null;
    const box = await boxOf(context, raw.id);
    const late = {
      on: about.on ?? (about.choose === "yes" ? namedDay(raw) : null),
      choose: about.choose === "yes",
      goesBack: about.goesBack === "yes",
      leftLate: leftLate(raw.leavesOn, box?.first_scan_at ?? null, raw.timeZone),
    };
    const chooseFrom = raw.arrives ? mayChooseFrom(raw.arrives, raw.lateDays) : o.today;
    return {
      mail: mails.boxLate(o, { ...late, chooseFrom }),
      app: { words: w.notices.box_late(o, late) },
    };
  },
);

const boxBack = toCustomer(
  (about, o) => `box_back:${o.id}:${about.boxId}${about.isThere ? ":there" : ""}`,
  (context, about) => async (o, raw) => {
    const c = await choiceOf(context, raw.id, "returned");
    if (!c) return null;
    const offers = offersOf(c.options);
    return {
      mail: mails.boxBack(o, {
        note: offers.note || null,
        theirMistake: offers.fault === "carrier",
        answerBy: c.answer_by.toISOString(),
        mayPickUp: waysOf(c.options).includes("pick_up"),
        maySend: waysOf(c.options).includes("ship"),
        isThere: about.isThere === "yes",
      }),
      app: { words: w.notices.box_back(o, about.isThere === "yes") },
    };
  },
  { atOnce: true },
);

const friendPicksUp: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  if (!order || !about.to || !about.token) return [];
  return [
    {
      to: about.to,
      key: `friend:${order.id}:${about.at}`,
      orderId: order.id,
      atOnce: true,
      timeZone: order.timeZone,
      mail: mails.friendPicksUp(
        inMail(order, context),
        `${context.config.webUrl}${paths.pickup(about.token)}`,
      ),
    },
  ];
};

const findOrder: WriteMail = async (context, about) => {
  const to = about.to ?? "";
  const rows = await context.trx
    .selectFrom("checkout as c")
    .innerJoin("customer as k", "k.id", "c.customer_id")
    .select(["c.id", "c.number"])
    .where("c.status", "=", "paid")
    .where("k.email", "=", to)
    .orderBy("c.paid_at", "desc")
    .limit(5)
    .execute();
  const payments = [];
  let zone: string = OUR_TIME_ZONE;
  for (const c of rows) {
    const orders = await ordersForMail(context.trx, context.now, { checkoutId: c.id });
    zone = orders[0]?.timeZone ?? zone;
    payments.push({
      number: orders.length === 1 ? (orders[0]?.number ?? `EB-${c.number}`) : `EB-${c.number}`,
      shops: [...new Set(orders.map((o) => o.shop))],
      url: await orderLink(context, c.id, FIND_LINK_HOURS / 24),
    });
  }
  if (payments.length === 0) return [];
  return [
    {
      to,
      key: `find_order:${about.round}`,
      atOnce: true,
      timeZone: zone,
      mail: mails.findOrder({ payments }),
    },
  ];
};

/** They pressed "Pay" and closed the page, and then their bank said no. Whoever has paid since then does not have to hear it. */
const notPaid: WriteMail = async ({ trx, config }, about) => {
  const checkouts = () =>
    trx
      .selectFrom("checkout as c")
      .innerJoin("customer as k", "k.id", "c.customer_id")
      .select(["c.status", "c.total_cents", "c.created_at", "k.email as to"]);
  const c = await checkouts()
    .where("c.id", "=", about.checkoutId ?? "")
    .executeTakeFirst();
  if (!c || c.status === "paid") return [];
  const { to } = c;
  const paidSince = await checkouts()
    .where("c.status", "=", "paid")
    .where("c.created_at", ">", c.created_at)
    .where("k.email", "=", to)
    .limit(1)
    .executeTakeFirst();
  if (paidSince) return [];
  return [
    {
      to,
      key: `not_paid:${about.checkoutId}`,
      atOnce: true,
      timeZone: OUR_TIME_ZONE,
      mail: mails.notPaid({ cents: c.total_cents, bagUrl: `${config.webUrl}${paths.bag}` }),
    },
  ];
};

const shopNewOrderMail: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  if (!order || !isUnderWay(order.state)) return [];
  const people = await whoHears(context.trx, order.shopId, "new_order_each");
  const { webUrl } = context.config;
  const whys = { ship_instead: "shipped_after_all", send_again: "sent_again", new_bag: "new_bag" } as const;
  const why = whys[about.because as keyof typeof whys] ?? null;
  return people.map((person) => ({
    to: person.email,
    key: `shop_new_order:${order.id}:${why ?? "new"}`,
    orderId: order.id,
    timeZone: order.timeZone,
    mail: inTest(
      order,
      shopNewOrder(inMail(order, context), {
        receivesCents: order.isTest ? null : order.money.shopGets,
        todayUrl: `${webUrl}${paths.shop(order.shopSlug)}`,
        settingsUrl: `${webUrl}${paths.shop(order.shopSlug, "team")}`,
        ...(why ? { why } : {}),
      }),
      "subject",
    ),
  }));
};

export const orderMails = {
  receipt: receiptMail,
  shop_new_order: shopNewOrderMail,
  just_roasted: justRoasted,
  ready: readyMail,
  picked_up: pickedUp,
  still_waiting: stillWaiting,
  last_day: lastDay,
  order_cancelled: orderCancelled,
  roast_moved: roastMoved,
  not_ready: notReady,
  cannot_make: cannotMake,
  order_changed: orderChanged,
  shipped,
  delivered,
  box_late: boxLate,
  box_back: boxBack,
  friend_picks_up: friendPicksUp,
  find_order: findOrder,
  not_paid: notPaid,
} satisfies Record<string, WriteMail>;
