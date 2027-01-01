import { labelledAt, loadMenu, makeTx, type OrderForMail } from "@eightblocks/adapters";
import {
  boughtAs,
  localTime,
  type MenuCoffee,
  moneyForCoffee,
  newBagsFor,
  OUR_TIME_ZONE,
  openLines,
  priceOfBags,
  SYSTEM,
  stayedThere,
  stoppedItems,
  TASTE_INSTEAD,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";
import { cardName, forCustomer, inMail, lastBack, linkTo, oneOrder, toCustomer } from "./order-mails";

type About = Readonly<Record<string, string>>;

const reportOf = ({ trx }: MailContext, id: string | undefined) =>
  trx
    .selectFrom("problem_report as r")
    .leftJoin("shop_question as q", "q.problem_report_id", "r.id")
    .leftJoin("order_item as i", "i.id", "r.order_item_id")
    .selectAll("r")
    .select(["q.answer_by as shop_answer_by", "q.note as shop_note", "i.name_snapshot as coffee"])
    .where("r.id", "=", id ?? "")
    .executeTakeFirst();

/** A box came back to the shop, and the shop says that the bags in it are damaged (`makeBoxDamaged`). The customer has told us nothing. */
const cameBackDamaged = (r: Awaited<ReturnType<typeof reportOf>>, o: Pick<OrderForMail, "userId">): boolean =>
  r?.reason === "damaged_box" && r.reported_by !== null && r.reported_by !== o.userId;
const itCameBackDamaged = (o: OrderForMail): string => {
  const isOne = w.bagsIn(o.bags) === 1;
  const what = o.gift ? `gift for ${w.firstName(o.gift.to) || "your friend"}` : "box";
  return `Your ${what} came back to ${w.shortShop(o.shop)}, and the ${isOne ? "bag in it was" : "bags in it were"} damaged on the way.`;
};

const STILL_COMES = ["placed", "scheduled", "roasted", "ready", "expired"];
/** Without the other bag it can be there sooner than we had said. */
function restComes(o: OrderForMail): string {
  if (o.isOverdue) return "still comes, later than planned";
  if (o.get === "pickup") {
    if (o.status === "ready" || o.status === "expired") return "is on the shelf for you";
    const { pickupFrom } = o;
    return pickupFrom && w.dayAt(pickupFrom, o.timeZone) >= o.today
      ? `is ready ${w.dayAndTime(pickupFrom, o.timeZone, o.today)}`
      : "comes as planned";
  }
  return o.arrives && o.arrives.until >= o.today
    ? `arrives ${w.days(o.arrives.from, o.arrives.until)}`
    : "comes as planned";
}
/** Tells why the money goes back, in one sentence. If it is only for some of the bags, it names them, and says that the others still come. */
function whyRefund(o: OrderForMail, about: About, kind: string | null): string {
  const shop = w.shortShop(o.shop);
  const items = about.items?.split(",") ?? [];
  const some = [...o.without, ...o.bags].filter((b) => items.includes(b.id)).map((b) => b.name);
  const isPart = some.length > 0;
  const coffee = isPart ? w.list([...new Set(some)]) : "coffee";
  const rest = isPart && STILL_COMES.includes(o.status) ? ` The rest of your order ${restComes(o)}.` : "";
  const friend = o.gift ? w.firstName(o.gift.to) || "your friend" : null;
  if (about.stopId)
    return `${o.shop} called ${isPart ? `the roast of your ${coffee}` : "this roast"} back.${rest}`;
  switch (kind ?? about.because) {
    case "cannot_make":
      return `${o.shop} could not make your ${coffee}.${rest}`;
    case "gone":
      return `Your ${isPart ? coffee : "bag"} was not there anymore at ${o.shop}.${rest}`;
    case "moved":
      return `The roast at ${o.shop} moved to another day.`;
    case "not_ready":
      return `Your coffee was not ready at ${o.shop} in time.`;
    case "shop_closed":
      return `${shop} was closed, or your bag was not ready. Sorry about the way for nothing.`;
    case "returned":
      return `USPS sent your ${friend ? `gift for ${friend}` : "box"} back by mistake.`;
    case "postage":
      return `${o.shop} called this roast back, so the box does not go out again. This is the postage that you had paid for it.`;
    case "wrong_address":
      return `USPS could not deliver your ${friend ? `gift for ${friend}` : "box"} to that address. This is the money for the coffee. The postage is used up.`;
    case "late":
      return friend
        ? `Your gift for ${friend} did not arrive in time. If it still turns up, ${friend} can keep it.`
        : "Your box did not arrive in time. If it still turns up, it is yours.";
    case "not_here":
      return friend ? `Your gift did not reach ${friend}.` : "Your box did not reach you.";
    case "not_my_taste":
      return "It was not your taste, and we pay for that once. Keep the coffee, or give it to someone who likes it.";
    // One of us sent it back by hand (Web 10.4).
    case "shop_mistake":
      return `Something was not right with your ${isPart ? coffee : "order"} at ${o.shop}. Sorry about that.${rest}`;
    case "carrier":
      return "The mail lost or damaged your box. Sorry about that.";
    case "came_back_damaged":
      return `${itCameBackDamaged(o)} Sorry about that! All of your money goes back, postage too.`;
    case "cancelled":
      return isPart
        ? `Your ${coffee} at ${o.shop} is cancelled.${rest}`
        : `Your order at ${o.shop} is cancelled.`;
    case "taste":
      return "It was not your taste, and we pay for that once. Keep the coffee, or give it to someone who likes it.";
    case "discount_missing":
      return `The first-order discount at ${o.shop} was missing. Sorry!`;
    case "felt_ill":
    case "bad_smell_or_mold":
    case "foreign_object":
      return "Please do not drink any more of it. A person calls you today.";
    default:
      return kind
        ? `You told us: ${w.problemInText(kind)}. Sorry about that.`
        : `About your order at ${o.shop}.`;
  }
}

const refundMail: WriteMail = async (context, about) => {
  const { trx } = context;
  // A refund that came back is known by its own row.
  const byRow = about.refundId
    ? await trx.selectFrom("refund").selectAll().where("id", "=", about.refundId).executeTakeFirst()
    : undefined;
  const order = await oneOrder(context, about.orderId ?? byRow?.order_id);
  if (!order?.email) return [];
  const o = await forCustomer(context, order);
  const base = {
    to: order.email,
    orderId: order.id,
    timeZone: order.timeZone,
    atOnce: true as const,
  };
  if (byRow?.other_way_at && byRow.other_way_how && about.paid) {
    return [
      {
        ...base,
        key: `refund_other_way:${byRow.id}`,
        mail: mails.refund(o, {
          amountCents: byRow.amount_cents,
          card: cardName(order),
          why: "",
          on: localTime(byRow.other_way_at, order.timeZone).day,
          otherWay: byRow.other_way_how,
        }),
      },
    ];
  }
  if (byRow && about.failed) {
    return [
      {
        ...base,
        key: `refund_failed:${byRow.id}`,
        mail: mails.refund(o, {
          amountCents: byRow.amount_cents,
          card: cardName(order),
          why: "",
          on: o.today,
          cameBack: true,
        }),
      },
    ];
  }
  const last = await lastBack(context, order.id, about.reportId ?? null);
  if (!last) return [];
  const report = about.reportId ? await reportOf(context, about.reportId) : undefined;
  return [
    {
      ...base,
      key: `refund:${last.id}`,
      mail: mails.refund(o, {
        amountCents: last.cents,
        card: cardName(order),
        why:
          report?.answer ??
          whyRefund(
            order,
            about,
            cameBackDamaged(report, order) ? "came_back_damaged" : (report?.reason ?? null),
          ),
        on: localTime(last.at, order.timeZone).day,
        points: last.points,
      }),
    },
  ];
};

const DECIDED: readonly string[] = ["approved", "declined", "closed"];
const reportGot = toCustomer(
  (about) => `report_got:${about.reportId}:${about.look ?? "1"}`,
  (context, about) => async (o, raw) => {
    const r = await reportOf(context, about.reportId);
    const shopUntil = r?.status === "waits_for_shop" ? r.shop_answer_by : null;
    // This letter has waited for a day, and by now it is decided. What was decided has a letter of its own.
    if (!r || DECIDED.includes(r.status) || (shopUntil && shopUntil <= context.now)) return null;
    return mails.reportGot(o, {
      kind: r.reason,
      url: await linkTo(context, raw, `/report/${r.id}`),
      second: about.look === "2",
      isCalled: r.status === "calling",
      bags: r.bags,
      shopUntil: shopUntil?.toISOString() ?? null,
    });
  },
  { atOnce: true },
);

/** "An answer from us" opens the report it is about. */
const answered = (o: OrderForMail, reportId: string | null) => ({
  words: w.notices.answer(o.number),
  opens: `/orders/${o.number}${reportId ? `/report/${reportId}` : ""}`,
});

const problemSolved = toCustomer(
  (about, o) => `problem_solved:${about.reportId ?? about.stopId}:${o.id}:${about.at ?? ""}`,
  (context, about) => async (o, raw) => {
    const r = about.reportId ? await reportOf(context, about.reportId) : undefined;
    const bag = await context.trx
      .selectFrom("orders as n")
      .leftJoin("roast as x", "x.id", "n.roast_id")
      .select((eb) => [
        "n.id",
        "n.number",
        "n.fulfillment",
        "n.roast_date",
        "x.pickup_from",
        "n.arrives_from",
        "n.arrives_until",
        eb
          .selectFrom("order_item as i")
          .select((i) => i.fn.sum<string>("i.quantity").as("bags"))
          .whereRef("i.order_id", "=", "n.id")
          .as("bags"),
      ])
      .where(
        about.stopId ? "n.replaces_stop_id" : "n.replaces_report_id",
        "=",
        about.stopId ?? about.reportId ?? "",
      )
      .where("n.checkout_id", "=", raw.checkoutId)
      .where("n.status", "!=", "cancelled")
      .orderBy("n.created_at", "desc")
      .limit(1)
      .executeTakeFirst();
    const stop = about.stopId ? await stoppedFor(context, about, raw) : null;
    const unsafe =
      (stop && stop.kind === "safety" && !stop.isFineAgain) ||
      ["bad_smell_or_mold", "foreign_object", "felt_ill"].includes(r?.reason ?? "");
    const nothingThere = ["late", "not_here", "not_found", "given_to_someone_else", "missing_bag"].includes(
      r?.reason ?? "",
    );
    const isBack = cameBackDamaged(r, raw);
    const firstBag = stop?.isInShop
      ? "in_shop"
      : unsafe
        ? "throw_away"
        : nothingThere || isBack
          ? "none"
          : "keep";
    return {
      mail: mails.problemSolved(o, {
        answer: r?.answer ?? (isBack ? itCameBackDamaged(raw) : null),
        firstBag,
        newBag: bag
          ? {
              number: bag.number,
              roastOn: bag.roast_date,
              // They can have said in the meantime that they pick it up.
              pickupFrom: bag.fulfillment === "pickup" ? (bag.pickup_from?.toISOString() ?? null) : null,
              arrives:
                bag.arrives_from && bag.arrives_until
                  ? { from: bag.arrives_from, until: bag.arrives_until }
                  : null,
              bags: Number(bag.bags ?? 1),
              url: await linkTo(context, { ...raw, number: bag.number }),
            }
          : null,
      }),
      app: answered(raw, r?.id ?? null),
    };
  },
  { atOnce: true },
);

/** The closest coffee they can have now, from any roaster they bought from. */
async function suggestFor(
  { trx, now, config }: MailContext,
  o: OrderForMail,
  off: string | undefined,
): Promise<{ readonly name: string; readonly url: string } | null> {
  const wanted = off && off in TASTE_INSTEAD ? TASTE_INSTEAD[off as keyof typeof TASTE_INSTEAD] : null;
  const shops = await trx
    .selectFrom("orders as x")
    .innerJoin("checkout as c", "c.id", "x.checkout_id")
    .select("x.roastery_id")
    .distinct()
    .where((e) => (o.userId ? e("c.user_id", "=", o.userId) : e("c.guest_email", "=", o.email ?? "")))
    .execute();
  const menu = await loadMenu(trx, now, { roasteryIds: shops.map((s) => s.roastery_id) });
  const had = o.bags.map((b) => b.productId);
  const good = (c: MenuCoffee) =>
    !had.includes(c.id) &&
    c.shop.takesOrders &&
    c.roasts.length > 0 &&
    (wanted === null || (c.taste !== null && wanted.includes(c.taste)));
  const found = menu.find(good);
  return found
    ? {
        name: found.name,
        url: `${config.webUrl}/${found.shop.market.slug}/coffee/${found.shop.slug}/${found.slug}`,
      }
    : null;
}

const saidNo = toCustomer(
  (about) => `said_no:${about.reportId}:${about.at ?? ""}`,
  (context, about) => async (o, raw) => {
    const r = await reportOf(context, about.reportId);
    if (r?.status !== "declined") return null;
    const answers = r.answers as unknown as Record<string, string>;
    return {
      mail: mails.saidNo(o, {
        kind: r.reason,
        coffee: r.coffee,
        answer: r.answer,
        tasteRefundOn: answers.before ?? null,
        suggest: r.reason === "not_my_taste" ? await suggestFor(context, raw, answers.off) : null,
        againUrl: r.second_look_at ? null : await linkTo(context, raw, `/report/${r.id}/again`),
      }),
      app: answered(raw, r.id),
    };
  },
);

const bagFound = toCustomer(
  (about) => `bag_found:${about.reportId}`,
  (context, about) => async (o, raw) => {
    const r = await reportOf(context, about.reportId);
    return { mail: mails.bagFound(o, { shopWrote: r?.shop_note ?? null }), app: answered(raw, null) };
  },
  { atOnce: true },
);

// ---- A stopped roast --------------------------------------------------------------------------------

async function stoppedFor(context: MailContext, about: About, order: OrderForMail) {
  const { trx, now, clock, secrets } = context;
  const s = await trx
    .selectFrom("batch_stop as s")
    .innerJoin("product as p", "p.id", "s.product_id")
    .leftJoin("auth_user as u", "u.id", "s.actor")
    .selectAll("s")
    .select(["p.name as coffee", "u.name as signed"])
    .where("s.id", "=", about.stopId ?? "")
    .executeTakeFirst();
  const mine = await trx
    .selectFrom("batch_stop_order")
    .select(["choice", "read_at", "bags"])
    .where("batch_stop_id", "=", about.stopId ?? "")
    .where("order_id", "=", order.id)
    .executeTakeFirst();
  if (!s?.choose_by || !mine) return null;
  const shipped = await trx
    .selectFrom("order_event")
    .select(["kind", "occurred_at"])
    .where("order_id", "=", order.id)
    .where("kind", "in", ["shipped", "returned"])
    .orderBy("occurred_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
  const tx = makeTx(trx, SYSTEM, clock, secrets);
  const record = await tx.orders.get({ id: order.id });
  const stopped = stoppedItems(record, { productId: s.product_id, roastedOn: s.roasted_on });
  const bad = openLines(stopped);
  const money = await moneyForCoffee(tx, record, priceOfBags(bad));
  const plan = bad.length > 0 ? await newBagsFor(tx, record, bad, now) : null;
  return {
    stopId: s.id,
    kind: s.kind,
    coffee: s.coffee,
    bought: boughtAs(
      { items: [...record.items, ...record.gone] },
      { productId: s.product_id, roastedOn: s.roasted_on },
      s.coffee,
    ),
    productId: s.product_id,
    roastedOn: s.roasted_on,
    // Their order can go on without it: its money went back. It may have been in their hands all the same.
    bags: stopped.reduce((n, i) => n + i.quantity, 0) || mine.bags,
    message: s.message,
    signed: s.signed ? w.firstName(s.signed) : order.shop,
    refundCents: money.amount as number,
    chooseBy: s.choose_by,
    /** A reason not to write once more: they have chosen, or read it, or the coffee is fine again. */
    isOver:
      s.reopened_at !== null ||
      (mine.choice !== null && mine.choice !== "settled") ||
      (about.again !== undefined && mine.read_at !== null),
    isFineAgain: s.reopened_at !== null,
    choice: mine.choice,
    canHaveNewBag: plan !== null,
    isInShop:
      w.neverLeft({
        status: record.status,
        gotItAt: order.gotItAt,
        // What came back is in the shop again.
        shippedAt: shipped?.kind === "shipped" ? shipped.occurred_at : null,
      }) ||
      stayedThere(
        { ...order, labelAt: await labelledAt(trx, order.id) },
        { stoppedAt: s.stopped_at, reopenedAt: s.reopened_at },
      ),
    /** They have got something for every bag of it before. */
    had:
      bad.length > 0 ? null : stopped.some((i) => i.replaced > 0) ? ("new_bag" as const) : ("money" as const),
    url: await linkTo(context, order, `/stopped/${s.id}`),
  };
}

const stopPage = (o: OrderForMail, { stopId }: About): string => `/orders/${o.number}/stopped/${stopId}`;

/**
 * A gift stands in the kitchen of a friend. If they have told us themselves where it goes, we know how to reach them, and in the end it is they who
 * drink it. Everybody else hears it from the giver.
 */
const friendWithGift = (o: OrderForMail) =>
  o.gift?.answeredBy === "friend" && o.gift.asked
    ? { email: o.gift.asked.email, from: w.firstName(o.gift.from) || "a friend" }
    : null;
type Stopped = NonNullable<Awaited<ReturnType<typeof stoppedFor>>>;

/** Writes to that friend, once their box has left the shop. */
const toFriend =
  (
    kind: string,
    write: (
      o: mails.OrderInMail,
      s: Stopped & { readonly from: string },
      context: MailContext,
    ) => mails.Mail | null,
  ): WriteMail =>
  async (context, about) => {
    const order = await oneOrder(context, about.orderId);
    const friend = order && friendWithGift(order);
    const s = friend && (await stoppedFor(context, about, order));
    if (!s || s.isInShop) return [];
    const mail = write(inMail(order, context), { ...s, from: friend.from }, context);
    const key = `${kind}:${about.stopId}:${order.id}:friend`;
    return mail
      ? [{ to: friend.email, key, orderId: order.id, timeZone: order.timeZone, atOnce: true, mail }]
      : [];
  };
/** Two letters about the same thing, to two people. */
const both =
  (...letters: readonly WriteMail[]): WriteMail =>
  async (context, about) =>
    (await Promise.all(letters.map((letter) => letter(context, about)))).flat();

const doNotDrinkForGiver = toCustomer(
  (about, o) => `do_not_drink:${about.stopId}:${o.id}:${about.again ?? "first"}`,
  (context, about) => async (o, raw) => {
    const s = await stoppedFor(context, about, raw);
    if (!s || s.isOver) return null;
    return {
      mail: mails.doNotDrink(o, { ...s, moneyOn: s.chooseBy, friendKnows: friendWithGift(raw) !== null }),
      app: {
        words: w.notices.do_not_drink(o, s.bought, s.isInShop),
        opens: stopPage(raw, about),
        productId: s.productId,
        urgent: true,
      },
    };
  },
  { atOnce: true },
);

const doNotDrink = both(
  doNotDrinkForGiver,
  toFriend("do_not_drink", (o, s, { config }) =>
    s.isOver ? null : mails.doNotDrinkGift(o, { ...s, url: `${config.webUrl}/stopped/${s.stopId}` }),
  ),
);

/**
 * The mail had the box before the shop could keep it, so the bag comes to them all the same. They have read that it stays in the shop, or that another
 * one comes, so they would take this one for the good one.
 */
const leftForGiver = toCustomer(
  (about, o) => `left_all_the_same:${about.stopId}:${o.id}`,
  (context, about) => async (o, raw) => {
    const s = await stoppedFor(context, about, raw);
    if (!s || s.isFineAgain) return null;
    const isPart = raw.bags.some((b) => !b.stays);
    if (s.kind === "safety")
      return {
        mail: mails.doNotDrink(o, {
          ...s,
          moneyOn: s.chooseBy,
          friendKnows: friendWithGift(raw) !== null,
          came: isPart ? "maybe" : "yes",
        }),
        app: {
          words: w.notices.do_not_drink(o, s.bought, false),
          opens: stopPage(raw, about),
          productId: s.productId,
          urgent: true,
        },
      };
    return {
      mail: mails.leftAllTheSame(o, s),
      app: {
        words: w.notices.left_all_the_same(o, s.bought),
        opens: stopPage(raw, about),
        productId: s.productId,
      },
    };
  },
  { atOnce: true },
);
const leftAllTheSame = both(
  leftForGiver,
  toFriend("left_all_the_same", (o, s, { config }) =>
    s.kind === "safety" && !s.isFineAgain
      ? mails.doNotDrinkGift(o, { ...s, url: `${config.webUrl}/stopped/${s.stopId}` })
      : null,
  ),
);

/** At once, too: they may be worried. */
const falseAlarmForGiver = toCustomer(
  (about, o) => `false_alarm:${about.stopId}:${o.id}`,
  (context, about) => async (o, raw) => {
    const s = await stoppedFor(context, about, raw);
    if (!s?.isFineAgain) return null;
    return {
      mail: mails.falseAlarm(o, {
        ...s,
        choice: s.choice ?? (s.had ? "settled" : null),
        moneyOn: s.chooseBy,
      }),
      app: {
        words: w.notices.false_alarm(o, s.bought, s.isInShop),
        opens: stopPage(raw, about),
        productId: s.productId,
      },
    };
  },
  { atOnce: true },
);

const falseAlarm = both(
  falseAlarmForGiver,
  toFriend("false_alarm", (_, s) => (s.isFineAgain ? mails.falseAlarmGift(s) : null)),
);

const batchNotRight = toCustomer(
  (about, o) => `batch_not_right:${about.stopId}:${o.id}:${about.again ?? "first"}`,
  (context, about) => async (o, raw) => {
    const s = await stoppedFor(context, about, raw);
    // It is safe to drink, and they have nothing to choose.
    if (!s || s.isOver || s.had !== null) return null;
    return {
      mail: mails.batchNotRight(o, s),
      app: {
        words: w.notices.batch_not_right(o, s.bought),
        opens: stopPage(raw, about),
        productId: s.productId,
      },
    };
  },
);

// ---- Talking with us --------------------------------------------------------------------------------

const talkMail =
  (author: "us" | "roastery"): WriteMail =>
  async (context, about): Promise<Outgoing[]> => {
    const { trx, config } = context;
    const t = await trx
      .selectFrom("support_thread as t")
      .leftJoin("auth_user as u", "u.id", "t.user_id")
      .selectAll("t")
      .select("u.email as user_email")
      .where("t.id", "=", about.talkId ?? "")
      .executeTakeFirst();
    const line = await trx
      .selectFrom("support_message")
      .select(["id", "body"])
      .where("thread_id", "=", about.talkId ?? "")
      .where("author", "=", author)
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst();
    const to = t?.user_email ?? t?.email;
    if (!t || !line || !to) return [];
    const order = t.order_id ? await oneOrder(context, t.order_id) : null;
    // Somebody without an account and without an order has no page to go on. Their answer to this email reaches us.
    const page = t.user_email ? `${config.webUrl}/help/talk` : null;
    const url = order ? await linkTo(context, order, "/talk") : page;
    const base = {
      to,
      key: `${author}_wrote:${line.id}`,
      atOnce: true as const,
      timeZone: order?.timeZone ?? OUR_TIME_ZONE,
      ...(order ? { orderId: order.id } : {}),
    };
    if (author === "roastery") {
      return order && url
        ? [{ ...base, mail: mails.lineFromShop(inMail(order, context), { body: line.body, url }) }]
        : [];
    }
    return [
      {
        ...base,
        mail: mails.ourAnswer({
          body: line.body,
          url,
          about: order ? `your order ${order.number}` : "your question",
          weBegan: t.about === "from_us" && !order,
        }),
        ...(t.user_id
          ? {
              app: {
                userId: t.user_id,
                words: w.notices.answer(order?.number ?? null),
                opens: order ? `/orders/${order.number}/talk` : "/help/talk",
                pile: order?.number ?? "talk",
                productId: null,
                topic: "orders" as const,
              },
            }
          : {}),
      },
    ];
  };

const PAGE_IS_RIGHT = "We looked at it, and the page is right now. Thank you for telling us.";

/** What we answer to a report about a page, or to a concern about a shop. Only if they left an email. */
const letterAnswered: WriteMail = async ({ trx }, about) => {
  const row =
    about.kind === "concern"
      ? await trx
          .selectFrom("concern_report as x")
          .innerJoin("roastery as r", "r.id", "x.roastery_id")
          .select(["x.id", "x.email", "x.answer as body", "r.name"])
          .where("x.id", "=", about.id ?? "")
          .executeTakeFirst()
      : await trx
          .selectFrom("listing_report as x")
          .innerJoin("listing as l", "l.id", "x.listing_id")
          .select((e) => [
            "x.id",
            "x.email",
            "l.name",
            // A wish that a page goes is answered in our own words, or by taking it down.
            e
              .case()
              .when("x.kind", "=", "remove_my_page")
              .then(e.ref("x.answer"))
              .else(e.fn.coalesce("x.answer", e.val(PAGE_IS_RIGHT)))
              .end()
              .as("body"),
          ])
          .where("x.id", "=", about.id ?? "")
          .executeTakeFirst();
  if (!row?.email || !row.body) return [];
  return [
    {
      to: row.email,
      key: `letter_answered:${row.id}`,
      timeZone: OUR_TIME_ZONE,
      mail: mails.ourAnswer({ body: row.body, url: null, about: row.name }),
    },
  ];
};

export const problemMails = {
  refund: refundMail,
  report_got: reportGot,
  problem_solved: problemSolved,
  said_no: saidNo,
  bag_found: bagFound,
  do_not_drink: doNotDrink,
  left_all_the_same: leftAllTheSame,
  false_alarm: falseAlarm,
  batch_not_right: batchNotRight,
  our_answer: talkMail("us"),
  letter_answered: letterAnswered,
  line_from_shop: talkMail("roastery"),
} satisfies Record<string, WriteMail>;
