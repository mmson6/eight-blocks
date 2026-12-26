import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";

/** One line of an account at a bank. Below zero: money left. */
export interface BankLine {
  readonly id: string;
  readonly on: PlainDate;
  readonly amount: number;
  readonly description: string;
}

/**
 * The bank account of a shop, to look at and never to move money. The owner signs in at the bank in a window of the company that
 * stands between, so neither the name nor the password for it ever reaches us.
 */
export interface BankFeed {
  readonly works: boolean;
  /** What the page needs to open that window. `before`: an account that this shop has shown us already. */
  begin(o: {
    readonly shopId: string;
    readonly before: string | null;
  }): Promise<{ readonly session: string; readonly browserSecret: string }>;
  /** The accounts that the owner has picked in it. */
  opened(session: string): Promise<readonly { readonly id: string; readonly name: string }[]>;
  /** What the bank has booked since that day. `SignedOut`: the bank wants the owner to sign in again. */
  lines(o: {
    readonly account: string;
    readonly since: PlainDate;
    readonly timeZone: string;
  }): Promise<readonly BankLine[]>;
  /** Null: the bank does not say. A credit card holds nothing: what is owed on it is no money in the bank. */
  balance(account: string): Promise<Cents | null>;
  close(account: string): Promise<void>;
}
