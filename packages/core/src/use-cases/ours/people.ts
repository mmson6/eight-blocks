import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { makeGoodbye } from "../account/goodbye";
import { endAll } from "../regular/theirs";
import { bringAlong } from "../regular/turns";
import type { Tx } from "../tx";
import type { Us } from "./log";

// What we may do for one customer (Web 10.20). Each step asks why, and the log keeps it with our name.

export interface PersonWeKnow {
  /** null: a guest, known only by the address of a payment. */
  readonly userId: string | null;
  readonly email: string;
}

export interface OurCustomers {
  /** An account, or "guest-" and the id of a payment. */
  person(id: string): Promise<PersonWeKnow | null>;
  /** No new orders from this account or this address. What is paid goes on. */
  stop(
    o: PersonWeKnow & { readonly because: string; readonly by: string; readonly at: Date },
  ): Promise<boolean>;
  resume(o: PersonWeKnow, at: Date): Promise<boolean>;
  byEmail(email: string): Promise<{ readonly userId: string } | null>;
  /** Everything of `from` belongs to `to` from now on, and `from` is gone. */
  join(o: { readonly from: string; readonly to: string; readonly at: Date }): Promise<void>;
}

export interface OurPeopleDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly goodbye: Pick<ReturnType<typeof makeGoodbye>, "askForCopy" | "leave">;
}

export function makeOurPeople({ unit, clock, goodbye }: OurPeopleDeps) {
  const known = async (tx: Tx, id: string): Promise<PersonWeKnow> => {
    const p = await tx.ourCustomers.person(id);
    if (!p) throw new NotFound("customer");
    return p;
  };
  const withAccount = async (tx: Tx, id: string): Promise<{ userId: string; email: string }> => {
    const { userId, email } = await known(tx, id);
    if (!userId) throw new Refused("too_late", { why: "guest" });
    return { userId, email };
  };
  const log = (
    tx: Tx,
    us: Us,
    id: string,
    what: Parameters<Tx["ourLog"]["write"]>[0]["what"],
    because: string,
  ) =>
    tx.ourLog.write({
      by: us.email,
      what,
      about: { kind: "customer", id },
      because,
      at: clock.now(),
    });

  return {
    signOut: (us: Us, id: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const { userId } = await withAccount(tx, id);
        await tx.accounts.endSessions(userId, null);
        await log(tx, us, id, "signed_out", because);
      }),

    /** The email with the link goes to them, never to us. */
    async sendData(us: Us, id: string, because: string): Promise<void> {
      const { userId } = await unit.run(SYSTEM, (tx) => withAccount(tx, id));
      await goodbye.askForCopy(userId);
      await unit.run(SYSTEM, (tx) => log(tx, us, id, "data_sent", because));
    },

    /** The same as "Delete my account", with the same rules: an open order still arrives. */
    async remove(us: Us, id: string, because: string): Promise<void> {
      const { userId } = await unit.run(SYSTEM, (tx) => withAccount(tx, id));
      await goodbye.leave(userId, null);
      await unit.run(SYSTEM, (tx) => log(tx, us, id, "account_deleted", because));
    },

    stop: (us: Us, id: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const person = await known(tx, id);
        if (!(await tx.ourCustomers.stop({ ...person, because, by: us.email, at: clock.now() }))) {
          throw new Refused("changed_meanwhile", { why: "stopped" });
        }
        if (person.userId) await endAll(tx, person.userId, "us", clock.now());
        await log(tx, us, id, "account_stopped", because);
      }),

    resume: (us: Us, id: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const person = await known(tx, id);
        if (!(await tx.ourCustomers.resume(person, clock.now()))) {
          throw new Refused("changed_meanwhile", { why: "not_stopped" });
        }
        await log(tx, us, id, "account_resumed", because);
      }),

    /** Two accounts of one person. The one whose page this is stays. */
    join: (us: Us, id: string, email: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const { userId } = await withAccount(tx, id);
        const other = await tx.ourCustomers.byEmail(email.trim().toLowerCase());
        if (!other) throw new Refused("not_found", { field: "email" });
        if (other.userId === userId) throw new Refused("invalid_request", { why: "the_same" });
        // Whoever owns a shop or works at one keeps the account that the team knows.
        const owns = await tx.accounts.ownedShops(other.userId);
        if (owns.length > 0) throw new Refused("not_yours", { why: "owns_a_shop", shops: owns });
        const at = clock.now();
        if ((await tx.checkouts.openOf(other.userId)).some((c) => c.isPaying))
          throw new Refused("changed_meanwhile", { why: "still_paying" });
        // Only one of the two numbers at the payment company stays, with its cards.
        const holder = await tx.accounts.cardHolder(other.userId);
        const keepsCards = (await tx.accounts.cardHolder(userId)) === null;
        await bringAlong(tx, { from: other.userId, to: userId, keepsCards }, at);
        await tx.ourCustomers.join({ from: other.userId, to: userId, at });
        if (holder && !keepsCards) await tx.outbox.add({ kind: "forget_cards", about: { holder } });
        await log(tx, us, id, "accounts_joined", because);
      }),
  };
}
