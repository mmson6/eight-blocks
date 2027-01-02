import {
  makeTx,
  type OrderForMail,
  ordersForMail,
  SOMETHING_IS_OPEN,
  shopPeople,
  whoHears,
} from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  addDays,
  atLocal,
  feesFrom,
  isDearer,
  isInTheShop,
  LEADS,
  localTime,
  placeOf,
  plainDate,
  planOn,
  REMIND_ON_DAY,
  rateIn,
  SYSTEM,
  versionOn,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import { sql } from "kysely";
import { hadLetter } from "./had-letter";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";
import { shopUrl, theirs } from "./order-mails";

// What shops hear by itself besides their orders (`use-cases/telling/shops`).

const shopOf = ({ trx }: MailContext, id: string | undefined) =>
  trx
    .selectFrom("roastery")
    .select(["id", "slug", "name", "timezone", "status"])
    .where("id", "=", id ?? "")
    .executeTakeFirst();
const ordersOfTheDay: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const shop = await shopOf(context, about.roasteryId);
  if (!shop) return [];
  const ids = await trx
    .selectFrom("orders")
    .select("id")
    .where("roastery_id", "=", shop.id)
    .where("placed_at", ">", new Date(about.from ?? 0))
    .where("placed_at", "<=", new Date(about.until ?? 0))
    .where("status", "not in", ["draft", "cancelled"])
    .where("is_test", "=", false)
    .orderBy("placed_at")
    .execute();
  const orders: OrderForMail[] = [];
  for (const { id } of ids) orders.push(...(await ordersForMail(trx, now, { orderId: id })));
  if (orders.length === 0) return [];
  const today = localTime(now, shop.timezone).day;
  const people = await whoHears(trx, shop.id, "new_orders_daily");
  return people.map((p) => ({
    to: p.email,
    key: `orders_of_the_day:${shop.id}:${today}`,
    timeZone: shop.timezone,
    mail: mails.ordersOfTheDay({
      orders: orders.map((o) => ({
        name: o.name,
        bags: o.bags.reduce((n, b) => n + b.quantity, 0),
        roastOn: o.roastOn,
        get: o.get,
      })),
      receivesCents: orders.reduce((n, o) => n + o.money.shopGets, 0),
      today,
      todayUrl: shopUrl(context, shop.slug),
      settingsUrl: shopUrl(context, shop.slug, "/team"),
    }),
  }));
};

/** Bags that are ready since this day, and nobody has come for them (`remindPickups`). */
const pickupsWait: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const shop = await shopOf(context, about.roasteryId);
  if (!shop || !about.since) return [];
  const readyOn = plainDate(about.since);
  const { rows } = await sql<{ id: string }>`
    select o.id from orders o where o.roastery_id = ${shop.id} and o.status = 'ready' and o.fulfillment = 'pickup'
      and not o.is_test and (o.ready_at at time zone ${shop.timezone})::date = ${readyOn} and not ${SOMETHING_IS_OPEN}
    order by o.ready_at, o.number`.execute(trx);
  const orders: OrderForMail[] = [];
  for (const { id } of rows) orders.push(...(await ordersForMail(trx, now, { orderId: id })));
  const waiting = orders.flatMap((o) => (o.holdUntil ? [{ ...o, until: o.holdUntil }] : []));
  if (waiting.length === 0) return [];
  const people = await whoHears(trx, shop.id, "pickup_waiting");
  return people.map((p) => ({
    to: p.email,
    key: `pickups_wait:${shop.id}:${readyOn}`,
    timeZone: shop.timezone,
    mail: mails.pickupsWait({
      orders: waiting.map((o) => ({
        name: o.name,
        bags: theirs(o).reduce((n, b) => n + b.quantity, 0),
        until: o.until,
        url: shopUrl(context, shop.slug, `/orders/${o.number}`),
      })),
      readyOn,
      remindOn: addDays(readyOn, REMIND_ON_DAY),
      today: localTime(now, shop.timezone).day,
      listUrl: shopUrl(context, shop.slug, "/orders?show=waiting"),
      settingsUrl: shopUrl(context, shop.slug, "/team"),
    }),
  }));
};

const stepsLeft: WriteMail = async (context, about) => {
  const { trx, clock, secrets } = context;
  const shop = await shopOf(context, about.roasteryId);
  if (shop?.status !== "onboarding") return [];
  const market = await trx
    .selectFrom("roastery")
    .select("market_id")
    .where("id", "=", shop.id)
    .executeTakeFirstOrThrow();
  const state = (await makeTx(trx, SYSTEM, clock, secrets).shopNews.gettingReady(market.market_id)).find(
    (s) => s.shopId === shop.id,
  );
  if (!state || state.waitsForUs) return [];
  const asked = await trx
    .selectFrom("waitlist as n")
    .innerJoin("listing as l", "l.id", "n.listing_id")
    .select((e) => e.fn.countAll<number>().as("n"))
    .where("l.roastery_id", "=", shop.id)
    .where("n.notified_at", "is", null)
    .executeTakeFirst();
  const people = await shopPeople(trx, shop.id, LEADS);
  return people.map((p) => ({
    to: p.email,
    key: `steps_left:${shop.id}:${about.letter}`,
    timeZone: shop.timezone,
    mail: mails.stepsLeft({
      left: state.left,
      asked: Number(asked?.n ?? 0),
      url: shopUrl(context, shop.slug, state.left.length === 0 ? "/open/check" : "/open"),
    }),
  }));
};

/** What a shop pays from that day on, and what it paid until then. null: nothing changes for it. */
export async function newFees(
  { trx, clock, secrets }: MailContext,
  shop: { readonly id: string; readonly timeZone: string },
  about: Readonly<Record<string, string>>,
) {
  const zone = shop.timeZone;
  const day = (at: Date) => localTime(at, zone).day;
  const pricing = (await makeTx(trx, SYSTEM, clock, secrets).shopping.plans([shop.id])).get(shop.id);
  const ending = about.assignmentId
    ? await trx
        .selectFrom("roastery_fee_assignment")
        .select("ends_at")
        .where("id", "=", about.assignmentId)
        .executeTakeFirst()
    : null;
  const on = about.on ? plainDate(about.on) : ending?.ends_at ? day(ending.ends_at) : null;
  if (!pricing || !on) return null;
  // One that begins today began at some moment of today.
  const lastMoment = new Date(atLocal(on, 0, zone).getTime() - 1000);
  const firstEvening = new Date(atLocal(addDays(on, 1), 0, zone).getTime() - 1000);
  // A shop that has signed and not opened yet: the plan with the name that it signed.
  const { family } = about;
  const planAt = (at: Date) => (family ? versionOn(pricing.plans, family, at) : planOn(pricing, at));
  const [before, plan] = [planAt(lastMoment), planAt(firstEvening)];
  // A letter that waited for the morning can be about a version that we have taken back since. The next one has a letter of its own.
  if (before.id === plan.id || (about.version && about.version !== plan.code)) return null;
  const isThere = (id: string) =>
    trx.selectFrom("roastery_fee_assignment").select("id").where("id", "=", id).executeTakeFirst();
  if (about.announced && !(await isThere(about.announced))) return null;
  return { on, before, plan, pricing, firstEvening, goesDown: !isDearer(before, plan) };
}

/** `version`: the one of a plan, or the row in which one of us gave this shop another plan. */
const aboutFees = (shopId: string, on: string, version: string): string =>
  `fee_changes:${shopId}:${on}:${version}`;
/** Another plan from a day on: because one ends, or because one of us set it (Web 10.8). */
const feeChanges: WriteMail = async (context, about) => {
  const { trx, config, clock, secrets } = context;
  const shop = await shopOf(context, about.roasteryId);
  const fees = shop && (await newFees(context, { id: shop.id, timeZone: shop.timezone }, about));
  if (!shop || !fees) return [];
  const { on, before, plan, pricing, firstEvening } = fees;
  const { family } = about;
  const zone = shop.timezone;
  const day = (at: Date) => localTime(at, zone).day;
  const row = pricing.assignments
    .filter((a) => a.startsAt <= firstEvening && (!a.endsAt || a.endsAt > firstEvening))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
  const notice = await makeTx(trx, SYSTEM, clock, secrets).notices.open(shop.id);
  const people = await shopPeople(trx, shop.id, ["owner"]);
  return people.map((p) => ({
    to: p.email,
    key: aboutFees(shop.id, on, about.announced ?? plan.code),
    timeZone: zone,
    mail: mails.feeChanges({
      plan:
        before.family === plan.family
          ? "other"
          : before.family === "friend_trial"
            ? "trial"
            : before.family === "partner"
              ? "partner"
              : "other",
      goesDown: fees.goesDown,
      lastDay: addDays(on, -1),
      firstDay: on,
      rates: {
        first: rateIn(plan, "platform", "first"),
        repeat: rateIn(plan, "platform", "repeat"),
        own: rateIn(plan, "roastery", "first"),
      },
      after: row?.endsAt
        ? {
            lastDay: addDays(day(row.endsAt), -1),
            first: rateIn(planOn(pricing, row.endsAt), "platform", "first"),
          }
        : null,
      today: day(context.now),
      calculatorUrl: `${config.webUrl}${paths.calculator}`,
      noticeUrl: family ? null : shopUrl(context, shop.slug, "/leave"),
      leaves: notice !== null,
    }),
  }));
};

const toOwners = async (
  context: MailContext,
  shopId: string | undefined,
  key: string,
  write: (shop: { readonly slug: string; readonly sells: boolean }) => mails.Mail,
): Promise<Outgoing[]> => {
  const shop = await shopOf(context, shopId);
  if (!shop) return [];
  const mail = write({ slug: shop.slug, sells: shop.status === "active" || shop.status === "paused" });
  const people = await shopPeople(context.trx, shop.id, ["owner"]);
  return people.map((p) => ({ to: p.email, key: `${key}:${shop.id}`, timeZone: shop.timezone, mail }));
};

/**
 * We take a higher fee back before its first day (Web 10.13). Meanwhile the shop can have given notice because of it, and another change can be on
 * its way already.
 */
const feesStay: WriteMail = async (context, { roasteryId = "", on = "", announced, family, ...about }) => {
  const version = announced ?? about.version ?? "";
  if (!(await hadLetter(context, aboutFees(roasteryId, on, version)))) return [];
  const { trx, now, clock, secrets } = context;
  const tx = makeTx(trx, SYSTEM, clock, secrets);
  const notice = await tx.notices.open(roasteryId);
  const pricing = (await tx.shopping.plans([roasteryId])).get(roasteryId);
  const theirs = family ?? (pricing && planOn(pricing, now).family);
  const anotherComes =
    pricing !== undefined &&
    (feesFrom(pricing, now).next !== null ||
      pricing.plans.some((p) => p.family === theirs && p.startsAt !== null && p.startsAt > now));
  return toOwners(context, roasteryId, `fees_stay:${version}`, ({ slug }) =>
    mails.feesStay({
      firstDay: on,
      leaves: notice && {
        lastDay: notice.lastOrderOn,
        // A notice of ours is not theirs to take back.
        url: notice.fromUs === null ? shopUrl(context, slug, "/leave") : null,
      },
      anotherComes,
    }),
  );
};

const agreementChanges: WriteMail = async (context, about) => {
  const version = await context.trx
    .selectFrom("agreement_version")
    .select(["id", "starts_on", "changes"])
    .where("id", "=", about.announced ?? "")
    .executeTakeFirst();
  // Taken back before the letter left.
  if (!version) return [];
  return toOwners(context, about.roasteryId, `agreement_changes:${version.id}`, ({ slug, sells }) =>
    mails.agreementChanges({
      startsOn: version.starts_on,
      changes: version.changes,
      url: shopUrl(context, slug, "/open/agreement"),
      noticeUrl: sells ? shopUrl(context, slug, "/leave") : null,
    }),
  );
};
const agreementStays: WriteMail = (context, about) =>
  toOwners(context, about.roasteryId, `agreement_stays:${about.announced}`, () =>
    mails.agreementStays({ startsOn: about.startsOn ?? "" }),
  );

const taxFormReady: WriteMail = async (context, about) => {
  const shop = await shopOf(context, about.roasteryId);
  if (!shop) return [];
  const people = await shopPeople(context.trx, shop.id, ["owner", "accountant"]);
  return people.map((p) => ({
    to: p.email,
    key: `tax_form_ready:${shop.id}:${about.year}`,
    timeZone: shop.timezone,
    mail: mails.taxFormReady({
      year: Number(about.year),
      url: shopUrl(context, shop.slug, `/payouts/year/${about.year}`),
    }),
  }));
};

const cardDispute: WriteMail = async (context, about) => {
  const { trx } = context;
  const [order] = await ordersForMail(trx, context.now, { orderId: about.orderId ?? "" });
  const dispute = await trx
    .selectFrom("bank_dispute")
    .select(["id", "reason"])
    .where("id", "=", about.disputeId ?? "")
    .executeTakeFirst();
  if (!order || !dispute) return [];
  const people = await shopPeople(trx, order.shopId, LEADS);
  return people.map((p) => ({
    to: p.email,
    key: `card_dispute:${dispute.id}:${order.id}`,
    orderId: order.id,
    timeZone: order.timeZone,
    mail: mails.cardDispute({
      number: order.number,
      asksIfTheyGotIt: dispute.reason === "product_not_received",
      get: order.get,
      isInShop: isInTheShop(order.state),
      isPaidBack: ["refunded", "cancelled"].includes(placeOf(order.state).is),
      url: shopUrl(context, order.shopSlug, `/orders/${order.number}`),
    }),
  }));
};

const howManyLooked: WriteMail = async (context, about) => {
  const { trx, config } = context;
  const page = await trx
    .selectFrom("listing as l")
    .innerJoin("market as m", "m.id", "l.market_id")
    .leftJoin("roastery as r", "r.id", "l.roastery_id")
    .select(["l.id", "l.slug", "l.name", "l.contact_email", "m.slug as market", "m.timezone", "r.id as shop"])
    .where("l.id", "=", about.listingId ?? "")
    .where("l.status", "in", ["public_info", "roastery_confirmed"])
    .executeTakeFirst();
  if (!page?.contact_email) return [];
  const month = plainDate(`${about.month}-01`);
  const next = plainDate(`${addDays(month, 32).slice(0, 7)}-01`);
  const [from, until] = [atLocal(month, 0, page.timezone), atLocal(next, 0, page.timezone)];
  const { rows } = await sql<{ looked: number; website: number; asked: number }>`
    select (select count(distinct coalesce(e.visitor_key, e.id::text))::int from listing_event e
            where e.listing_id = l.id and e.kind = 'view' and e.occurred_at >= ${from} and e.occurred_at < ${until}) as looked,
           (select count(distinct coalesce(e.visitor_key, e.id::text))::int from listing_event e
            where e.listing_id = l.id and e.kind = 'outbound_click' and e.occurred_at >= ${from} and e.occurred_at < ${until}) as website,
           (select count(*)::int from waitlist n
            where n.listing_id = l.id and n.created_at >= ${from} and n.created_at < ${until}) as asked
    from listing l where l.id = ${page.id}::uuid`.execute(trx);
  const [seen] = rows;
  if (!seen || seen.looked === 0) return [];
  return [
    {
      to: page.contact_email,
      key: `how_many_looked:${page.id}:${about.month}`,
      timeZone: page.timezone,
      stop: { topic: "listing_report" },
      mail: mails.howManyLooked({
        shop: page.name,
        month,
        ...seen,
        pageUrl: `${config.webUrl}${paths.roaster(page.market, page.slug)}`,
        next: page.shop
          ? { label: "Take orders here", url: shopUrl(context, page.slug, "/open") }
          : { label: "Claim it", url: `${config.webUrl}${paths.claim(page.slug)}` },
        removeUrl: `${config.webUrl}${paths.wrong(page.market, page.slug, "yes")}`,
      }),
    },
  ];
};

export const newsMails = {
  orders_of_the_day: ordersOfTheDay,
  pickups_wait: pickupsWait,
  steps_left: stepsLeft,
  fee_changes: feeChanges,
  fees_stay: feesStay,
  agreement_changes: agreementChanges,
  agreement_stays: agreementStays,
  tax_form_ready: taxFormReady,
  how_many_looked: howManyLooked,
  card_dispute: cardDispute,
} satisfies Record<string, WriteMail>;
