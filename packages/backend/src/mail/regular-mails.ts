import { makeTx } from "@eightblocks/adapters";
import {
  addDays,
  canComeOn,
  cents,
  daysOfRhythm,
  firstAfterBreak,
  isAfterLastDay,
  likelyDay,
  localTime,
  type NotNow,
  type PlainDate,
  type RegularOrder,
  SYSTEM,
  sizeOf,
  type Turn,
  whyNot,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { ForTheApp } from "./app-room";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";

// Emails about regular orders (Web 5.49 to 5.51 and their neighbors). They are about money that somebody agreed to, so none of
// them can be switched off.

const txOf = (context: MailContext) => makeTx(context.trx, SYSTEM, context.clock, context.secrets);

interface Found {
  /** Whether the coffee can be had now, and when the shop is back. */
  readonly stands: { readonly why: NotNow; readonly backOn: PlainDate | null };
  readonly r: RegularOrder;
  readonly mail: mails.RegularInMail;
  readonly coffeeId: string;
  readonly turns: readonly Turn[];
  /** Those of its coffee that are in the plan. */
  readonly roasts: readonly { readonly roastOn: PlainDate }[];
}

async function read(context: MailContext, regularId: string | undefined): Promise<Found | null> {
  const tx = txOf(context);
  const r = await tx.regulars.get(regularId ?? "");
  const [coffee] = r ? await tx.shopping.menu([r.variantId], { withoutRegular: r.id }) : [];
  if (!r || !coffee) return null;
  const { timeZone } = coffee.shop;
  return {
    r,
    stands: { why: whyNot(coffee, sizeOf(coffee, r), r.get), backOn: coffee.shop.pausedUntil },
    coffeeId: coffee.id,
    turns: await tx.regulars.turnsFrom(r.id, r.anchor),
    roasts: coffee.roasts,
    mail: {
      coffee: coffee.name,
      grind: r.grind,
      shop: coffee.shop.name,
      quantity: r.quantity,
      everyWeeks: r.everyWeeks,
      get: r.get,
      unitCents: r.agreed.unit,
      shippingCents: r.agreed.shipping,
      card: `${w.sentence(r.card.brand)} ending ${r.card.last4}`,
      timeZone,
      today: localTime(context.now, timeZone).day,
      photo: context.photo(coffee.photos[0]?.key ?? null),
      url: `${context.config.webUrl}/orders/regular/${r.id}`,
    },
  };
}
const send = ({ r, mail }: Found, key: string, content: mails.Mail, app?: ForTheApp): Outgoing[] => [
  {
    to: r.person.email,
    key: `${key}:${r.id}`,
    timeZone: mail.timeZone,
    atOnce: true,
    mail: content,
    ...(app ? { app } : {}),
  },
];

/** The next one that can come: not while the shop is away, and not after its last day. */
async function comesNext(
  context: MailContext,
  { r, stands, turns, roasts, mail }: Found,
): Promise<PlainDate | null> {
  const open = turns.find((t) => t.status !== "charged" && t.status !== "skipped");
  const on = open && (open.roastOn ?? likelyDay(open.plannedOn, r.everyWeeks, roasts));
  const day =
    on && canComeOn({ day: on, closes: open.chargeAt }, stands, mail.timeZone, open.status === "set_aside")
      ? on
      : firstAfterBreak(r, stands, roasts);
  const lastDay = await txOf(context).notices.lastOrderOn(r.shopId);
  return day && !isAfterLastDay(lastDay, { day, closes: null }, mail.timeZone) ? day : null;
}

/** 5.49 */
const started: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  if (!found) return [];
  const row = await context.trx
    .selectFrom("subscription")
    .select("agreed_terms")
    .where("id", "=", found.r.id)
    .executeTakeFirstOrThrow();
  const { text } = row.agreed_terms as unknown as { text: string };
  // The one that waits, and the day of the rhythm after it.
  const [next] = found.turns.filter((t) => t.status === "planned");
  const { everyWeeks, anchor } = found.r;
  const likely = (day: PlainDate) => likelyDay(day, everyWeeks, found.roasts);
  const days = next
    ? [next.roastOn ?? likely(next.plannedOn), likely(addDays(next.plannedOn, everyWeeks * 7))]
    : daysOfRhythm(anchor, everyWeeks, addDays(anchor, 1), 2).map(likely);
  return send(found, "regular_started", mails.regularStarted(found.mail, { next: days, terms: text }));
};

/** 5.50. Skipped or changed in the meantime: then there is nothing to say, or another one says it. */
const soon: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  const turn = found?.turns.find((t) => t.id === about.turnId);
  if (!found || turn?.status !== "set_aside" || String(turn.round) !== about.round) return [];
  if (!turn.roastOn || !turn.chargeAt || !turn.checkoutId) return [];
  // "We charge your card on Thursday at 6:00 pm" says nothing anymore when that hour is over.
  if (turn.chargeAt <= context.now) return [];
  const tx = txOf(context);
  const { total } = await tx.checkouts.get(turn.checkoutId);
  const lastDay = await tx.notices.lastOrderOn(found.r.shopId);
  const after = { day: addDays(turn.plannedOn, found.r.everyWeeks * 7), closes: null };
  const order = await context.trx
    .selectFrom("orders as o")
    .innerJoin("order_item as i", "i.order_id", "o.id")
    .select(["i.unit_price_cents", "o.shipping_cents"])
    .where("o.checkout_id", "=", turn.checkoutId)
    .executeTakeFirst();
  // What this one costs stands on its order. The regular order knows the price that counts from the next one on.
  const mail = order
    ? { ...found.mail, unitCents: order.unit_price_cents, shippingCents: order.shipping_cents }
    : found.mail;
  const laterCents = about.unit
    ? cents(Number(about.unit) * found.r.quantity + Number(about.shipping ?? 0))
    : null;
  return send(
    found,
    `regular_soon:${turn.id}:${turn.round}`,
    mails.regularSoon(mail, {
      roastOn: turn.roastOn,
      chargeAt: turn.chargeAt.toISOString(),
      totalCents: total,
      laterCents,
      lastDay: isAfterLastDay(lastDay, after, found.mail.timeZone) ? lastDay : null,
    }),
    {
      userId: found.r.person.userId,
      words: w.notices.regular_soon({ ...mail, on: localTime(turn.chargeAt, mail.timeZone).day }),
      opens: `/orders/regular/${found.r.id}`,
      productId: found.coffeeId,
      topic: "orders",
      until: turn.chargeAt,
    },
  );
};

/** 5.51 */
const noCard: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  const turn = found?.turns.find((t) => t.id === about.turnId);
  if (!found || turn?.status !== "card_failed" || String(turn.round) !== about.round) return [];
  if (!turn.roastOn || !turn.chargeAt || !turn.checkoutId) return [];
  const { total } = await txOf(context).checkouts.get(turn.checkoutId);
  return send(
    found,
    `regular_no_card:${turn.id}:${turn.round}`,
    mails.regularNoCard(found.mail, {
      roastOn: turn.roastOn,
      until: turn.chargeAt.toISOString(),
      totalCents: total,
      because: about.because ?? "",
    }),
  );
};

const skipped: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  const turn = found?.turns.find((t) => t.id === about.turnId);
  if (!found || turn?.status !== "skipped") return [];
  const { because } = turn;
  if (!because || because === "customer" || because === "paused" || because === "stopped") return [];
  return send(
    found,
    `regular_skipped:${turn.id}`,
    mails.regularSkipped(found.mail, {
      because,
      on: turn.roastOn ?? turn.plannedOn,
      next: await comesNext(context, found),
      ifThere: found.stands.why === "sold_out",
      waits: found.r.status === "paused",
    }),
  );
};

const waits: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  if (found?.r.status !== "paused") return [];
  const day = found.mail.today;
  return send(
    found,
    `regular_waits:${day}`,
    mails.regularWaits(found.mail, {
      because: about.because === "coffee_gone" || about.because === "way_gone" ? about.because : "card",
    }),
  );
};

const goesOn: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  if (found?.r.status !== "active" || !about.day) return [];
  return send(
    found,
    `regular_goes_on:${about.day}`,
    mails.regularGoesOn(found.mail, { on: (await comesNext(context, found)) ?? about.day }),
  );
};

const stopped: WriteMail = async (context, about) => {
  const found = await read(context, about.regularId);
  if (found?.r.status !== "stopped") return [];
  const row = await context.trx
    .selectFrom("subscription as s")
    .innerJoin("roastery as r", "r.id", "s.roastery_id")
    .innerJoin("market as m", "m.id", "r.market_id")
    .select(["s.stopped_because", "m.slug"])
    .where("s.id", "=", found.r.id)
    .executeTakeFirstOrThrow();
  return send(
    found,
    "regular_stopped",
    mails.regularStopped(found.mail, {
      because: row.stopped_because ?? "customer",
      onItsWay: await txOf(context).regulars.onItsWay(found.r.id),
      coffeeUrl: `${context.config.webUrl}/${row.slug}/coffee`,
    }),
  );
};

export const regularMails: Readonly<Record<string, WriteMail>> = {
  regular_started: started,
  regular_soon: soon,
  regular_no_card: noCard,
  regular_skipped: skipped,
  regular_waits: waits,
  regular_goes_on: goesOn,
  regular_stopped: stopped,
};
