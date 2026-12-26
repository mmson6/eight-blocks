import type { SavedCards } from "../../ports/saved-cards";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { LetPaymentGo } from "../buy";
import { closeOne } from "../close-checkout";
import { oneByOne } from "../one-by-one";
import { endAll } from "../regular/theirs";
import type { Tx } from "../tx";
import { leaveCompanies, onlyTheirs } from "../wholesale/leaving";
import type { LeftBecause } from "./accounts";

// A copy of one's data, and leaving (Web 4.3, 4.7, 5.23; docs/JOBS_AND_MESSAGES.md, part 5).

const DAY = 86_400_000;
/** The link in the email with a copy of the data. */
const COPY_DAYS = 7;
/** An order can still be reported so long after it is over. Then nobody needs its name any more. */
export const FORGET_AFTER_DAYS = 14;

export interface GoodbyeDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly savedCards: SavedCards;
  readonly letPaymentGo: LetPaymentGo;
}

/** Before this moment an order was over for good. */
const ago = (at: Date): Date => new Date(at.getTime() - FORGET_AFTER_DAYS * DAY);
const stillPaying = (): Refused => new Refused("changed_meanwhile", { why: "still_paying" });

/** The link in the email. The file is made when somebody opens it, so nothing personal lies around meanwhile. */
export const copyToken = (secrets: Secrets, userId: string, at: Date): string =>
  secrets.sign(`copy:${userId}:${at.getTime() + COPY_DAYS * DAY}`);

export function makeGoodbye({ unit, clock, secrets, savedCards, letPaymentGo }: GoodbyeDeps) {
  return {
    /** "Send me a copy." Once a day is enough. */
    askForCopy: (userId: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const day = clock.now().toISOString().slice(0, 10);
        if (!(await tx.once(`copy:${userId}:${day}`))) return;
        await tx.outbox.add({ kind: "email", email: "copy_of_data", about: { userId, day } });
      }),

    /** Only for the person it is about, and only while the link works. */
    mayOpenCopy(userId: string, token: string): void {
      const [what, whose, until] = (secrets.readSigned(token) ?? "").split(":");
      if (what !== "copy" || whose !== userId) throw new NotFound("link");
      if (Number(until) <= clock.now().getTime()) throw new Refused("code_ended");
    },

    lookAtLeaving: (userId: string) =>
      unit.look(SYSTEM, async (tx) => ({
        ...(await tx.accounts.ordersNotOver(userId, { moneyBackSince: ago(clock.now()) })),
        owns: await tx.accounts.ownedShops(userId),
        /** Businesses that nobody else orders for. They get no more coffee. */
        endsFor: (await onlyTheirs(tx, userId)).map((c) => ({ slug: c.slug, name: c.name })),
      })),

    /** "Delete my account." Today, except for what an open order still needs. */
    async leave(userId: string, because: LeftBecause | null): Promise<void> {
      // What they are paying for in another window ends first. If it was paid a moment ago, it is an order like the others.
      const open = await unit.run(SYSTEM, async (tx) => {
        await whoMayGo(tx, userId);
        return tx.checkouts.openOf(userId);
      });
      for (const c of open) if (!c.isTurn && (await letPaymentGo(c)) === "working") throw stillPaying();

      await unit.run(SYSTEM, async (tx) => {
        const person = await whoMayGo(tx, userId);
        const at = clock.now();
        for (const c of await tx.checkouts.openOf(userId)) {
          // Pressed in this very moment, or a regular order whose time has come. Nobody may pay for something that is not there any more.
          if (c.isPaying) throw stillPaying();
          if (!c.isTurn) await closeOne(tx, c.id, at);
        }
        const moneyBackSince = ago(at);
        const { onTheWay, notFinished } = await tx.accounts.ordersNotOver(userId, { moneyBackSince });
        const waits = onTheWay + notFinished > 0;
        const holder = await tx.accounts.cardHolder(userId);
        const id = await tx.accounts.addLeaving({ userId, email: person.email, because, at });
        const emailHash = secrets.fingerprint(person.email.toLowerCase());
        // Points cannot be turned into money, and nobody is there to use them any more.
        await tx.points.lock(userId);
        const points = await tx.points.free(userId);
        if (points !== 0) await tx.points.add({ userId, points: -points, because: "expire", at });
        // What the bank keeps ready for the next box is let go.
        await endAll(tx, userId, "customer", at);
        await leaveCompanies(tx, userId, at);
        await tx.accounts.forget({ userId, email: person.email, emailHash, moneyBackSince, at });
        if (holder) await tx.outbox.add({ kind: "forget_cards", about: { holder } });
        if (!waits) await sayGoodbye(tx, { id, email: person.email }, at);
      });
    },

    /** Every night: the last order is over, and its 14 days have passed. */
    async finish(): Promise<number> {
      const at = clock.now();
      const done = await unit.run(SYSTEM, (tx) => tx.accounts.leaversDone(ago(at)));
      return oneByOne(done, async (l) => {
        await unit.run(SYSTEM, (tx) => sayGoodbye(tx, l, at));
        return 1;
      });
    },

    forgetCards: (holder: string): Promise<void> => savedCards.forget(holder),
  };
}

/** A shop always has somebody who answers for it. */
async function whoMayGo(tx: Tx, userId: string): Promise<{ readonly email: string }> {
  const person = await tx.accounts.get(userId);
  if (!person) throw new NotFound("account");
  const owns = await tx.accounts.ownedShops(userId);
  if (owns.length > 0) throw new Refused("not_yours", { why: "owns_a_shop", shops: owns });
  return person;
}

/** The last email we ever send them. Its address is written into the message, because it stands nowhere else any more. */
async function sayGoodbye(
  tx: Tx,
  l: { readonly id: string; readonly email: string },
  at: Date,
): Promise<void> {
  const { isBack } = await tx.accounts.finishLeaving(l, at);
  if (!isBack)
    await tx.outbox.add({ kind: "email", email: "account_deleted", about: { id: l.id, to: l.email } });
}
