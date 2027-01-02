import {
  CANNOT_LEAVE,
  GRAMS_PER_POUND,
  type OrderForMail,
  placesInRoast,
  planned,
  SOMETHING_IS_OPEN,
} from "@eightblocks/adapters";
import {
  addDays,
  atLocal,
  bagOf,
  isInTheShop,
  isUnderWay,
  localTime,
  placeOf,
  plainDate,
  weekday,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { MailContext } from "./mail-room";
import { oneOrder, waitsForRoast } from "./order-mails";
import {
  type About,
  about,
  at,
  midnight,
  nameOf,
  people,
  person,
  quietly,
  type Rest,
  type Shop,
  shopRow,
  type WriteTeam,
} from "./team-base";

// To the team of a shop: what an order, a bag, a box or a batch needs from it (docs/JOBS_AND_MESSAGES.md, part 3).

const shopOf = (o: OrderForMail): Shop => ({
  id: o.shopId,
  name: o.shop,
  slug: o.shopSlug,
  timeZone: o.timeZone,
  today: o.today,
});
export const aboutOrder =
  (
    write: (o: OrderForMail, a: About, context: MailContext) => Promise<Rest | null> | Rest | null,
  ): WriteTeam =>
  async (context, a) => {
    const order = await oneOrder(context, a.orderId);
    if (!order) return [];
    const one = await write(order, a, context);
    return one ? [at(shopOf(order), one)] : [];
  };
/** `here:<arrival>`: both rounds and every new press of one person stand at one place. */
export const somebodyIsHere: WriteTeam = async (context, a) => {
  const { trx } = context;
  const here = await trx
    .selectFrom("arrival as a")
    .innerJoin("arrival_order as x", "x.arrival_id", "a.id")
    .innerJoin("orders as o", "o.id", "x.order_id")
    .select(["a.id", "a.kind", "a.rang_at", "a.seen_at", "a.ended_at", "o.id as order_id"])
    .where("a.id", "=", a.arrivalId ?? "")
    .orderBy("o.placed_at")
    .orderBy("o.number")
    .execute();
  const [first] = here;
  // Somebody has tapped, or this person has pressed once more and that message rings.
  if (!first || first.seen_at || first.ended_at) return [];
  if (a.rang && first.rang_at.toISOString() !== a.rang) return [];
  // They have cancelled it on their phone while they stood there, or it goes in the mail now. Then nobody waits for that bag.
  const orders = (await Promise.all(here.map((h) => oneOrder(context, h.order_id)))).flatMap((o) =>
    o && o.get === "pickup" && isInTheShop(o.state) ? [o] : [],
  );
  const [order] = orders;
  if (!order) return [];
  const shop = shopOf(order);
  const name = w.shortName(order.counterName);
  const all = orders.flatMap((o) => o.bags);
  // Nobody looks for the bag of a stopped roast, as on the screen of a tablet.
  const goes = all.filter((b) => !b.stays);
  const bags = goes.length > 0 ? goes : all;
  const isDoor = first.kind === "door";
  const words = isDoor
    ? w.teamNotices.closed_door({ ...shop, name, opensAt: openedAt(order, context.now).toISOString() })
    : first.kind === "not_found"
      ? w.teamNotices.nobody_finds_it({ name, bags: bags.reduce((n, b) => n + b.quantity, 0) })
      : w.teamNotices.somebody_is_here({ name, what: w.bagsLine(bags) });
  return [
    at(shop, {
      key: `here:${first.id}`,
      kind: isDoor ? "closed_door" : "here",
      words,
      page: `/orders/${order.number}`,
      // Whoever stands at a closed door is a matter of the owner. At the counter it is one of the shift.
      audience: isDoor ? "leads" : "counter",
      topic: isDoor ? null : "here",
      phones: {
        sound: "rings",
        urgent: true,
        round: `${first.rang_at.getTime()}-${a.round ?? "1"}`,
        until: new Date(first.rang_at.getTime() + 20 * 60_000),
        ...(isDoor
          ? { dayWork: true as const }
          : { shift: a.round === "2" && a.alone === "yes" ? ("everybody" as const) : ("today" as const) }),
      },
      data: { arrival: first.id, orders: orders.map((o) => o.number).join(" ") },
    }),
  ];
};
/** The door should have opened at this moment. */
function openedAt(o: OrderForMail, now: Date): Date {
  const { day, minutes } = localTime(now, o.timeZone);
  const since = o.hours.filter((h) => h.weekday === weekday(day) && h.opens <= minutes).map((h) => h.opens);
  return since.length === 0 ? now : atLocal(day, Math.max(...since), o.timeZone);
}
/** A bag from the shelf is set aside within the first open hour. */
const readyBy = (o: OrderForMail): Date => o.shelfPromise ?? o.placedAt ?? new Date(0);
export const setAside = aboutOrder((o, _, context) => {
  const bags = o.bags.filter((b) => b.fromShelf);
  const [bag] = bags;
  if (!bag || bagOf(o.state) !== "to_come") return null;
  return {
    key: `set_aside:${o.id}`,
    kind: "set_aside",
    words: w.teamNotices.set_aside({
      bags: bags.reduce((n, b) => n + b.quantity, 0),
      coffee: w.eachCoffee(bags).length === 1 ? bag.name : "bags",
      name: w.shortName(o.counterName),
      ...(bags.length < o.bags.length
        ? { until: o.roastOn }
        : o.get === "shipping"
          ? { isBox: true }
          : { by: w.time(readyBy(o), o.timeZone) }),
    }),
    page: `/orders/${o.number}`,
    audience: "counter",
    topic: "sold",
    // In the evening for the next morning: then nobody has to hurry.
    phones: {
      sound: "once",
      shift: "today",
      ...(readyBy(o).getTime() - context.now.getTime() <= 2 * 3_600_000 ? { urgent: true as const } : {}),
    },
    data: { order: o.number },
  };
});
export const doNotHandOver: WriteTeam = async (context, a) => {
  const s = await context.trx
    .selectFrom("batch_stop as s")
    .innerJoin("product as p", "p.id", "s.product_id")
    .select(["s.id", "s.roastery_id", "s.roasted_on", "s.reopened_at", "p.name"])
    .where("s.id", "=", a.stopId ?? "")
    .executeTakeFirst();
  const shop = s && !s.reopened_at ? await shopRow(context, s.roastery_id) : null;
  if (!s || !shop) return [];
  return [
    at(shop, {
      key: `stopped:${s.id}`,
      kind: "stopped",
      words: w.teamNotices.do_not_hand_over({ coffee: s.name, roastedOn: s.roasted_on }),
      page: `/problems/stopped/${s.id}`,
      audience: "counter",
      topic: null,
      phones: { sound: "rings", urgent: true, always: true },
      notFor: a.notFor ?? null,
    }),
  ];
};
/** Only two situations need an answer of the shop: nobody finds the bag, or somebody else got it. */
export const shopQuestion: WriteTeam = async (context, a) => {
  const q = await context.trx
    .selectFrom("shop_question as q")
    .innerJoin("problem_report as r", "r.id", "q.problem_report_id")
    .select(["r.id", "r.order_id", "q.answer_by", "q.answer"])
    .where("r.id", "=", a.reportId ?? "")
    .executeTakeFirst();
  const o = q && !q.answer ? await oneOrder(context, q.order_id) : null;
  if (!q || !o) return [];
  const shop = shopOf(o);
  return [
    at(shop, {
      key: `question:${q.id}`,
      kind: "question",
      words: w.teamNotices.is_it_there({ ...shop, name: o.counterName, until: q.answer_by.toISOString() }),
      page: `/problems/${q.id}`,
      audience: "counter",
      topic: "question",
      phones: { sound: "once", shift: "today", until: q.answer_by },
      data: { report: q.id },
    }),
  ];
};
const MOST_IN_A_NOTICE = 60;
export const didYouRoast: WriteTeam = async (context, a) => {
  const one = await oneOrder(context, a.orderId);
  if (!one) return [];
  const shop = shopOf(one);
  const asked = a.round === "ask_shop";
  // The roast that is asked about. The day of an order can be that of a later one ("one trip", Web 2.8).
  const on = (asked && a.on ? plainDate(a.on) : one.roastOn) ?? one.today;
  const rows = await context.trx
    .selectFrom("orders as o")
    .select(["o.id", "o.number", "o.status", "o.fulfillment", person.as("person")])
    .where("o.roastery_id", "=", one.shopId)
    .where("o.is_test", "=", false)
    .where("o.status", "in", asked ? ["placed", "scheduled"] : ["placed", "scheduled", "roasted"])
    .where((e) =>
      one.roastOn
        ? asked
          ? waitsForRoast(on)
          : e("o.roast_date", "=", one.roastOn)
        : e("o.id", "=", one.id),
    )
    .$if(!asked, (q) => q.where("o.fulfillment", "=", one.get))
    .execute();
  if (rows.length === 0) return [];
  // "Later tonight": until then nobody asks.
  if (asked && one.roastOn) {
    const later = await context.trx
      .selectFrom("roast")
      .select("id")
      .where("roastery_id", "=", one.shopId)
      .where("roast_on", "=", on)
      .where("ask_again_at", ">", context.now)
      .executeTakeFirst();
    if (later) return [];
  }
  // Somebody has said a new time, and it is not over yet.
  if (!asked && one.pickupFrom && one.pickupFrom > context.now) return [];
  const heads = new Set(rows.map((r) => r.person)).size;
  const words = asked
    ? w.teamNotices.did_you_roast({ people: heads })
    : one.get === "pickup"
      ? w.teamNotices.are_they_ready({ people: heads })
      : w.teamNotices.did_they_leave({ boxes: rows.length });
  return [
    at(shop, {
      key: `forgotten:${a.on}:${a.round}:${one.get}${a.again ? `:${a.again}` : ""}`,
      kind: asked ? "did_you_roast" : one.get === "pickup" ? "are_they_ready" : "did_they_leave",
      words,
      page: asked && one.roastOn ? `/roasts/${on}` : "",
      audience: "leads",
      topic: "forgotten",
      phones: {
        sound: "once",
        dayWork: true,
        ...(a.again ? { alsoAtNight: true as const } : {}),
        ...(asked ? { until: midnight(shop) } : {}),
      },
      data: {
        on: one.roastOn ? on : "",
        get: one.get,
        // "Yes, all of them". Apple and Google take only a small message, and with so many somebody looks at the list anyway.
        ...(rows.length <= MOST_IN_A_NOTICE ? { orders: rows.map((r) => r.number).join(" ") } : {}),
      },
    }),
  ];
};
export const noLabelYet = about(async (shop, a, { trx }) => {
  const { n } = await trx
    .selectFrom("orders as o")
    .select((e) => e.fn.countAll<string>().as("n"))
    .where("o.roastery_id", "=", shop.id)
    .where("o.is_test", "=", false)
    .where("o.fulfillment", "=", "shipping")
    .where("o.status", "in", ["placed", "scheduled", "roasted", "ready"])
    .where("o.waits_for_address", "=", false)
    .where("o.leaves_on", "<=", shop.today)
    .where((e) =>
      e.not(
        e.exists(
          e
            .selectFrom("shipment as s")
            .select("s.id")
            .whereRef("s.order_id", "=", "o.id")
            .where("s.status", "=", "label"),
        ),
      ),
    )
    .where((e) => e.not(CANNOT_LEAVE))
    .executeTakeFirstOrThrow();
  if (Number(n) === 0 || a.on !== shop.today) return null;
  return {
    key: `no_label:${a.on}`,
    kind: "no_label",
    words: w.teamNotices.no_label_yet({ boxes: Number(n), mailAt: a.mailAt ?? "", ...shop }),
    page: "/labels",
    audience: "leads",
    topic: "forgotten",
    phones: { sound: "once", dayWork: true, until: new Date(a.mailAt ?? 0) },
  };
});
export const ordersClosed: WriteTeam = async (context, a) => {
  const { trx } = context;
  const r = await trx
    .selectFrom("roast")
    .select(["id", "roast_on", "roastery_id", "status"])
    .where("id", "=", a.roastId ?? "")
    .where("status", "=", "closed")
    .executeTakeFirst();
  const shop = r && (await shopRow(context, r.roastery_id));
  if (!r || !shop) return [];
  // The same amounts as on the page behind it.
  const plan = await context.amongNumbers((numbers) => planned(numbers, context.now, shop.id, r.id));
  const coffees = plan.coffees.filter((c) => c.grams > 0);
  if (coffees.length === 0) return [];
  const machine = await trx
    .selectFrom("roaster_machine")
    .select("batches_an_hour")
    .where("roastery_id", "=", shop.id)
    .executeTakeFirst();
  const batches = machine ? coffees.reduce((n, c) => n + (c.batches?.count ?? 0), 0) : null;
  // The shop may have put them into an order of its own.
  const places = await placesInRoast(trx, shop.id);
  const [first] = [...coffees].sort((x, y) => (places.get(x.id) ?? 1000) - (places.get(y.id) ?? 1000));
  return [
    at(shop, {
      key: `orders_closed:${r.id}`,
      kind: "next_roast",
      words: w.teamNotices.tomorrows_roast({
        on: r.roast_on,
        bags: coffees.reduce((n, c) => n + c.bags, 0),
        greenLb: coffees.reduce((n, c) => n + c.greenGrams, 0) / GRAMS_PER_POUND,
        batches,
        hours: machine && batches && machine.batches_an_hour > 0 ? batches / machine.batches_an_hour : null,
        first: first?.name ?? null,
      }),
      page: `/roasts/${r.roast_on}`,
      audience: "leads",
      topic: "next_roast",
      phones: { sound: "none" },
    }),
  ];
};
export const newOrder = aboutOrder((o, a) => {
  if (!isUnderWay(o.state) || a.because) return null;
  const [bag] = o.bags;
  return {
    key: `order:${o.id}`,
    kind: "new_order",
    words: w.teamNotices.new_order({
      bags: o.bags.reduce((n, b) => n + b.quantity, 0),
      coffee: w.eachCoffee(o.bags).length === 1 && bag ? bag.name : null,
      on: o.roastOn,
      ...shopOf(o),
    }),
    page: `/orders/${o.number}`,
    audience: "leads",
    topic: "new_order",
    phones: quietly,
  };
});
export const businessAsks: WriteTeam = async (context, a) => {
  const { trx } = context;
  if (a.accountId) {
    const c = await trx
      .selectFrom("wholesale_account as a")
      .innerJoin("company as c", "c.id", "a.company_id")
      .select(["a.id", "a.roastery_id", "a.status", "c.name"])
      .where("a.id", "=", a.accountId)
      .executeTakeFirst();
    const shop = c?.status === "asked" ? await shopRow(context, c.roastery_id) : null;
    if (!c || !shop) return [];
    return [
      at(shop, {
        key: `business:${c.id}`,
        kind: "business",
        words: w.teamNotices.business_asks({ company: c.name }),
        page: "/wholesale",
        audience: "leads",
        topic: null,
        phones: { sound: "once" },
      }),
    ];
  }
  const o = await trx
    .selectFrom("wholesale_order as o")
    .innerJoin("company as c", "c.id", "o.company_id")
    .leftJoin("roast as r", "r.id", "o.roast_id")
    .select(["o.id", "o.number", "o.roastery_id", "o.status", "o.roast_on", "r.cutoff_at", "c.name"])
    .select((e) =>
      e
        .selectFrom("wholesale_order_line as l")
        .select((x) => x.fn.sum<number>("l.bags").as("bags"))
        .whereRef("l.order_id", "=", "o.id")
        .as("bags"),
    )
    .where("o.id", "=", a.orderId ?? "")
    .executeTakeFirst();
  const shop = o?.status === "asked" ? await shopRow(context, o.roastery_id) : null;
  if (!o || !shop || !o.roast_on) return [];
  return [
    at(shop, {
      key: `business_order:${o.id}`,
      kind: "business",
      words: o.cutoff_at
        ? w.teamNotices.business_would_like({
            company: o.name,
            bags: Number(o.bags ?? 0),
            on: o.roast_on,
            until: o.cutoff_at.toISOString(),
            ...shop,
          })
        : w.teamNotices.business_asks({ company: o.name }),
      page: "/wholesale",
      audience: "leads",
      topic: null,
      phones: { sound: "once" },
    }),
  ];
};
const WHAT_IS_WRONG: Readonly<Record<string, string>> = {
  wrong_coffee: "got another coffee",
  wrong_grind: "got the wrong grind",
  missing_bag: "misses a bag",
  too_little: "got too little coffee",
  torn_bag: "got a torn bag",
  old_date: "got an old bag",
  burnt_or_stale: "says that the coffee is not good",
  damaged_box: "got a damaged box",
  late: "waits for a late box",
  not_here: "says that the box never came",
  given_to_someone_else: "says that somebody else got the bag",
  shop_closed: "stood at your door",
};
export const shopProblem: WriteTeam = async (context, a) => {
  const o = await oneOrder(context, a.orderId);
  const r = await context.trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status"])
    .where("id", "=", a.reportId ?? "")
    .executeTakeFirst();
  // The question about it has its own notice, and so has a closed door.
  if (!o || !r || r.reason === "shop_closed") return [];
  return [
    at(shopOf(o), {
      key: `problem:${r.id}`,
      kind: "problem",
      words: w.teamNotices.something_is_wrong({
        name: o.counterName,
        what: WHAT_IS_WRONG[r.reason] ?? "says that something is wrong",
      }),
      page: `/problems/${r.id}`,
      audience: "leads",
      topic: "happened",
      phones: quietly,
    }),
  ];
};
export const boxIsBack = aboutOrder((o, a) => ({
  key: `box_back:${a.boxId}`,
  kind: "box_back",
  words: w.teamNotices.box_is_back({ name: o.counterName }),
  page: `/orders/${o.number}`,
  audience: "leads",
  topic: "happened",
  phones: quietly,
}));
export const nobodyCame = aboutOrder((o) =>
  ["still_there", "given_away"].includes(placeOf(o.state).is)
    ? {
        key: `nobody_came:${o.id}`,
        kind: "nobody_came",
        words: w.teamNotices.nobody_came({ name: o.counterName }),
        page: `/orders/${o.number}`,
        audience: "leads",
        topic: "happened",
        phones: quietly,
      }
    : null,
);
export const bagsWait = about(async (shop, a, { trx }) => {
  const { n } = await trx
    .selectFrom("orders as o")
    .innerJoin("order_item as i", "i.order_id", "o.id")
    .select((e) => e.fn.sum<string | null>("i.quantity").as("n"))
    .where("o.roastery_id", "=", shop.id)
    .where("o.status", "=", "ready")
    .where("o.is_test", "=", false)
    .where("o.ready_at", "<", atLocal(addDays(shop.today, -2), 0, shop.timeZone))
    // Somebody has to answer first, or its roast was stopped: nobody comes for it now.
    .where((e) => e.not(SOMETHING_IS_OPEN))
    .executeTakeFirstOrThrow();
  return Number(n) === 0
    ? null
    : {
        key: `bags_wait:${a.since}`,
        kind: "bags_wait",
        words: w.teamNotices.bags_wait({ bags: Number(n) }),
        page: "/orders?show=waiting",
        audience: "leads",
        topic: "happened",
        phones: quietly,
      };
});
export const batchLost = about(async (_shop, a, context) => {
  const b = await context.amongNumbers((numbers) =>
    numbers
      .selectFrom("roast_batch")
      .select(["id", "batch_number", "because", "product_id"])
      .where("id", "=", a.batchId ?? "")
      .executeTakeFirst(),
  );
  const coffee =
    b &&
    (await context.trx
      .selectFrom("product")
      .select("name")
      .where("id", "=", b.product_id)
      .executeTakeFirst());
  if (!b || !coffee) return null;
  return {
    key: `batch_lost:${b.id}`,
    kind: "batch_lost",
    words: w.teamNotices.batch_lost_more({
      coffee: coffee.name,
      number: b.batch_number,
      who: await nameOf(context, a.by),
      because: b.because === null ? null : (w.LOST_BECAUSE[b.because] ?? null),
    }),
    page: "/roasts/log",
    audience: "leads",
    topic: "happened",
    phones: quietly,
  };
});
/** `Jamie`, or `The tablet at the counter` for whatever was tapped there without a name. */
async function whoDid({ trx }: MailContext, userId: string | undefined): Promise<string> {
  if (!userId || userId === "system") return "Somebody";
  const u = await trx
    .selectFrom("auth_user as u")
    .leftJoin("shop_device as d", "d.user_id", "u.id")
    .select(["u.name", "d.id as device", "d.place"])
    .where("u.id", "=", userId)
    .executeTakeFirst();
  if (!u) return "Somebody";
  if (!u.device) return w.firstName(u.name) || "Somebody";
  return u.place ? `Somebody ${w.PLACE_WORDS[u.place]}` : "Somebody";
}
/** Whose bags are roasted since that moment. */
async function peopleOf({ trx }: MailContext, a: About): Promise<number> {
  const row = await trx
    .selectFrom("orders as o")
    .innerJoin("order_event as e", "e.order_id", "o.id")
    .select(people.as("n"))
    .where("o.roast_id", "=", a.roastId ?? "")
    .where("o.status", "not in", ["draft", "placed", "scheduled", "cancelled", "refunded"])
    .where("e.kind", "=", "roasted")
    .where("e.occurred_at", "=", new Date(a.at ?? 0))
    .executeTakeFirst();
  return Number(row?.n ?? 0);
}
/** "23.4 lb in, 19.7 lb out", and only what is different now. */
const weights = (green: string | undefined, roasted: string | undefined): string | null =>
  [green && `${green} lb in`, roasted && `${roasted} lb out`].filter(Boolean).join(", ") || null;
export const somethingChanged = about(async (_shop, a, context) => {
  const o = a.orderId ? await oneOrder(context, a.orderId) : null;
  // Taken back within the ten minutes: then nobody has heard anything.
  const heard = a.what === "roasted" ? await peopleOf(context, a) : null;
  if (heard === 0) return null;
  return {
    key: `changed:${a.id}`,
    kind: "changed",
    words: w.teamNotices.changed({
      who: await whoDid(context, a.by),
      what: a.what ?? "",
      coffee: a.coffee ?? null,
      name: o?.counterName ?? a.name ?? null,
      n: heard ?? Number(a.n ?? 0),
      because: a.because ?? null,
      was: weights(a.inWas, a.outWas),
      is: weights(a.inIs, a.outIs),
    }),
    page: o ? `/orders/${o.number}` : (a.page ?? ""),
    // A manager does not see the list of the team (rule 64).
    audience: a.what === "invite_over" ? "owner" : "leads",
    topic: "happened",
    notFor: a.notFor ?? null,
  };
});
/** They did not come when somebody pressed "Print". Whoever pressed it has gone on with something else by now. */
export const labelsReady = aboutOrder(async (o, a, { trx }) => {
  const label = await trx
    .selectFrom("shipment as s")
    .innerJoin("orders as x", "x.id", "s.order_id")
    .select("s.id")
    .where("x.roastery_id", "=", o.shopId)
    .where("s.status", "=", "label")
    .where("s.created_at", "=", new Date(a.asked ?? 0))
    .executeTakeFirst();
  return label
    ? {
        key: `labels:${a.asked}`,
        kind: "labels",
        words: w.teamNotices.labels_are_there({ ...shopOf(o), since: a.asked ?? "" }),
        page: "/labels/printed",
        audience: "counter",
        topic: null,
        phones: { sound: "once", shift: "today" },
      }
    : null;
});
export const wroteBack = aboutOrder((o, a) => ({
  key: `wrote:${a.talkId}:${a.at}`,
  kind: "happened",
  words: w.teamNotices.wrote_back({ name: o.counterName }),
  page: `/orders/${o.number}`,
  audience: "leads",
  topic: "happened",
  phones: quietly,
}));
/**
 * Somebody of a shop asked us something. Whoever only bought a coffee gets the answer in the app for customers. Nobody knows who asked on a
 * tablet of the shop, so then everybody there may read the answer.
 */
export const weAnswered: WriteTeam = async (context, a) => {
  const talk = await context.trx
    .selectFrom("support_thread as t")
    .leftJoin("shop_device as d", "d.user_id", "t.user_id")
    .select(["t.id", "t.user_id", "t.roastery_id", "d.id as device"])
    .where("t.id", "=", a.talkId ?? "")
    .where("t.order_id", "is", null)
    .executeTakeFirst();
  const shop = talk?.user_id && talk.roastery_id ? await shopRow(context, talk.roastery_id) : null;
  return talk?.user_id && shop
    ? [
        at(shop, {
          key: `our_answer:${talk.id}:${a.at}`,
          kind: "our_answer",
          words: w.teamNotices.we_answered(),
          page: `/talk/${talk.id}`,
          // A tablet asked for the shift. Everybody else has asked for themselves, also whoever does the taxes.
          ...(talk.device ? { audience: "counter" } : { audience: "everybody", person: talk.user_id }),
          topic: null,
          phones: quietly,
        }),
      ]
    : [];
};
