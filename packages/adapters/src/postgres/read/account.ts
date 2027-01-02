import {
  type Address,
  addressForGiver,
  canAs,
  type FolderTable,
  localTime,
  OUR_TIME_ZONE,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { customerOf } from "../customer";
import type { Database } from "../database";
import { asSystem } from "../roles";
import { roleFor } from "../team-role";
import { pointsNow } from "./points";
import { tasteAnswers } from "./taste";

/** What the top of every page says about the person who is signed in. */
export const readMe = (db: Database, who: Who & { readonly kind: "user" }, email: string, at: Date) =>
  withLook(db, who, (trx) =>
    asSystem(trx, async () => {
      const orders = await trx
        .selectFrom("orders")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("user_id", "=", who.userId)
        .where("is_test", "=", false)
        .where("status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
        .executeTakeFirstOrThrow();
      const following = await trx
        .selectFrom("roastery_follow")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("customer_id", "=", customerOf(who.userId))
        .executeTakeFirstOrThrow();
      const shops = await trx
        .selectFrom("roastery_member as m")
        .innerJoin("roastery as r", "r.id", "m.roastery_id")
        .leftJoin("shop_device as d", "d.user_id", "m.user_id")
        .select(["r.slug", "r.name", "m.role"])
        .where("m.user_id", "=", who.userId)
        // A tablet that somebody has signed out still hands in for three days what was tapped on it before. It does not work there anymore.
        .where("d.signed_out_at", "is", null)
        .orderBy("r.name")
        .execute()
        .then((rows) => rows.map((s) => ({ ...s, role: roleFor(s.role), can: canAs(roleFor(s.role)) })));
      const businesses = await trx
        .selectFrom("company_member as m")
        .innerJoin("company as c", "c.id", "m.company_id")
        .select(["c.slug", "c.name"])
        .where("m.user_id", "=", who.userId)
        .orderBy("c.name")
        .execute();
      const us = await trx
        .selectFrom("our_staff")
        .select("email")
        .where("email", "=", email)
        .where("removed_at", "is", null)
        .executeTakeFirst();
      const have = await pointsNow(trx, who.userId, at);
      return {
        ordersOnTheWay: Number(orders.n),
        following: Number(following.n),
        points: have.now,
        pointsWorth: have.worth,
        shops,
        businesses,
        us: us !== undefined,
      };
    }),
  );

/** How and where they are signed in. What a browser says about itself is put into words by whoever shows it. */
export const readSignIns = (db: Database, userId: string) =>
  withLook(db, { kind: "system" }, async (trx) => {
    const ways = await trx
      .selectFrom("auth_account")
      .select("provider_id")
      .where("user_id", "=", userId)
      .execute();
    const sessions = await trx
      .selectFrom("auth_session")
      .select(["id", "user_agent", "created_at"])
      .where("user_id", "=", userId)
      .orderBy("created_at", "desc")
      .execute();
    const addresses = await trx
      .selectFrom("saved_address")
      .select((e) => e.fn.countAll<number>().as("n"))
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow();
    return {
      ways: ways.map((w) => w.provider_id),
      sessions: sessions.map((s) => ({ id: s.id, userAgent: s.user_agent ?? "", since: s.created_at })),
      addresses: Number(addresses.n),
    };
  });

const yesNo = (is: boolean): string => (is ? "yes" : "no");
const columns = (...all: readonly (readonly [string, "text" | "number" | "money"])[]) =>
  all.map(([name, as]) => ({ name, as }));

/** Everything we know about one person, as tables (Web 4.3, "A copy of your data"). */
export const readCopy = (db: Database, userId: string, now: Date) =>
  withLook(db, { kind: "system" }, async (trx): Promise<{ on: string; tables: FolderTable[] }> => {
    const market = await trx.selectFrom("market").select("timezone").orderBy("created_at").executeTakeFirst();
    const zone = market?.timezone ?? OUR_TIME_ZONE;
    const day = (at: Date | null) => at && localTime(at, zone).day;
    return {
      on: localTime(now, zone).day,
      tables: [
        await personTable(trx, userId, day),
        await orderTable(trx, userId, day),
        await regularTable(trx, userId, day),
        await addressTable(trx, userId),
        await followTable(trx, userId, day),
        await answerTable(trx, userId, day),
        await shelfTable(trx, userId),
        await noticeTable(trx, userId, day),
        await pointsTable(trx, userId, day),
        await reportTable(trx, userId, day),
        await letterTable(trx, userId, day),
        await businessTable(trx, userId, day),
      ],
    };
  });
type DayOf = (at: Date | null) => string | null;

async function personTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const u = await trx
    .selectFrom("auth_user")
    .select(["name", "email", "created_at"])
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  const switches = await trx
    .selectFrom("message_preference")
    .select(["topic", "channel", "enabled"])
    .where("user_id", "=", userId)
    .orderBy("topic")
    .execute();
  const likes = await tasteAnswers(trx, userId);
  const sessions = await trx
    .selectFrom("auth_session")
    .select(["user_agent", "created_at"])
    .where("user_id", "=", userId)
    .orderBy("created_at")
    .execute();
  return {
    file: "account",
    columns: columns(["What", "text"], ["Value", "text"]),
    rows: [
      ["Name", u.name],
      ["Email", u.email],
      ["Account since", day(u.created_at)],
      ...switches.map((s) => [
        `${s.channel === "push" ? "Notices" : "Emails"}: ${s.topic.replaceAll("_", " ")}`,
        yesNo(s.enabled),
      ]),
      ...(likes.family ? [["You like", likes.family.replaceAll("_", " and ")]] : []),
      ...(likes.brew ? [["You make coffee as", likes.brew.replaceAll("_", " ")]] : []),
      ...(likes.bagLastsDays ? [["A bag lasts you, in days", String(likes.bagLastsDays)]] : []),
      ...sessions.map((s) => [`Signed in since ${day(s.created_at)}`, s.user_agent]),
    ],
  };
}

async function orderTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("order_item as i")
    .innerJoin("orders as o", "o.id", "i.order_id")
    .innerJoin("roastery as r", "r.id", "o.roastery_id")
    .innerJoin("checkout as c", "c.id", "o.checkout_id")
    // A new bag is for the same friend as the one that went wrong.
    .leftJoin("gift as g", (j) => j.on("g.order_id", "=", sql<string>`coalesce(o.replaces_order_id, o.id)`))
    .select([
      "o.number",
      "o.placed_at",
      "r.name as shop",
      "i.name_snapshot",
      "i.size_snapshot",
      "i.grind",
      sql<number>`i.quantity + i.left_out_bags`.as("quantity"),
      "i.unit_price_cents",
      "o.fulfillment",
      "o.status",
      "o.pickup_name",
      "o.ship_to",
      "g.to_name as gift_for",
      "g.message as gift_note",
      "g.answered_by",
      "o.total_cents",
      "c.card_brand",
      "c.card_last4",
    ])
    .where("o.user_id", "=", userId)
    .where("o.status", "!=", "draft")
    .where("o.is_test", "=", false)
    .orderBy("o.placed_at")
    .orderBy("o.number")
    .execute();
  const to = (ship: unknown, answeredBy: "friend" | "giver" | null) => {
    const a = addressForGiver({ gift: { answeredBy }, shipTo: ship as Address | null });
    return a && [a.street, a.unit, a.city, a.region, a.postalCode].filter(Boolean).join(", ");
  };
  return {
    file: "orders",
    columns: columns(
      ["Order", "text"],
      ["Date", "text"],
      ["Roaster", "text"],
      ["Coffee", "text"],
      ["Size", "text"],
      ["Grind", "text"],
      ["Bags", "number"],
      ["Price of one", "money"],
      ["Paid for the whole order", "money"],
      ["How", "text"],
      ["Name", "text"],
      ["Address", "text"],
      ["A gift for", "text"],
      ["Your note", "text"],
      ["Card", "text"],
      ["Where it stands", "text"],
    ),
    rows: rows.map((o) => [
      o.number,
      day(o.placed_at),
      o.shop,
      o.name_snapshot,
      o.size_snapshot,
      o.grind.replaceAll("_", " "),
      o.quantity,
      o.unit_price_cents,
      o.total_cents,
      o.fulfillment,
      o.pickup_name,
      to(o.ship_to, o.answered_by),
      o.gift_for,
      o.gift_note,
      o.card_last4 && `${o.card_brand} ${o.card_last4}`,
      o.status,
    ]),
  };
}

async function regularTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("subscription as s")
    .innerJoin("roastery as r", "r.id", "s.roastery_id")
    .innerJoin("product_variant as v", "v.id", "s.product_variant_id")
    .innerJoin("product as p", "p.id", "v.product_id")
    .selectAll("s")
    .select(["r.name as shop", "p.name as coffee", "v.size_label"])
    .where("s.user_id", "=", userId)
    .orderBy("s.agreed_at")
    .execute();
  const said = (terms: unknown) => (terms as { readonly text?: string } | null)?.text ?? null;
  return {
    file: "regular-orders",
    columns: columns(
      ["Since", "text"],
      ["Roaster", "text"],
      ["Coffee", "text"],
      ["Size", "text"],
      ["Grind", "text"],
      ["Bags", "number"],
      ["Every so many weeks", "number"],
      ["Price of one", "money"],
      ["Shipping", "money"],
      ["Card", "text"],
      ["Where it stands", "text"],
      ["What you agreed to", "text"],
    ),
    rows: rows.map((s) => [
      day(s.agreed_at),
      s.shop,
      s.coffee,
      s.size_label,
      s.grind.replaceAll("_", " "),
      s.quantity,
      s.every_weeks,
      s.next_unit_cents ?? s.unit_cents,
      s.next_shipping_cents ?? s.shipping_cents,
      `${s.card_brand} ${s.card_last4}`,
      s.status === "active" ? "goes on" : s.status,
      said(s.agreed_terms),
    ]),
  };
}

async function addressTable(trx: Scoped, userId: string): Promise<FolderTable> {
  const rows = await trx.selectFrom("saved_address").selectAll().where("user_id", "=", userId).execute();
  return {
    file: "addresses",
    columns: columns(
      ["Name", "text"],
      ["Street", "text"],
      ["Apartment", "text"],
      ["City", "text"],
      ["State", "text"],
      ["ZIP", "text"],
      ["Used first", "text"],
    ),
    rows: rows.map((a) => [
      a.recipient,
      a.street,
      a.unit,
      a.city,
      a.region,
      a.postal_code,
      yesNo(a.is_default),
    ]),
  };
}

async function followTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("roastery_follow as f")
    .innerJoin("roastery as r", "r.id", "f.roastery_id")
    .select(["r.name", "f.created_at"])
    .where("f.customer_id", "=", customerOf(userId))
    .orderBy("r.name")
    .execute();
  return {
    file: "roasters-you-follow",
    columns: columns(["Roaster", "text"], ["Since", "text"]),
    rows: rows.map((f) => [f.name, day(f.created_at)]),
  };
}

/** The businesses they order for, and what they ordered there themselves. */
async function businessTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("company_member as m")
    .innerJoin("company as c", "c.id", "m.company_id")
    .leftJoin("wholesale_order as o", (j) =>
      j.onRef("o.company_id", "=", "c.id").on("o.placed_by", "=", userId),
    )
    .select(["c.name", "c.email", "m.joined_at", "o.number", "o.created_at"])
    .where("m.user_id", "=", userId)
    .orderBy("c.name")
    .orderBy("o.created_at")
    .execute();
  return {
    file: "businesses-you-order-for",
    columns: columns(
      ["Business", "text"],
      ["Its email", "text"],
      ["Since", "text"],
      ["Your order", "text"],
      ["Ordered on", "text"],
    ),
    rows: rows.map((r) => [r.name, r.email, day(r.joined_at), r.number, day(r.created_at)]),
  };
}

async function answerTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("taste_answer as t")
    .innerJoin("product as p", "p.id", "t.product_id")
    .innerJoin("roastery as r", "r.id", "t.roastery_id")
    .select(["p.name as coffee", "r.name as shop", "t.again", "t.because", "t.note", "t.answered_at"])
    .where("t.user_id", "=", userId)
    .orderBy("t.answered_at")
    .execute();
  return {
    file: "what-you-said-about-coffees",
    columns: columns(
      ["Coffee", "text"],
      ["Roaster", "text"],
      ["Would buy again", "text"],
      ["Because", "text"],
      ["Note", "text"],
      ["On", "text"],
    ),
    rows: rows.map((t) => [
      t.coffee,
      t.shop,
      yesNo(t.again),
      t.because?.replaceAll("_", " ") ?? null,
      t.note,
      day(t.answered_at),
    ]),
  };
}

/** What they said about the coffee at home, and how they made it. */
async function shelfTable(trx: Scoped, userId: string): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("shelf_bag as s")
    .leftJoin("brew_log as b", "b.shelf_bag_id", "s.id")
    .select((e) => [
      "s.coffee_name",
      "s.roaster_name",
      "s.roasted_on",
      "s.cups_left",
      "s.counted_on",
      "s.state",
      "s.would_buy_again",
      "s.note",
      e.fn.count<number>("b.id").as("brews"),
      e.fn.max("b.method").as("method"),
    ])
    .where("s.user_id", "=", userId)
    .groupBy("s.id")
    .orderBy("s.created_at")
    .execute();
  return {
    file: "your-shelf",
    columns: columns(
      ["Coffee", "text"],
      ["Roaster", "text"],
      ["Roasted on", "text"],
      ["Cups left", "number"],
      ["Counted on", "text"],
      ["Where it stands", "text"],
      ["Would buy again", "text"],
      ["Note", "text"],
      ["Cups made with the timer", "number"],
      ["Made as", "text"],
    ),
    rows: rows.map((s) => [
      s.coffee_name,
      s.roaster_name,
      s.roasted_on,
      Number(s.cups_left),
      s.counted_on,
      s.state.replaceAll("_", " "),
      s.would_buy_again === null ? null : yesNo(s.would_buy_again),
      s.note,
      Number(s.brews),
      s.method?.replaceAll("_", " ") ?? null,
    ]),
  };
}

async function noticeTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("notice")
    .select(["created_at", "title", "body"])
    .where("user_id", "=", userId)
    .orderBy("created_at")
    .execute();
  return {
    file: "what-we-told-you-in-the-app",
    columns: columns(["On", "text"], ["Title", "text"], ["What it said", "text"]),
    rows: rows.map((n) => [day(n.created_at), n.title, n.body]),
  };
}

async function pointsTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("points_ledger as l")
    .leftJoin("orders as o", "o.id", "l.order_id")
    .select(["l.created_at", "l.delta", "l.reason", "o.number"])
    .where("l.user_id", "=", userId)
    .orderBy("l.created_at")
    .execute();
  return {
    file: "points",
    columns: columns(["On", "text"], ["Points", "number"], ["What", "text"], ["Order", "text"]),
    rows: rows.map((l) => [day(l.created_at), l.delta, l.reason.replaceAll("_", " "), l.number]),
  };
}

async function reportTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("problem_report as p")
    .innerJoin("orders as o", "o.id", "p.order_id")
    .select(["o.number", "p.reason", "p.note", "p.status", "p.answer", "p.amount_cents", "p.created_at"])
    .where("o.user_id", "=", userId)
    .where("p.reported_by", "=", userId)
    .orderBy("p.created_at")
    .execute();
  return {
    file: "problems-you-reported",
    columns: columns(
      ["Order", "text"],
      ["On", "text"],
      ["What", "text"],
      ["In your words", "text"],
      ["Amount", "money"],
      ["Where it stands", "text"],
      ["Our answer", "text"],
    ),
    rows: rows.map((p) => [
      p.number,
      day(p.created_at),
      p.reason.replaceAll("_", " "),
      p.note,
      p.amount_cents,
      p.status.replaceAll("_", " "),
      p.answer,
    ]),
  };
}

async function letterTable(trx: Scoped, userId: string, day: DayOf): Promise<FolderTable> {
  const rows = await trx
    .selectFrom("support_message as m")
    .innerJoin("support_thread as t", "t.id", "m.thread_id")
    .select(["t.about", "m.body", "m.author", "m.created_at"])
    .where("t.user_id", "=", userId)
    // Lines that we write by ourselves are words of a page, not of a person.
    .where("m.body", "not like", "#%")
    .orderBy("m.created_at")
    .execute();
  return {
    file: "messages",
    columns: columns(["On", "text"], ["About", "text"], ["From", "text"], ["Text", "text"]),
    rows: rows.map((m) => [
      day(m.created_at),
      m.about,
      m.author === "customer" ? "you" : m.author === "us" ? "Eight Blocks" : "the roaster",
      m.body,
    ]),
  };
}
