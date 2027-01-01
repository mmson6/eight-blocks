import {
  GRAMS_PER_POUND,
  makeTx,
  type OrderForMail,
  ownStoreStore,
  planned,
  reportFacts,
  shopPeople,
  whoHears,
} from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  ALL_GOALS,
  addDays,
  coffeesIn,
  GOALS,
  KEEP_AFTER_HOLD_DAYS,
  localTime,
  mayShopAnswer,
  OFTEN_WRONG,
  type PlainDate,
  payoutDay,
  placeOf,
  reportAtShop,
  reportNow,
  type StoreDifference,
  SYSTEM,
  scorecardOf,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";
import { inMail, offersOf, oneOrder, waitsForRoast } from "./order-mails";

// What a shop hears about its orders (docs/JOBS_AND_MESSAGES.md, "To an owner: orders and money").

const TEAM = ["owner", "manager"] as const;

const shopUrl = ({ config }: MailContext, slug: string, page = ""): string =>
  `${config.webUrl}${paths.shop(slug)}${page}`;

const EVERYBODY = ["owner", "manager", "staff"] as const;
/** The roast leaves the shelf in the same minute (`safety` in packages/core). */
const UNSAFE: readonly string[] = ["bad_smell_or_mold", "foreign_object", "felt_ill"];

/** What was stopped because of this report. A set has several coffees, and nobody knows yet which of them it was. */
async function stopsOf(
  context: MailContext,
  orderId: string,
  r: { readonly order_item_id: string | null; readonly roasted_on: PlainDate | null },
) {
  const order = await makeTx(context.trx, SYSTEM, context.clock, context.secrets).orders.get({ id: orderId });
  const item = [...order.items, ...order.gone].find((i) => i.id === r.order_item_id);
  const coffees = item ? coffeesIn(item) : [];
  if (coffees.length === 0 || !r.roasted_on) return [];
  return context.trx
    .selectFrom("batch_stop as s")
    .innerJoin("product as p", "p.id", "s.product_id")
    .select(["s.id", "s.roasted_on", "p.name"])
    .where("s.product_id", "in", coffees)
    .where("s.roasted_on", "=", r.roasted_on)
    .where("s.kind", "=", "safety")
    .where("s.reopened_at", "is", null)
    .orderBy("p.name")
    .execute();
}

/**
 * An order as a report about it shows it: only the coffee that it is about, and so many bags of it. Whoever bought two would send the shop to the
 * wrong one otherwise. The order can go on without it by now.
 */
function onlyAbout(
  context: MailContext,
  order: OrderForMail,
  r: { readonly order_item_id: string | null; readonly bags: number },
): mails.OrderInMail {
  const whole = inMail(order, context);
  const one = [...order.bags, ...order.without].find((b) => b.id === r.order_item_id);
  return one ? { ...whole, bags: [{ ...one, quantity: r.bags, photo: context.photo(one.photoKey) }] } : whole;
}

/** One of us has stopped a roast. After a report `shop_problem` says it, and a shop that stops its own knows it. */
const doNotHandOver: WriteMail = async (context, about) => {
  const s = await context.trx
    .selectFrom("batch_stop as s")
    .innerJoin("product as p", "p.id", "s.product_id")
    .innerJoin("roastery as r", "r.id", "s.roastery_id")
    .select(["s.id", "s.roastery_id", "s.roasted_on", "s.reopened_at", "s.kind", "s.stopped_by", "s.message"])
    .select(["p.name", "r.slug", "r.timezone"])
    .where("s.id", "=", about.stopId ?? "")
    .executeTakeFirst();
  if (s?.stopped_by !== "us" || s.reopened_at) return [];
  const people = await shopPeople(context.trx, s.roastery_id, EVERYBODY);
  return people.map((p) => ({
    to: p.email,
    key: `do_not_hand_over:${s.id}`,
    timeZone: s.timezone,
    atOnce: true as const,
    mail: mails.roastStopped({
      stop: {
        coffee: s.name,
        roastedOn: s.roasted_on,
        url: shopUrl(context, s.slug, `/problems/stopped/${s.id}`),
      },
      kind: s.kind,
      because: s.message,
    }),
  }));
};

const shopProblem: WriteMail = async (context, about) => {
  const { trx } = context;
  const order = await oneOrder(context, about.orderId);
  const r = await trx
    .selectFrom("problem_report as r")
    .selectAll("r")
    .where("r.id", "=", about.reportId ?? "")
    .executeTakeFirst();
  if (!order || !r) return [];
  const bag = await trx
    .selectFrom("orders")
    .select(["number", "roast_date"])
    .where("replaces_report_id", "=", r.id)
    .where("status", "!=", "cancelled")
    .executeTakeFirst();
  // The postage of a pickup that became a box was a payment of its own, so it goes back on its own.
  const back = await trx
    .selectFrom("refund")
    .select((e) => e.fn.sum<string>("amount_cents").as("cents"))
    .where("problem_report_id", "=", r.id)
    .where("status", "!=", "failed")
    .executeTakeFirst();
  const box = await trx
    .selectFrom("shipment")
    .select("first_scan_at")
    .where("order_id", "=", order.id)
    .where("first_scan_at", "is not", null)
    .orderBy("first_scan_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const last = await trx
    .selectFrom("order_choice")
    .select(["options", "chosen"])
    .where("order_id", "=", order.id)
    .where("kind", "=", "shop_closed")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const facts = (await reportFacts(trx, [r.id]))(r.id);
  const state = reportAtShop(facts);
  const isUnsafe = UNSAFE.includes(r.reason);
  // It turned up in the meantime, or they took it back. Then there is nothing to hear.
  if (reportNow(facts).is === "closed" && !isUnsafe && !bag && !back?.cents) return [];
  const stops = isUnsafe && r.product_id && r.roasted_on ? await stopsOf(context, order.id, r) : [];
  // Nobody can say that they do not want to hear this.
  const people = isUnsafe
    ? await shopPeople(trx, order.shopId, EVERYBODY)
    : await whoHears(trx, order.shopId, "problem");
  return people.map((p) => ({
    to: p.email,
    key: `shop_problem:${r.id}:${about.silent ? "silent" : "first"}`,
    orderId: order.id,
    timeZone: order.timeZone,
    // Somebody could get ill, so nobody waits for the morning.
    ...(isUnsafe ? { atOnce: true as const } : {}),
    mail: mails.shopProblem(onlyAbout(context, order, r), {
      kind: r.reason,
      newBag: bag ? { number: bag.number, roastOn: bag.roast_date } : null,
      refundCents: Number(back?.cents ?? 0) || null,
      shopPays: r.cost_on === "roastery",
      state,
      mayAnswer: mayShopAnswer(facts),
      ships: order.shipCents !== null,
      isMailed: last?.chosen === "ship" && offersOf(last.options).reportId === r.id,
      silent: about.silent === "yes",
      batch: about.batch === "yes" && !isUnsafe,
      stopped: stops.map((s) => ({
        coffee: s.name,
        roastedOn: s.roasted_on,
        url: shopUrl(context, order.shopSlug, `/problems/stopped/${s.id}`),
      })),
      shippedOn: box?.first_scan_at ? localTime(box.first_scan_at, order.timeZone).day : null,
      wasToLeave: r.reason === "late" && r.cost_on === "roastery" ? order.leavesOn : null,
      url: shopUrl(context, order.shopSlug, `/problems/${r.id}`),
    }),
  }));
};

/** One of us has read both sides after a shop did not agree. */
const bothSidesRead: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const order = await oneOrder(context, about.orderId);
  const r = await trx
    .selectFrom("problem_report")
    .select(["id", "shop_was_right", "shop_settled_text", "shop_settled_cents", "wants"])
    .where("id", "=", about.reportId ?? "")
    .where("shop_settled_at", "is not", null)
    .executeTakeFirst();
  if (!order || !r) return [];
  const bag = await trx
    .selectFrom("orders")
    .select("id")
    .where("replaces_report_id", "=", r.id)
    .where("status", "!=", "cancelled")
    .executeTakeFirst();
  const back = await trx
    .selectFrom("refund")
    .select("id")
    .where("problem_report_id", "=", r.id)
    .executeTakeFirst();
  const people = await whoHears(trx, order.shopId, "problem");
  return people.map((p) => ({
    to: p.email,
    key: `both_sides_read:${r.id}`,
    orderId: order.id,
    timeZone: order.timeZone,
    mail: mails.bothSidesRead(inMail(order, context), {
      shopWasRight: r.shop_was_right === true,
      text: r.shop_settled_text ?? "",
      backCents: r.shop_settled_cents ?? 0,
      payoutOn: payoutDay(localTime(now, order.timeZone).day),
      customerGot: bag ? "new_bag" : back ? "refund" : null,
      url: shopUrl(context, order.shopSlug, `/problems/${r.id}`),
    }),
  }));
};

const shopQuestion: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const q = await trx
    .selectFrom("shop_question as q")
    .innerJoin("problem_report as r", "r.id", "q.problem_report_id")
    .select(["r.id", "r.order_id", "r.order_item_id", "r.bags", "r.reason", "q.answer_by", "q.answer"])
    .where("r.id", "=", about.reportId ?? "")
    .executeTakeFirst();
  const order = q && (await oneOrder(context, q.order_id));
  // Emails were stopped for a day, and nobody can answer it anymore. What was decided has its own letter.
  if (!order || q.answer || q.answer_by <= now) return [];
  const handed = await trx
    .selectFrom("order_event")
    .select("occurred_at")
    .where("order_id", "=", order.id)
    .where("kind", "=", "handed_over")
    .orderBy("occurred_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const people = await shopPeople(trx, order.shopId, ["owner", "manager", "staff"]);
  return people.map((p) => ({
    to: p.email,
    key: `shop_question:${q.id}`,
    orderId: order.id,
    // Somebody may stand at the counter right now.
    atOnce: true as const,
    timeZone: order.timeZone,
    mail: mails.shopQuestion(onlyAbout(context, order, q), {
      kind: q.reason,
      handedOverAt: handed?.occurred_at.toISOString() ?? null,
      answerBy: q.answer_by.toISOString(),
      url: shopUrl(context, order.shopSlug, `/problems/${q.id}`),
    }),
  }));
};

const nobodyCame: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  if (!order || !["still_there", "given_away"].includes(placeOf(order.state).is)) return [];
  const people = await shopPeople(context.trx, order.shopId, TEAM);
  return people.map((p) => ({
    to: p.email,
    key: `nobody_came:${order.id}`,
    orderId: order.id,
    timeZone: order.timeZone,
    mail: mails.nobodyCame(inMail(order, context), {
      receivesCents: order.isNewBag ? null : order.money.shopGets,
      paidOn: payoutDay(order.holdUntil ?? order.today),
      keepUntil: addDays(order.holdUntil ?? order.today, KEEP_AFTER_HOLD_DAYS),
      url: shopUrl(context, order.shopSlug, `/orders/${order.number}`),
    }),
  }));
};

/** One question for the shop, however many orders wait for the answer. */
const didYouRoast: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const one = await oneOrder(context, about.orderId);
  if (!one) return [];
  const asked = about.round === "ask_shop";
  const rows = await trx
    .selectFrom("orders as o")
    .innerJoin("order_item as i", "i.order_id", "o.id")
    .leftJoin("roast as r", "r.id", "i.roast_id")
    .select((e) => ["o.id", "o.status", "o.fulfillment", e.fn.sum<number>("i.quantity").as("bags")])
    .where("o.roastery_id", "=", one.shopId)
    .where("o.is_test", "=", false)
    .where("o.status", "in", ["placed", "scheduled", "roasted"])
    .where((e) =>
      one.roastOn
        ? asked && about.on
          ? waitsForRoast(about.on)
          : e("o.roast_date", "=", one.roastOn)
        : e("o.id", "=", one.id),
    )
    // Of an order with bags from two roasts only those of this one.
    .$if(asked && one.roastOn !== null, (q) =>
      q.where("i.roasted_on", "is", null).where("r.roast_on", "=", about.on as never),
    )
    .groupBy(["o.id", "o.status", "o.fulfillment"])
    .execute();
  const waiting = rows.filter((r) => (asked ? r.status !== "roasted" : r.fulfillment === one.get));
  if (waiting.length === 0) return [];
  const people = await shopPeople(trx, one.shopId, ["owner", "manager", "staff"]);
  const plan = one.roastOn ? `/roasts/${about.on ?? one.roastOn}` : "";
  return people.map((p) => ({
    to: p.email,
    key: `did_you_roast:${one.shopId}:${about.on}:${about.round}:${one.get}${about.again ? `:${about.again}` : ""}`,
    timeZone: one.timeZone,
    mail: mails.didYouRoast({
      what: asked ? "roast" : one.get === "pickup" ? "ready" : "left",
      bags: waiting.reduce((n, r) => n + Number(r.bags), 0),
      orders: waiting.length,
      on: about.on ?? one.today,
      today: localTime(now, one.timeZone).day,
      pickups: waiting.some((r) => r.fulfillment === "pickup"),
      pickupFrom: one.pickupFrom ? w.deadline(one.pickupFrom, one.timeZone, one.today) : null,
      pickupIsOver: one.pickupFrom !== null && one.pickupFrom <= now,
      leavesOn: one.leavesOn,
      answerHours: one.promises.shopHours,
      url: shopUrl(context, one.shopSlug, asked ? plan : ""),
    }),
  }));
};

/** One letter for all labels that were asked for with the same press, if any of them is still to be printed. */
const labelsReady: WriteMail = async (context, about) => {
  const { trx } = context;
  const one = await oneOrder(context, about.orderId);
  if (!one) return [];
  const labels = await trx
    .selectFrom("shipment as s")
    .innerJoin("orders as o", "o.id", "s.order_id")
    .select("s.id")
    .where("o.roastery_id", "=", one.shopId)
    .where("s.status", "=", "label")
    .where("s.created_at", "=", new Date(about.asked ?? 0))
    .execute();
  if (labels.length === 0) return [];
  const people = await shopPeople(trx, one.shopId, ["owner", "manager", "staff"]);
  return people.map((p) => ({
    to: p.email,
    key: `labels_ready:${one.shopId}:${about.asked}`,
    timeZone: one.timeZone,
    mail: mails.labelsReady({
      count: labels.length,
      url: shopUrl(context, one.shopSlug, "/labels/printed"),
    }),
  }));
};

const BOXES_IN_A_LETTER = 5;
const boxesMeasured: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const shop = await trx
    .selectFrom("roastery")
    .select(["id", "slug", "timezone"])
    .where("id", "=", about.shopId ?? "")
    .executeTakeFirst();
  if (!shop) return [];
  const sizeOf = (l: number | null, w: number | null, h: number | null) =>
    l && w && h ? { length: l, width: w, height: h } : null;
  const rows = await trx
    .selectFrom("postage_correction as c")
    .innerJoin("shipment as s", "s.id", "c.shipment_id")
    .innerJoin("orders as o", "o.id", "s.order_id")
    .select(["o.number", "c.amount_cents", "c.grams as found_grams", "s.grams"])
    .select(["c.length_in as found_length", "c.width_in as found_width", "c.height_in as found_height"])
    .select(["s.length_in", "s.width_in", "s.height_in"])
    .where("c.roastery_id", "=", shop.id)
    .where("c.amount_cents", ">", 0)
    .where("c.created_at", ">", new Date(now.getTime() - OFTEN_WRONG.days * 86_400_000))
    .orderBy("c.created_at", "desc")
    .execute();
  if (rows.length < OFTEN_WRONG.boxes) return [];
  const people = await shopPeople(trx, shop.id, ["owner", "manager", "staff"]);
  return people.map((p) => ({
    to: p.email,
    key: `boxes_measured:${shop.id}:${about.at}`,
    timeZone: shop.timezone,
    mail: mails.boxesMeasured({
      count: rows.length,
      boxes: rows.slice(0, BOXES_IN_A_LETTER).map((r) => ({
        number: r.number,
        label: w.parcel(r.grams, sizeOf(r.length_in, r.width_in, r.height_in)),
        found: w.parcel(r.found_grams, sizeOf(r.found_length, r.found_width, r.found_height)),
      })),
      cents: rows.reduce((n, r) => n + r.amount_cents, 0),
      days: OFTEN_WRONG.days,
      url: shopUrl(context, shop.slug, "/labels"),
    }),
  }));
};

const beforeRoast: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const roast = await trx
    .selectFrom("roast as x")
    .innerJoin("roastery as r", "r.id", "x.roastery_id")
    .select(["x.id", "x.roast_on", "r.id as shop_id", "r.slug", "r.timezone"])
    .where("x.id", "=", about.roastId ?? "")
    .executeTakeFirst();
  if (!roast || roast.roast_on < localTime(now, roast.timezone).day) return [];
  // The same amounts as on the page: with what businesses ordered, what the shop has added itself, and each coffee of a set.
  const { coffees } = await context.amongNumbers((numbers) => planned(numbers, now, roast.shop_id, roast.id));
  const lines = coffees.filter((c) => c.grams > 0);
  if (lines.length === 0) return [];
  const pounds = (of: (c: (typeof lines)[number]) => number) =>
    lines.reduce((n, c) => n + of(c), 0) / GRAMS_PER_POUND;
  const people = await shopPeople(trx, roast.shop_id, ["owner", "manager", "staff"]);
  return people.map((p) => ({
    to: p.email,
    key: `before_roast:${roast.id}`,
    timeZone: roast.timezone,
    mail: mails.beforeRoast({
      on: roast.roast_on,
      today: localTime(now, roast.timezone).day,
      lines: lines.map((l) => ({ name: l.name, pounds: l.grams / GRAMS_PER_POUND })),
      bags: lines.reduce((n, l) => n + l.bags, 0),
      business: pounds((c) => c.businessGrams),
      added: pounds((c) => c.extra.website + c.extra.wholesale + c.extra.shelf),
      planUrl: shopUrl(context, roast.slug, `/roasts/${roast.roast_on}`),
    }),
  }));
};

const ordersPaused: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const shop = await trx
    .selectFrom("roastery")
    .select(["id", "slug", "name", "status", "timezone", "paused_at", "paused_until"])
    .where("id", "=", about.roasteryId ?? "")
    .executeTakeFirst();
  if (shop?.status !== "paused" || !shop.paused_at) return [];
  const { at, until } = { at: shop.paused_at.toISOString(), until: shop.paused_until };
  const open = await trx
    .selectFrom("orders")
    .select((e) => e.fn.countAll<number>().as("n"))
    .where("roastery_id", "=", shop.id)
    .where("status", "in", ["placed", "scheduled"])
    .where("is_test", "=", false)
    .executeTakeFirstOrThrow();
  const people = await shopPeople(trx, shop.id, ["owner"]);
  return people.map((p) => ({
    to: p.email,
    key: `orders_paused:${shop.id}:${about.at}:${about.again ?? about.changed ?? "first"}`,
    timeZone: shop.timezone,
    ...(about.again ? {} : { atOnce: true as const }),
    mail: mails.ordersPaused({
      shop: shop.name,
      at,
      until,
      timeZone: shop.timezone,
      today: localTime(now, shop.timezone).day,
      open: Number(open.n),
      again: about.again === "yes",
      changed: about.changed === "yes",
      url: shopUrl(context, shop.slug),
    }),
  }));
};

const storeChanged: WriteMail = async (context, about) => {
  const { trx } = context;
  const shop = await trx
    .selectFrom("roastery")
    .select(["id", "slug", "timezone"])
    .where("id", "=", about.roasteryId ?? "")
    .executeTakeFirst();
  if (!shop) return [];
  const waiting = (await ownStoreStore(trx, { kind: "system" }).waiting(shop.id)).map((c) => c.difference);
  if (waiting.length === 0) return [];
  const names = (kind: StoreDifference["kind"]) => [
    ...new Set(waiting.flatMap((d) => (d.kind === kind && d.kind !== "new_coffee" ? [d.name] : []))),
  ];
  const people = await shopPeople(trx, shop.id, ["owner", "manager"]);
  return people.map((p) => ({
    to: p.email,
    key: `store_changed:${shop.id}:${about.at}`,
    timeZone: shop.timezone,
    mail: mails.storeChanged({
      prices: names("price"),
      soldOut: names("sold_out"),
      back: names("back"),
      gone: names("gone"),
      fresh: waiting.filter((d) => d.kind === "new_coffee").length,
      url: shopUrl(context, shop.slug, "/coffees/changed"),
    }),
  }));
};

/** The scorecard changed something last night (Web 13.3). */
const scorecard: WriteMail = async (context, about) => {
  const { trx, now, clock, secrets } = context;
  const id = about.roasteryId ?? "";
  const { saved, card } = await scorecardOf(makeTx(trx, SYSTEM, clock, secrets), id, now);
  const what = about.what as Parameters<typeof mails.scorecard>[0]["what"];
  // It is good again before anybody read it.
  if (what !== "back" && (!saved || saved.standing === "good" || saved.standing === "too_new")) return [];
  const { goals, answerMinutes } = card.score;
  const least = (goal: "on_time" | "answers") => ({
    you: w.reached(goals[goal].bps ?? 0, GOALS[goal].atLeast, "more"),
    goal: w.orMore(GOALS[goal].atLeast),
  });
  const most = (goal: "cancelled" | "mistakes") => ({
    you: w.reached(goals[goal].bps ?? 0, GOALS[goal].atMost, "less"),
    goal: w.orLess(GOALS[goal].atMost),
  });
  const inTime = least("answers");
  const rows = {
    on_time: least("on_time"),
    cancelled: most("cancelled"),
    mistakes: most("mistakes"),
    answers: {
      ...inTime,
      you: `in time ${inTime.you}${answerMinutes === null ? "" : `, mostly after ${w.answeredIn(answerMinutes)}`}`,
    },
  };
  const shop = await trx
    .selectFrom("roastery")
    .select(["slug", "timezone"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const people = await shopPeople(trx, id, TEAM);
  return people.map((p) => ({
    to: p.email,
    key: `scorecard:${id}:${what}:${about.day}`,
    timeZone: shop.timezone,
    mail: mails.scorecard({
      what,
      missed: ALL_GOALS.filter((g) => !goals[g].met).map((g) => ({ name: w.GOALS[g], ...rows[g] })),
      url: shopUrl(context, shop.slug, "/scorecard"),
    }),
  }));
};

export const shopMails = {
  store_changed: storeChanged,
  orders_paused: ordersPaused,
  shop_problem: shopProblem,
  do_not_hand_over: doNotHandOver,
  both_sides_read: bothSidesRead,
  shop_question: shopQuestion,
  nobody_came: nobodyCame,
  did_you_roast: didYouRoast,
  labels_ready: labelsReady,
  boxes_measured: boxesMeasured,
  before_roast: beforeRoast,
  scorecard,
} satisfies Record<string, WriteMail>;
