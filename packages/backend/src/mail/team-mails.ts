import { CANNOT_LEAVE, type OrderForMail, SOMETHING_IS_OPEN } from "@eightblocks/adapters";
import {
  addDays,
  atLocal,
  batchesFor,
  cashPage,
  certificateUntil,
  incomeTaxPage,
  localTime,
  type OpenNumbers,
  type PlainDate,
  plainDate,
  salesTaxPage,
  weekday,
  weekPage,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import { sql } from "kysely";
import type { MailContext } from "./mail-room";
import { oneOrder, waitsForRoast } from "./order-mails";
import type { ForTheTeam } from "./team-room";

// Which message shows what on the phones of a team, and in "What happened" (docs/JOBS_AND_MESSAGES.md, part 3, "To the team of a shop").
// Many of them are emails, too. Like those, each reads what is true at the moment: nothing comes back when it is not true anymore, and then
// it also leaves the phones on which it stands (`over` in team-room.ts).

type About = Readonly<Record<string, string>>;
export type WriteTeam = (context: MailContext, about: About) => Promise<ForTheTeam[]>;
type Rest = Omit<ForTheTeam, "shopId" | "shop" | "timeZone" | "opens"> & { readonly page?: string };

interface Shop {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly timeZone: string;
  readonly today: PlainDate;
}
const at = (shop: Shop, { page = "", ...rest }: Rest): ForTheTeam => ({
  ...rest,
  shopId: shop.id,
  shop: shop.name,
  timeZone: shop.timeZone,
  opens: `/roaster/${shop.slug}${page}`,
});
async function shopRow({ trx, now }: MailContext, id: string | undefined): Promise<Shop | null> {
  const r = await trx
    .selectFrom("roastery")
    .select(["id", "name", "slug", "timezone"])
    .where("id", "=", id ?? "")
    .where("status", "!=", "offboarded")
    .executeTakeFirst();
  if (!r) return null;
  const today = localTime(now, r.timezone).day;
  return { id: r.id, name: r.name, slug: r.slug, timeZone: r.timezone, today };
}
const shopOf = (o: OrderForMail): Shop => ({
  id: o.shopId,
  name: o.shop,
  slug: o.shopSlug,
  timeZone: o.timeZone,
  today: o.today,
});
/** In the evening it leaves the lock screens by itself, because it says "today". */
const midnight = (shop: Shop): Date => atLocal(addDays(shop.today, 1), 0, shop.timeZone);
const nameOf = async ({ trx }: MailContext, userId: string | undefined): Promise<string | null> => {
  if (!userId) return null;
  const u = await trx.selectFrom("auth_user").select("name").where("id", "=", userId).executeTakeFirst();
  return u?.name ? w.firstName(u.name) : null;
};
/** Somebody with two orders is one person, also without an account (`personOf` in the core). */
const person = sql<string>`coalesce(o.user_id::text, (select c.guest_email::text from checkout c where c.id = o.checkout_id),
  o.checkout_id::text)`;
const people = sql<string>`count(distinct ${person})`;
/** Only a line for the owner and the manager, without a sound. */
const quietly = { sound: "none" } as const;

/** For most messages: one shop, one notice. */
const about =
  (
    write: (shop: Shop, a: About, context: MailContext) => Promise<Rest | null> | Rest | null,
    idOf: (a: About) => string | undefined = (a) => a.roasteryId ?? a.shopId,
  ): WriteTeam =>
  async (context, a) => {
    const shop = await shopRow(context, idOf(a));
    const one = shop && (await write(shop, a, context));
    return one ? [at(shop, one)] : [];
  };
const aboutOrder =
  (
    write: (o: OrderForMail, a: About, context: MailContext) => Promise<Rest | null> | Rest | null,
  ): WriteTeam =>
  async (context, a) => {
    const order = await oneOrder(context, a.orderId);
    if (!order) return [];
    const one = await write(order, a, context);
    return one ? [at(shopOf(order), one)] : [];
  };

// ---- Somebody waits -----------------------------------------------------------------------------

/** `here:<arrival>`: both rounds and every new press of one person stand at one place. */
const somebodyIsHere: WriteTeam = async (context, a) => {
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
    o && o.get === "pickup" && !["cancelled", "refunded", "fulfilled"].includes(o.status) ? [o] : [],
  );
  const [order] = orders;
  if (!order) return [];
  const shop = shopOf(order);
  const name = w.shortName(order.counterName);
  const bags = orders.flatMap((o) => o.bags);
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
const setAside = aboutOrder((o, _, context) => {
  const bags = o.bags.filter((b) => b.fromShelf);
  const [bag] = bags;
  if (!bag || !["placed", "scheduled"].includes(o.status)) return null;
  return {
    key: `set_aside:${o.id}`,
    kind: "set_aside",
    words: w.teamNotices.set_aside({
      bags: bags.reduce((n, b) => n + b.quantity, 0),
      coffee: bags.length === 1 ? bag.name : "bags",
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

const doNotHandOver: WriteTeam = async (context, a) => {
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
      audience: "everybody",
      topic: null,
      phones: { sound: "rings", urgent: true, always: true },
      notFor: a.notFor ?? null,
    }),
  ];
};

// ---- A question, or a button that nobody pressed ------------------------------------------------

/** Only two situations need an answer of the shop: nobody finds the bag, or somebody else got it. */
const shopQuestion: WriteTeam = async (context, a) => {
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
const didYouRoast: WriteTeam = async (context, a) => {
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

const noLabelYet = about(async (shop, a, { trx }) => {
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

// ---- The shop and its devices -------------------------------------------------------------------

const tabletIsSilent: WriteTeam = async (context, a) => {
  const d = await context.trx
    .selectFrom("shop_device")
    .select(["id", "roastery_id", "place", "seen_at", "signed_out_at", "is_behind"])
    .where("id", "=", a.deviceId ?? "")
    .executeTakeFirst();
  if (!d || d.signed_out_at || d.is_behind) return [];
  // It is back.
  if (d.seen_at && context.now.getTime() - d.seen_at.getTime() < 2 * 60_000) return [];
  const shop = await shopRow(context, d.roastery_id ?? undefined);
  if (!shop || a.on !== shop.today) return [];
  return [
    at(shop, {
      key: `silent:${d.id}:${a.on}`,
      kind: "tablet_silent",
      words: w.teamNotices.tablet_is_silent({ place: d.place }),
      page: "/team/devices",
      audience: "leads",
      topic: null,
      phones: { sound: "once", until: midnight(shop) },
    }),
  ];
};
const nobodyTaps = about((_, a) => ({
  key: `nobody_taps:${a.on}`,
  kind: "nobody_taps",
  words: w.teamNotices.nobody_taps({ people: 3 }),
  page: "/team/devices",
  audience: "leads",
  topic: null,
  phones: { sound: "once" },
}));

const isItYou: WriteTeam = async (context, a) => {
  const ask = await context.trx
    .selectFrom("its_me as i")
    .innerJoin("shop_device as d", "d.id", "i.device_id")
    .select(["i.id", "i.user_id", "i.until", "i.answer", "d.roastery_id", "d.place", "d.kind", "d.platform"])
    .where("i.id", "=", a.askId ?? "")
    .executeTakeFirst();
  if (!ask || ask.answer || ask.until <= context.now) return [];
  const shop = await shopRow(context, ask.roastery_id ?? undefined);
  if (!shop) return [];
  const device = ask.kind === "phone" ? "phone" : ask.platform === "ios" ? "iPad" : "tablet";
  return [
    at(shop, {
      key: `its_me:${ask.id}`,
      kind: "its_me",
      words: w.teamNotices.is_it_you({ place: ask.place, device }),
      audience: "counter",
      person: ask.user_id,
      topic: null,
      phones: { sound: "once", urgent: true, until: ask.until },
      data: { ask: ask.id },
      inTheList: false,
    }),
  ];
};
/** A page goes to their own phone. A file with amounts goes only to their inbox. */
const goOnHere: WriteTeam = async (context, a) => {
  const shop = await shopRow(context, a.shopId);
  if (!shop || a.what === "file") return [];
  const device = await context.trx
    .selectFrom("shop_device")
    .select("place")
    .where("user_id", "=", a.device ?? "")
    .executeTakeFirst();
  return [
    at(shop, {
      key: `go_on:${a.userId}:${a.at}`,
      kind: "go_on",
      words: w.teamNotices.go_on_here({ place: device?.place ?? null }),
      page: a.to ?? "",
      audience: "counter",
      person: a.userId ?? "",
      topic: null,
      phones: { sound: "once", until: new Date(context.now.getTime() + 3_600_000) },
      inTheList: false,
    }),
  ];
};
const openTheAppOnce: WriteTeam = async (context, a) => {
  const d = await context.trx
    .selectFrom("device as d")
    .innerJoin("roastery_member as m", "m.user_id", "d.user_id")
    .select(["d.id", "d.user_id", "m.roastery_id"])
    .where("d.id", "=", a.deviceId ?? "")
    .where("d.warned_at", "is not", null)
    .limit(1)
    .executeTakeFirst();
  const shop = d && (await shopRow(context, d.roastery_id));
  if (!d || !shop) return [];
  return [
    at(shop, {
      key: `open_once:${d.id}:${a.on}`,
      kind: "open_once",
      words: w.teamNotices.open_the_app_once({ shop: shop.name }),
      audience: "counter",
      person: d.user_id,
      topic: null,
      phones: { sound: "none" },
      inTheList: false,
    }),
  ];
};
const closesEarly = about(async (shop, a, context) => {
  const d = await context.trx
    .selectFrom("other_day")
    .select(["is_closed", "opens", "closes"])
    .where("roastery_id", "=", shop.id)
    .where("day", "=", plainDate(a.on ?? shop.today))
    .executeTakeFirst();
  if (!d || a.on !== shop.today || (!d.is_closed && d.closes === null && d.opens === null)) return null;
  const { n } = await context.trx
    .selectFrom("orders as o")
    .select(people.as("n"))
    .where("o.roastery_id", "=", shop.id)
    .where("o.status", "=", "ready")
    .where("o.is_test", "=", false)
    .executeTakeFirstOrThrow();
  return {
    key: `other_hours:${a.on}:${a.at}`,
    kind: "closes_early",
    words: w.teamNotices.closes_early({
      who: (await nameOf(context, a.by)) ?? "Somebody",
      closes: d.closes === null ? null : atLocal(shop.today, d.closes, shop.timeZone).toISOString(),
      people: Number(n),
      ...shop,
    }),
    page: "/days/off",
    audience: "leads",
    topic: "happened",
    phones: { sound: "once", until: midnight(shop) },
    notFor: a.notFor ?? null,
  };
});

// ---- The work of the next days ------------------------------------------------------------------

const GRAMS_PER_POUND = 453.592;
/** A medium roast. For a coffee that nobody has weighed yet. */
const USUAL_LOSS_BPS = 1500;
const ordersClosed: WriteTeam = async (context, a) => {
  const { trx } = context;
  const r = await trx
    .selectFrom("roast")
    .select(["id", "roast_on", "roastery_id", "status"])
    .where("id", "=", a.roastId ?? "")
    .where("status", "=", "closed")
    .executeTakeFirst();
  const shop = r && (await shopRow(context, r.roastery_id));
  if (!r || !shop) return [];
  const { rows } = await sql<{ id: string; name: string; bags: number; grams: number }>`
    select p.id, p.name, sum(i.quantity)::int as bags, sum(i.quantity * coalesce(i.grams, 340))::int as grams
    from order_item i join orders o on o.id = i.order_id join product_variant v on v.id = i.product_variant_id
    join product p on p.id = v.product_id
    where i.roast_id = ${r.id} and not o.is_test and o.status in ('placed', 'scheduled')
    group by p.id, p.name order by grams desc`.execute(trx);
  if (rows.length === 0) return [];
  const losses = await context.amongNumbers((numbers) =>
    numbers
      .selectFrom("coffee_loss")
      .select(["product_id", "loss_bps"])
      .where("roastery_id", "=", shop.id)
      .execute(),
  );
  const lossOf = (id: string) => losses.find((l) => l.product_id === id)?.loss_bps ?? USUAL_LOSS_BPS;
  const green = rows.map((c) => c.grams / (1 - lossOf(c.id) / 10_000) / GRAMS_PER_POUND);
  const machine = await trx
    .selectFrom("roaster_machine")
    .select(["largest_batch_lb", "smallest_batch_lb", "batches_an_hour"])
    .where("roastery_id", "=", shop.id)
    .executeTakeFirst();
  const batches = machine
    ? green.reduce(
        (n, lb) =>
          n + batchesFor(lb, Number(machine.largest_batch_lb), Number(machine.smallest_batch_lb)).count,
        0,
      )
    : null;
  return [
    at(shop, {
      key: `orders_closed:${r.id}`,
      kind: "next_roast",
      words: w.teamNotices.tomorrows_roast({
        on: r.roast_on,
        bags: rows.reduce((n, c) => n + c.bags, 0),
        greenLb: green.reduce((n, lb) => n + lb, 0),
        batches,
        hours: machine && batches && machine.batches_an_hour > 0 ? batches / machine.batches_an_hour : null,
        first: rows[0]?.name ?? null,
      }),
      page: `/roasts/${r.roast_on}`,
      audience: "leads",
      topic: "next_roast",
      phones: { sound: "none" },
    }),
  ];
};
const newOrder = aboutOrder((o, a) => {
  if (o.status === "cancelled" || a.because) return null;
  const [bag] = o.bags;
  return {
    key: `order:${o.id}`,
    kind: "new_order",
    words: w.teamNotices.new_order({
      bags: o.bags.reduce((n, b) => n + b.quantity, 0),
      coffee: o.bags.length === 1 && bag ? bag.name : null,
      on: o.roastOn,
      ...shopOf(o),
    }),
    page: `/orders/${o.number}`,
    audience: "leads",
    topic: "new_order",
    phones: quietly,
  };
});
const businessAsks: WriteTeam = async (context, a) => {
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

// ---- Something happened to a bag, a box or a batch ----------------------------------------------

const WHAT_IS_WRONG: Readonly<Record<string, string>> = {
  wrong_coffee: "got another coffee",
  wrong_grind: "got the wrong grind",
  missing_bag: "misses a bag",
  too_little: "got too little coffee",
  torn_bag: "got a torn bag",
  old_date: "got an old bag",
  burnt_or_stale: "says that the coffee is not good",
  damaged_box: "got a damaged box",
  not_here: "says that the box never came",
  given_to_someone_else: "says that somebody else got the bag",
  shop_closed: "stood at your door",
};
const shopProblem: WriteTeam = async (context, a) => {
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
const boxIsBack = aboutOrder((o, a) => ({
  key: `box_back:${a.boxId}`,
  kind: "box_back",
  words: w.teamNotices.box_is_back({ name: o.counterName }),
  page: `/orders/${o.number}`,
  audience: "leads",
  topic: "happened",
  phones: quietly,
}));
const nobodyCame = aboutOrder((o) =>
  o.status === "expired"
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
const bagsWait = about(async (shop, a, { trx }) => {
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
const batchLost = about(async (_shop, a, context) => {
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
const somethingChanged = about(async (_shop, a, context) => {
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

// ---- Weeks, money and dates ---------------------------------------------------------------------

const money = (
  key: (a: About, shop: Shop) => string,
  words: (a: About, shop: Shop) => w.NoticeWords | null,
  page: string,
  topic: "week" | "money" | "payout" = "money",
  audience: "leads" | "owner" = "leads",
): WriteTeam =>
  about((shop, a) => {
    const said = words(a, shop);
    return said
      ? { key: key(a, shop), kind: topic, words: said, page, audience, topic, phones: quietly }
      : null;
  });
const payout =
  (words: () => w.NoticeWords, isStill: (status: string) => boolean): WriteTeam =>
  async (context, a) => {
    const p = await context.trx
      .selectFrom("payout as p")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["p.id", "p.roastery_id", "p.status", "p.tries"])
      // The money of somebody who has sold the roastery goes to their bank. The team has nothing to do with it.
      .whereRef("r.stripe_account_id", "=", "p.stripe_account_id")
      .where("p.id", "=", a.payoutId ?? "")
      .executeTakeFirst();
    const shop = p && isStill(p.status) ? await shopRow(context, p.roastery_id) : null;
    return p && shop
      ? [
          at(shop, {
            key: `payout:${p.id}:${p.tries}:${p.status === "failed" ? "back" : "out"}`,
            kind: "payout",
            words: words(),
            page: `/payouts/${p.id}`,
            audience: "leads",
            topic: "payout",
            phones: quietly,
          }),
        ]
      : [];
  };

// ---- The team, and what would stop orders -------------------------------------------------------

/** They have no switch, like their emails: whoever does nothing here cannot sell. */
const house = (
  key: (a: About, shop: Shop) => string,
  words: (a: About, shop: Shop, context: MailContext) => Promise<w.NoticeWords | null> | w.NoticeWords | null,
  page: string,
  how: { readonly audience: "leads" | "owner"; readonly sound: "once" | "none"; readonly kind: string },
): WriteTeam =>
  about(async (shop, a, context) => {
    const said = await words(a, shop, context);
    return said
      ? {
          key: key(a, shop),
          kind: how.kind,
          words: said,
          page,
          audience: how.audience,
          topic: null,
          phones: { sound: how.sound },
        }
      : null;
  });
const someoneAsks: WriteTeam = async (context, a) => {
  const r = await context.trx
    .selectFrom("access_request as q")
    .select(["q.id", "q.roastery_id", "q.answered_at", "q.person_name", "q.email"])
    .where("q.claim_id", "=", a.claimId ?? "")
    .executeTakeFirst();
  const shop = r && !r.answered_at ? await shopRow(context, r.roastery_id) : null;
  return r && shop
    ? [
        at(shop, {
          key: `asks:${r.id}`,
          kind: "team",
          words: w.teamNotices.asks_to_join({ name: r.person_name || r.email }),
          page: "/team",
          audience: "owner",
          topic: null,
          phones: { sound: "none" },
          data: { request: r.id },
        }),
      ]
    : [];
};

const wantsAnInvite: WriteTeam = async (context, a) => {
  const i = await context.trx
    .selectFrom("staff_invite")
    .select(["id", "roastery_id", "email", "accepted_at", "taken_back_at"])
    .where("id", "=", a.inviteId ?? "")
    .executeTakeFirst();
  const shop = i && !i.accepted_at && !i.taken_back_at ? await shopRow(context, i.roastery_id) : null;
  return i && shop
    ? [
        at(shop, {
          key: `invite_wanted:${i.id}:${a.day}`,
          kind: "team",
          words: w.teamNotices.wants_an_invite({ email: i.email }),
          page: "/team",
          audience: "owner",
          topic: null,
          phones: { sound: "none" },
        }),
      ]
    : [];
};

const HELD_BECAUSE: Readonly<Record<string, string>> = {
  license_ran_out: "Your food license ran out.",
  bank_missing: "Something about your bank account is missing.",
  agreement_missing: "The new agreement waits for your signature.",
  details_unconfirmed: "Nobody has said whether your details are still right.",
  us: "We have stopped them. The page says why.",
};

// ---- Cafés and offices ---------------------------------------------------------------------------

/** "It went out" was not pressed, and without it nothing stands on an invoice. The first of the day names the business. */
const cafeForgotten: WriteTeam = async (context, a) => {
  const shop = await shopRow(context, a.roasteryId);
  if (!shop || !a.at) return [];
  const o = await context.trx
    .selectFrom("wholesale_order as o")
    .innerJoin("company as c", "c.id", "o.company_id")
    .select(["o.number", "c.name"])
    .where("o.roastery_id", "=", shop.id)
    .where("o.status", "=", "placed")
    .where("o.asked_out_at", "=", new Date(a.at))
    .orderBy("o.number")
    .executeTakeFirst();
  return o
    ? [
        at(shop, {
          key: `business_out:${shop.id}:${a.at}`,
          kind: "business",
          words: w.teamNotices.did_the_cafe_get_it({ company: o.name }),
          page: `/wholesale/orders/${o.number}`,
          audience: "leads",
          topic: "forgotten",
          phones: quietly,
        }),
      ]
    : [];
};
const certificateEnds: WriteTeam = async (context, a) => {
  const c = await context.trx
    .selectFrom("wholesale_account as a")
    .innerJoin("company as c", "c.id", "a.company_id")
    .select(["a.id", "a.roastery_id", "a.certificate_from", "a.told_end_of", "c.name"])
    .where("a.id", "=", a.accountId ?? "")
    .executeTakeFirst();
  // A new one has its own day.
  if (!c?.certificate_from || c.certificate_from !== c.told_end_of) return [];
  const shop = await shopRow(context, c.roastery_id);
  const on = certificateUntil(c.certificate_from);
  return shop
    ? [
        at(shop, {
          key: `certificate:${c.id}:${on}`,
          kind: "business",
          words: w.teamNotices.certificate_ends({ ...shop, company: c.name, on }),
          page: `/wholesale/accounts/${c.id}`,
          audience: "leads",
          topic: "happened",
          phones: quietly,
        }),
      ]
    : [];
};

// ---- From the numbers ---------------------------------------------------------------------------

/** What only the owner's numbers know. They say it as long as it is true, like the email beside it. */
const fromNumbers =
  (
    page: (n: OpenNumbers, a: About) => Promise<Omit<Rest, "kind" | "audience" | "phones"> | null>,
    o: { readonly kind: string },
  ): WriteTeam =>
  async (context, a) => {
    const shop = await shopRow(context, a.shopId);
    if (!shop) return [];
    const one = await context.numbers({ who: { kind: "numbers" }, shopId: shop.id }, (n) => page(n, a));
    return one ? [at(shop, { ...one, kind: o.kind, audience: "leads", phones: quietly })] : [];
  };
const zoneOf = (n: OpenNumbers) => ({ timeZone: n.shop.timeZone, today: n.today });
const weekReady = fromNumbers(
  async (n, a) => {
    const week = await weekPage(n, plainDate(a.week ?? ""));
    return week?.complete
      ? {
          key: `week:${a.week}`,
          words: w.teamNotices.week_is_ready({ things: week.steps.length }),
          page: `/review?week=${a.week}`,
          topic: "week",
        }
      : null;
  },
  { kind: "week" },
);
const orderGreen = fromNumbers(
  async (n, a) => {
    const lotId = a.lot_id ?? "";
    // Ordered in the meantime: then there is nothing to say.
    if (n.desk.bought.some((b) => b.lotId === lotId && b.arrivedOn === null)) return null;
    const order = n.orders().find((o) => o.lines.some((l) => l.lotId === lotId));
    return order
      ? {
          key: `green:${lotId}:${a.by}`,
          words: w.teamNotices.order_green({ ...zoneOf(n), name: n.lotWord(lotId), by: order.by }),
          page: `/ahead/green/order?lot=${lotId}`,
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
const taxDate = fromNumbers(
  async (n, a) => {
    if (a.income_due) {
      const { next } = incomeTaxPage(n);
      return next && next.dueOn === a.income_due && next.needed > 0
        ? {
            key: `income_tax:${next.dueOn}`,
            words: w.teamNotices.tax_is_due({ ...zoneOf(n), on: next.dueOn, what: "income" }),
            page: "/tax/income",
            topic: "money",
          }
        : null;
    }
    const page = await salesTaxPage(n, plainDate(a.from ?? ""));
    return page.ready && !page.filed
      ? {
          key: `sales_tax:${page.from}${a.last_day ? ":last" : ""}`,
          words: w.teamNotices.tax_is_due({ ...zoneOf(n), on: page.dueOn, what: "sales" }),
          page: `/tax?from=${page.from}`,
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
const bankLow = fromNumbers(
  async (n, a) => {
    const page = await cashPage(n);
    return page.ready && page.now.lowest.balance < page.floor
      ? {
          key: `bank_low:${a.on}`,
          words: w.teamNotices.bank_gets_low({ ...zoneOf(n), on: page.now.lowest.on }),
          page: "/ahead/cash",
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
/** A paper that was forwarded to the address of the shop. Somebody may have said yes to it already. */
const invoiceCame = fromNumbers(
  async (n, a) =>
    n.desk.receipts.some((p) => p.id === a.receiptId)
      ? {
          key: `paper:${a.receiptId}`,
          words: w.teamNotices.invoice_came(),
          page: `/costs/receipts/${a.receiptId}`,
          topic: "money",
        }
      : null,
  { kind: "money" },
);

// ---- Labels, words and our answers --------------------------------------------------------------

/** They did not come when somebody pressed "Print". Whoever pressed it has gone on with something else by now. */
const labelsReady = aboutOrder(async (o, a, { trx }) => {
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
const wroteBack = aboutOrder((o, a) => ({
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
const weAnswered: WriteTeam = async (context, a) => {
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
          audience: "everybody",
          ...(talk.device ? {} : { person: talk.user_id }),
          topic: null,
          phones: quietly,
        }),
      ]
    : [];
};

export const TEAM_MAILS: Readonly<Record<string, WriteTeam>> = {
  // Only on phones and tablets
  somebody_is_here: somebodyIsHere,
  set_aside: setAside,
  do_not_hand_over: doNotHandOver,
  no_label_yet: noLabelYet,
  tablet_is_silent: tabletIsSilent,
  nobody_taps: nobodyTaps,
  is_it_you: isItYou,
  go_on_here: goOnHere,
  open_the_app_once: openTheAppOnce,
  closes_early: closesEarly,
  something_changed: somethingChanged,
  invoice_came: invoiceCame,
  wrote_back: wroteBack,
  // Beside an email
  shop_question: shopQuestion,
  did_you_roast: didYouRoast,
  before_roast: ordersClosed,
  shop_new_order: newOrder,
  wholesale_asked: businessAsks,
  shop_problem: shopProblem,
  box_back: boxIsBack,
  nobody_came: nobodyCame,
  pickups_wait: bagsWait,
  batch_lost: batchLost,
  wholesale_forgotten: cafeForgotten,
  wholesale_certificate_ends: certificateEnds,
  labels_ready: labelsReady,
  our_answer: weAnswered,
  week_ready: weekReady,
  order_green: orderGreen,
  tax_date: taxDate,
  cash_low: bankLow,
  month_ready: money(
    (a) => `month:${a.month}`,
    (a) => w.teamNotices.month_is_ready({ month: w.monthName((a.month ?? "").slice(0, 10)) }),
    "/review",
    "week",
  ),
  tax_form_ready: money((a) => `tax_form:${a.year}`, w.teamNotices.tax_form, "/payouts", "payout"),
  payout_sent: payout(w.teamNotices.payout_leaves, (status) => status !== "failed"),
  payout_failed: payout(w.teamNotices.payout_came_back, (status) => status === "failed"),
  someone_asks: someoneAsks,
  invite_wanted: wantsAnInvite,
  joined_the_team: house(
    (a) => `joined:${a.userId}`,
    async (a, _, context) => {
      const who = await context.trx
        .selectFrom("auth_user")
        .select("name")
        .where("id", "=", a.userId ?? "")
        .executeTakeFirst();
      return who?.name ? w.teamNotices.joined({ name: who.name }) : null;
    },
    "/team",
    { audience: "owner", sound: "none", kind: "team" },
  ),
  fee_changes: house(
    (a) => `fee:${a.on ?? a.assignmentId}`,
    async (a, shop, { trx }) => {
      const ends = a.assignmentId
        ? await trx
            .selectFrom("roastery_fee_assignment")
            .select("ends_at")
            .where("id", "=", a.assignmentId)
            .executeTakeFirst()
        : null;
      const on = a.on ?? (ends?.ends_at ? localTime(ends.ends_at, shop.timeZone).day : null);
      return on && on >= shop.today ? w.teamNotices.fee_changes({ ...shop, on }) : null;
    },
    "/fees",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  license_is_fine: house((a) => `license_fine:${a.paperId}`, w.teamNotices.license_is_fine, "/page", {
    audience: "leads",
    sound: "none",
    kind: "our_answer",
  }),
  license_ends: house(
    (a) => `license:${a.on}`,
    (a, shop) => (a.on ? w.teamNotices.license_ends({ on: a.on, ...shop }) : null),
    "/page",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  scorecard: house((a) => `goal:${a.day}`, w.teamNotices.goal_missed, "/scorecard", {
    audience: "owner",
    sound: "none",
    kind: "stops_orders",
  }),
  orders_held: house(
    (a, shop) => `held:${shop.today}:${a.because}`,
    async (a, shop, { trx }) => {
      const r = await trx
        .selectFrom("roastery")
        .select("held_because")
        .where("id", "=", shop.id)
        .executeTakeFirst();
      return r?.held_because
        ? w.teamNotices.orders_are_off({ because: HELD_BECAUSE[a.because ?? ""] ?? "The page says why." })
        : null;
    },
    "",
    { audience: "leads", sound: "once", kind: "orders_off" },
  ),
  orders_paused: house(
    (a) => `paused:${a.at}`,
    async (a, shop, { trx, now }) => {
      const r = await trx
        .selectFrom("roastery")
        .select(["status", "paused_at"])
        .where("id", "=", shop.id)
        .executeTakeFirst();
      // Whoever has pressed "Pause" knows it. Three days later they may have forgotten.
      if (a.again !== "yes" || r?.status !== "paused" || !r.paused_at) return null;
      return w.teamNotices.still_paused({
        days: Math.max(1, Math.round((now.getTime() - r.paused_at.getTime()) / 86_400_000)),
      });
    },
    "/pause",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  orders_go_on: house((a) => `on_again:${a.at}`, w.teamNotices.orders_go_on, "", {
    audience: "leads",
    sound: "none",
    kind: "our_answer",
  }),
  shop_is_open: house((_, shop) => `open:${shop.id}`, w.teamNotices.you_are_open, "", {
    audience: "leads",
    sound: "none",
    kind: "our_answer",
  }),
  not_open_yet: house((_, shop) => `not_open:${shop.today}`, w.teamNotices.not_open_yet, "/open", {
    audience: "owner",
    sound: "none",
    kind: "our_answer",
  }),
  both_sides_read: aboutOrder((o, a) => ({
    key: `looked_again:${a.reportId}`,
    kind: "our_answer",
    words: w.teamNotices.looked_again({ name: o.counterName }),
    page: `/problems/${a.reportId}`,
    audience: "owner",
    topic: null,
    phones: quietly,
  })),
};
