import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { Us } from "./log";

// What people write to us, and what we write back (Web 10.21, 10.26): conversations, reports about a page of the directory,
// and concerns about a shop. A computer never answers a customer without one of us.

export interface OurLetters {
  /** false: somebody else has settled it. The answer, if there is one, goes to whoever left an email. */
  finish(
    kind: "listing" | "concern",
    id: string,
    o: { readonly outcome: string; readonly answer: string | null; readonly by: string; readonly at: Date },
  ): Promise<boolean>;
  /** Writes a ready answer. `id` null: a new one. The same title twice: not_unique. */
  saveAnswer(o: {
    readonly id: string | null;
    readonly about: string;
    readonly body: string;
    readonly at: Date;
  }): Promise<{ readonly id: string } | "not_unique">;
  deleteAnswer(id: string): Promise<boolean>;
  answerWasUsed(id: string): Promise<void>;
}

export interface OurLettersDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

const MOST = 4000;
const lineOf = (text: string): string => {
  const body = text.trim();
  // A word with "#" in front is a line of our own rule.
  if (body.length === 0 || body.length > MOST || body.startsWith("#")) {
    throw new Refused("invalid_request", { field: "body" });
  }
  return body;
};

export function makeOurLetters({ unit, clock }: OurLettersDeps) {
  return {
    /** "Write to Dana": a conversation that we begin. With an order it goes on where the last one about it is open. */
    writeTo: (
      us: Us,
      customerId: string,
      o: { readonly body: string; readonly orderNumber: string | null },
    ): Promise<{ readonly talkId: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const body = lineOf(o.body);
        const known = await tx.ourCustomers.person(customerId);
        if (!known) throw new NotFound("customer");
        const person = known.userId
          ? { userId: known.userId, email: null }
          : { userId: null, email: known.email };
        const order = o.orderNumber ? await tx.orders.get({ number: o.orderNumber }) : null;
        const going = order ? await tx.talks.openOf(order.id, "us") : null;
        const { id } =
          going ??
          (await tx.talks.start({
            person: order ? null : person,
            orderId: order?.id ?? null,
            roasteryId: null,
            about: "from_us",
            reportId: null,
            at,
          }));
        await tx.talks.say(id, { author: "us", authorId: us.email, body, at });
        await tx.talks.set(id, { status: "answered" });
        await tx.outbox.add({
          kind: "email",
          email: "our_answer",
          about: { talkId: id, at: at.toISOString() },
        });
        return { talkId: id };
      }),

    /** Our answer in a conversation. They get it by email too, with a link to the conversation. */
    answer: (
      us: Us,
      talkId: string,
      o: { readonly body: string; readonly close: boolean; readonly from: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const talk = await tx.talks.get(talkId);
        await tx.talks.say(talk.id, { author: "us", authorId: us.email, body: lineOf(o.body), at });
        await tx.talks.set(talk.id, { status: o.close ? "closed" : "answered" });
        if (o.from) await tx.ourLetters.answerWasUsed(o.from);
        await tx.outbox.add({ kind: "email", email: "our_answer", about: { talkId, at: at.toISOString() } });
      }),

    /** A report about a page, or a concern about a shop, is settled. */
    finish: (
      us: Us,
      kind: "listing" | "concern",
      id: string,
      o: { readonly outcome: string; readonly answer: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const answer = o.answer?.trim() ? lineOf(o.answer) : null;
        if (!(await tx.ourLetters.finish(kind, id, { outcome: o.outcome, answer, by: us.email, at }))) {
          throw new Refused("changed_meanwhile");
        }
        // Whoever tells us about a page was promised to hear when it is done, also without a word of ours.
        if (answer || kind === "listing") {
          await tx.outbox.add({ kind: "email", email: "letter_answered", about: { kind, id } });
        }
        await tx.ourLog.write({
          by: us.email,
          what: kind === "listing" ? "report_done" : "concern_done",
          about: { kind: kind === "listing" ? "listing" : "roastery", id },
          because: o.outcome,
          at,
        });
      }),

    saveAnswer: (
      us: Us,
      o: { readonly id: string | null; readonly about: string; readonly body: string },
    ): Promise<{ readonly id: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const saved = await tx.ourLetters.saveAnswer({ ...o, body: lineOf(o.body), at });
        if (saved === "not_unique") throw new Refused("changed_meanwhile", { why: "same_title" });
        await tx.ourLog.write({
          by: us.email,
          what: "answer_saved",
          about: { kind: "answer", id: saved.id },
          after: { about: o.about },
          at,
        });
        return saved;
      }),

    deleteAnswer: (us: Us, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.ourLetters.deleteAnswer(id))) throw new NotFound("answer");
        await tx.ourLog.write({
          by: us.email,
          what: "answer_saved",
          about: { kind: "answer", id },
          after: { deleted: true },
          at: clock.now(),
        });
      }),
  };
}
