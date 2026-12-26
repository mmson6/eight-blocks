import type { PulledOrder } from "../business/connected";

/** What opens the account of a shop at another company, for reading. */
export interface StoreKeys {
  readonly access: string;
  /** Null: it does not run out. */
  readonly accessUntil: Date | null;
  readonly refresh: string | null;
  readonly refreshUntil: Date | null;
}
/** The other side does not let us in any more: the owner took it back, or the keys are too old. */
export class SignedOut extends Error {
  override readonly name = "SignedOut";
}

/** A shop system or a register that a roaster uses for its own sales, and that tells us about them. We only ever read. */
export interface SalesSystem {
  /** Null: they are good for a while yet. `atOnce`: they are not, whatever stands on them. */
  renewed(externalId: string, keys: StoreKeys, atOnce?: boolean): Promise<StoreKeys | null>;
  /** Every order that changed since then, oldest change first. `until`: from there we go on next time. */
  orders(o: {
    readonly externalId: string;
    readonly access: string;
    readonly since: Date;
    readonly timeZone: string;
    /** Also who bought. Else we do not even ask. */
    readonly people: boolean;
  }): Promise<{
    readonly orders: readonly PulledOrder[];
    readonly until: Date;
    /** There is more than fits into one go. */
    readonly more: boolean;
  }>;
  /** We give the keys back. */
  close(externalId: string, keys: StoreKeys): Promise<void>;
}

/** The owner says yes on a page of the other company, and comes back from there. */
export interface SaysYesThere {
  /** False: nobody has given us an account with this company yet. */
  readonly works: boolean;
  askUrl(state: string): string;
  /** What came back in the address, turned into keys. Null: the owner said no, or it is no answer of theirs. */
  opened(
    query: Readonly<Record<string, string>>,
  ): Promise<{ readonly externalId: string; readonly name: string; readonly keys: StoreKeys } | null>;
}

/**
 * Why a key that an owner has made does not open the store. no_store: nothing is at this address. other_account: the key was made in
 * another account than the one of the store. not_installed, wrong_key, may_not_read: as they say. not_allowed: orders hold names of
 * customers, and for those the owner has to say yes once more. no_names: they may be read, but without names.
 */
export type KeyProblem =
  "no_store" | "other_account" | "not_installed" | "wrong_key" | "may_not_read" | "not_allowed" | "no_names";

/** The owner makes a key in the store and gives it to us. Nobody has to approve us for that. */
export interface OpensWithKey {
  /** "blue-door", or the address of the page on which they work. Null: that is no store of theirs. */
  storeAt(typed: string): string | null;
  /** Tries the key before anything is kept. */
  withKey(o: {
    readonly store: string;
    readonly id: string;
    readonly secret: string;
    readonly people: boolean;
  }): Promise<StoreKeys | KeyProblem>;
}

export interface SalesSystems {
  readonly shopify: SalesSystem & OpensWithKey;
  readonly square: SalesSystem & SaysYesThere;
}
