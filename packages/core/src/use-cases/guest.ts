import type { Secrets } from "../ports/secrets";
import type { UnitOfWork } from "../ports/unit-of-work";
import type { Clock } from "../shared/clock";
import { NotFound, Refused } from "../shared/refused";
import { SYSTEM } from "../shared/who";
import type { Tx } from "./tx";

// Somebody buys without an account. Their email is what they typed, and nobody has confirmed it. A link in the
// receipt opens that one payment, and signing in with a code for this address brings all of them into the account.

export interface GuestDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

/** For half an hour after paying, in the same browser, a mistyped address can be corrected (Web 2.7). */
export const CORRECT_EMAIL_MINUTES = 30;
/** How often the same receipt may go out again. */
const MOST_ROUNDS = 5;

export const mayCorrectEmail = (paidAt: Date | null, isGuest: boolean, now: Date): boolean =>
  isGuest && paidAt !== null && now.getTime() - paidAt.getTime() < CORRECT_EMAIL_MINUTES * 60_000;

/** The receipt goes out once more. With a new address the links in the first one stop. */
export const makeReceiptAgain =
  ({ unit, clock }: Omit<GuestDeps, "secrets">) =>
  (checkoutId: string, newEmail: string | null): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const paid = await tx.guests.paid(checkoutId);
      if (!paid) throw new NotFound("checkout");
      const email = newEmail?.trim().toLowerCase() ?? null;
      const corrected = email !== null && email !== paid.email;
      if (corrected && !mayCorrectEmail(paid.paidAt, paid.userId === null, now))
        throw new Refused("too_late");
      if (paid.receipts >= MOST_ROUNDS) throw new Refused("too_often");
      if (corrected) await tx.guests.changeEmail(checkoutId, email, now);
      await tx.outbox.add({
        kind: "email",
        email: "receipt",
        about: { checkoutId, round: String(paid.receipts + 1) },
      });
    });

export interface OpenedReceipt {
  readonly checkoutId: string;
  readonly numbers: readonly string[];
}

/** The button "View my order" in a receipt. Whoever can open it reads that mailbox. */
export const makeOpenReceipt =
  ({ unit, clock, secrets }: GuestDeps) =>
  (token: string): Promise<OpenedReceipt> =>
    unit.run(SYSTEM, async (tx) => {
      const opened = await tx.guests.openLink(secrets.fingerprint(token), clock.now());
      if (!opened) throw new NotFound("link");
      return opened;
    });

/** "Did not place this order?" The address comes off, the order itself goes on. */
export const makeNotMyOrder =
  ({ unit, clock, secrets }: GuestDeps) =>
  (token: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const opened = await tx.guests.openLink(secrets.fingerprint(token), clock.now());
      if (!opened) throw new NotFound("link");
      await tx.guests.forgetEmail(opened.checkoutId, clock.now());
      await tx.outbox.add({ kind: "alarm", about: { what: "not_my_order", checkoutId: opened.checkoutId } });
    });

/** This address is confirmed now, so what was bought with it belongs to this account. */
export const makeBringGuestOrders =
  ({ unit, clock }: Pick<GuestDeps, "unit" | "clock">) =>
  (person: { readonly userId: string; readonly email: string }): Promise<void> =>
    unit.run(SYSTEM, (tx) => tx.guests.bringInto(person.userId, person.email.toLowerCase(), clock.now()));

export interface Guests {
  /** null: not there, or not paid. */
  paid(checkoutId: string): Promise<{
    readonly userId: string | null;
    readonly email: string | null;
    readonly paidAt: Date | null;
    /** How often the receipt went out. */
    readonly receipts: number;
  } | null>;
  /** Also ends the links that went to the old address. */
  changeEmail(checkoutId: string, email: string, at: Date): Promise<void>;
  openLink(tokenHash: string, at: Date): Promise<OpenedReceipt | null>;
  forgetEmail(checkoutId: string, at: Date): Promise<void>;
  /** Also follows the shops they bought from. Somebody who had left and is back is not leaving any more. */
  bringInto(userId: string, email: string, at: Date): Promise<void>;
  /** Has anybody bought something with this address? */
  hasOrders(email: string): Promise<boolean>;
}
