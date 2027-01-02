import type { UnitOfWork } from "../ports/unit-of-work";
import { mayAskIfRight, reportNow } from "../problems/report-now";
import type { TalkNow } from "../problems/talk-now";
import type { Clock } from "../shared/clock";
import { NotFound, Refused } from "../shared/refused";
import type { Who } from "../shared/who";
import type { OrderRecord, Person, Tx } from "./tx";

// Talking with us (Web 3.35, 10.21, 11.2). One conversation about one thing, and everybody writes under their own name.
// About an order there can be two: what somebody writes to us, which their shop never reads, and the lines of the shop with the answers to them.
// Lines that our own rule writes are a word with "#" in front. `packages/words` holds the sentence.

export type Author = "customer" | "us" | "roastery";
/** Who reads it with them. We read both. */
export type TalkWith = "us" | "shop";

export interface TalkRecord {
  readonly id: string;
  readonly orderId: string | null;
  readonly roasteryId: string | null;
  readonly person: Person;
  /** "from_the_shop": the shop has written first. */
  readonly about: string;
  readonly state: TalkNow;
  readonly solvedAt: Date | null;
}

export interface Talks {
  start(o: {
    /** For one that is about no order. About an order it belongs to whoever has the order, today and later. */
    readonly person: Person | null;
    readonly orderId: string | null;
    readonly roasteryId: string | null;
    readonly about: string;
    readonly reportId: string | null;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** Locks it. Only for whoever may read it. */
  get(id: string): Promise<TalkRecord>;
  ofReport(reportId: string): Promise<{ readonly id: string } | null>;
  /** The conversation about this order that goes on. With us it ends, and the next question starts a new one. With the shop there is only one. */
  openOf(orderId: string, with_: TalkWith): Promise<{ readonly id: string; readonly about: string } | null>;
  say(
    id: string,
    line: {
      readonly author: Author;
      readonly authorId: string | null;
      readonly body: string;
      readonly at: Date;
    },
  ): Promise<void>;
  set(
    id: string,
    change: {
      readonly status?: "open" | "answered" | "closed";
      readonly solvedAt?: Date | null;
      readonly wasAllRight?: boolean;
    },
  ): Promise<void>;
}

/** Somebody stands at the counter, and the shop does not find the bag. We ask it on its screen. */
export async function startTalk(
  tx: Tx,
  o: {
    readonly order: OrderRecord;
    readonly about: "not_found";
    readonly reportId: string;
    readonly now: Date;
  },
): Promise<string> {
  const { id } = await tx.talks.start({
    person: null,
    orderId: o.order.id,
    roasteryId: null,
    about: o.about,
    reportId: o.reportId,
    at: o.now,
  });
  await tx.talks.say(id, { author: "customer", authorId: null, body: "#not_found", at: o.now });
  await tx.talks.say(id, { author: "us", authorId: null, body: "#asked_shop", at: o.now });
  await tx.talks.set(id, { status: "answered" });
  return id;
}

/** The shop answered. If there is a conversation about it, the answer stands there. */
export async function sayInTalk(
  tx: Tx,
  o: { readonly reportId: string; readonly author: Author; readonly body: string; readonly now: Date },
): Promise<void> {
  const talk = await tx.talks.ofReport(o.reportId);
  if (!talk) return;
  await tx.talks.say(talk.id, { author: o.author, authorId: null, body: o.body, at: o.now });
  await tx.talks.set(talk.id, { status: "answered", solvedAt: o.now });
}

export interface TalkDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export interface LineWish {
  readonly body: string;
  /** Goes on in this conversation. */
  readonly talkId: string | null;
  readonly orderNumber: string | null;
  /** About an order: who should read it. */
  readonly with?: TalkWith;
  /** For somebody we do not know yet. */
  readonly email: string | null;
  readonly about: string | null;
  /** They write for their shop. The answer comes to the app for roasteries. */
  readonly shop?: string | null;
}

const MOST = 4000;

/** "Write to us". One of us answers within four working hours. */
export const makeWriteToUs =
  ({ unit, clock }: TalkDeps) =>
  (who: Who, wish: LineWish): Promise<{ readonly talkId: string }> => {
    const body = wish.body.trim();
    if (body.length === 0 || body.length > MOST || body.startsWith("#")) {
      throw new Refused("invalid_request", { field: "body" });
    }
    return unit.run(who, async (tx) => {
      const now = clock.now();
      const order = wish.orderNumber ? await tx.orders.get({ number: wish.orderNumber }) : null;
      const email = wish.email?.trim().toLowerCase() || null;
      const person = who.kind === "user" ? { userId: who.userId, email: null } : { userId: null, email };
      if (!order && person.userId === null && email === null)
        throw new Refused("invalid_request", { field: "email" });
      const going = wish.talkId
        ? await tx.talks.get(wish.talkId)
        : order
          ? await tx.talks.openOf(order.id, wish.with ?? "us")
          : null;
      // The shop writes first, or not at all.
      if (order && wish.with === "shop" && !going) throw new NotFound("conversation");
      const shop = wish.shop ? await tx.shops.withSlug(wish.shop) : null;
      const isTheirs = shop && who.kind === "user" && (await tx.team.roleOf(shop.id, who.userId)) !== null;
      const { id } =
        going ??
        (await tx.talks.start({
          person: order ? null : person,
          orderId: order?.id ?? null,
          roasteryId: isTheirs ? shop.id : null,
          about: wish.about?.trim().slice(0, 80) || "question",
          reportId: null,
          at: now,
        }));
      await tx.talks.say(id, {
        author: "customer",
        authorId: who.kind === "user" ? who.userId : null,
        body,
        at: now,
      });
      await tx.talks.set(id, { status: "open" });
      // The shop had written, and this is the answer to it.
      const ofTalk = going && "orderId" in going ? (going as TalkRecord).orderId : null;
      const orderId = order?.id ?? ofTalk;
      if (orderId && going?.about === "from_the_shop")
        await tx.outbox.add({
          kind: "email",
          email: "wrote_back",
          about: { orderId, talkId: id, at: now.toISOString() },
        });
      return { talkId: id };
    });
  };

export type InTheEnd =
  | { readonly talkId: string }
  /** From the email a week later (Web 5.67). Most reports were solved without a word, so there is no conversation yet. */
  | { readonly number: string; readonly reportId: string };

/**
 * "Was everything all right in the end?" If not, one of us reads it. In the app somebody can say it as soon as we have answered: "That
 * helped" (App 8.4) ends the conversation.
 */
export const makeWasItAllRight =
  ({ unit, clock }: TalkDeps) =>
  (who: Who, about: InTheEnd, yes: boolean, note: string | null = null): Promise<void> =>
    unit.run(who, async (tx) => {
      const now = clock.now();
      const talkId = "talkId" in about ? about.talkId : await talkOfReport(tx, about, now);
      const talk = await tx.talks.get(talkId);
      // One of us is on it.
      if (talk.state.is === "open") throw new Refused("too_late");
      await tx.talks.set(talkId, {
        wasAllRight: yes,
        status: yes ? "closed" : "open",
        solvedAt: yes ? (talk.solvedAt ?? now) : null,
      });
      const text = note?.trim().slice(0, MOST) ?? "";
      const lines = yes ? [] : ["#not_really", ...(text && !text.startsWith("#") ? [text] : [])];
      for (const body of lines) {
        await tx.talks.say(talkId, { author: "customer", authorId: null, body, at: now });
      }
    });

async function talkOfReport(
  tx: Tx,
  { number, reportId }: { readonly number: string; readonly reportId: string },
  now: Date,
): Promise<string> {
  const order = await tx.orders.get({ number });
  const report = await tx.problems.get(reportId);
  if (report.orderId !== order.id || !mayAskIfRight(reportNow(report))) throw new NotFound("report");
  const known = await tx.talks.ofReport(reportId);
  if (known) return known.id;
  const { id } = await tx.talks.start({
    person: null,
    orderId: order.id,
    roasteryId: null,
    about: "after_a_problem",
    reportId,
    at: now,
  });
  await tx.talks.set(id, { status: "answered", solvedAt: now });
  return id;
}

/** A line from the shop about an order (Web 7.14). The answer comes to us, and the shop never sees an address. */
export const makeShopWrites =
  ({ unit, clock }: TalkDeps) =>
  (
    m: { readonly userId: string; readonly shopId: string },
    number: string,
    text: string,
  ): Promise<{ readonly talkId: string }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      if (order.shop.id !== m.shopId) throw new NotFound("order");
      if (!(await tx.team.mayWrite(m.shopId, m.userId))) throw new Refused("not_yours", { needs: "manager" });
      const body = text.trim();
      if (body.length < 2 || body.length > 1000) throw new Refused("invalid_request", { field: "body" });
      const going = await tx.talks.openOf(order.id, "shop");
      const { id } =
        going ??
        (await tx.talks.start({
          person: null,
          orderId: order.id,
          roasteryId: order.shop.id,
          about: "from_the_shop",
          reportId: null,
          at: now,
        }));
      await tx.talks.say(id, { author: "roastery", authorId: m.userId, body, at: now });
      await tx.talks.set(id, { status: "answered", solvedAt: null });
      await tx.outbox.add({
        kind: "email",
        email: "line_from_shop",
        about: { talkId: id, at: now.toISOString() },
      });
      return { talkId: id };
    });
