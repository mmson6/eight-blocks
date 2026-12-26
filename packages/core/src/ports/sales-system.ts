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

/**
 * A shop system or a register that a roaster uses for its own sales, and that tells us about them after its owner has said yes
 * there. We only ever read.
 */
export interface SalesSystem {
  /** False: nobody has given us an account with this company yet. */
  readonly works: boolean;
  /** Do they ask for the address of the store first? Then this makes it whole. Null: that is no store of theirs. */
  storeAt(typed: string): string | null;
  /** The page of the other company on which the owner says yes. */
  askUrl(o: { readonly store: string | null; readonly state: string; readonly backTo: string }): string;
  /**
   * What came back in the address, turned into keys. Null: the other company did not write this, or the owner said no there.
   */
  opened(
    query: Readonly<Record<string, string>>,
    backTo: string,
  ): Promise<{ readonly externalId: string; readonly name: string; readonly keys: StoreKeys } | null>;
  /** Null: they are good for a while yet. */
  renewed(externalId: string, keys: StoreKeys): Promise<StoreKeys | null>;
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

/**
 * What a shop system passes on because the law gives it to the customers of a store: one asks what is known about them, or wants to
 * be forgotten, or the store has thrown our app out and every name from there goes.
 */
export type StoreNews =
  | { readonly kind: "asks" | "forget"; readonly store: string; readonly email: string }
  | { readonly kind: "forget_store"; readonly store: string };

export interface SalesSystems {
  readonly shopify: SalesSystem & {
    /** Throws `NotSigned` if it did not come from them. Null: nothing that is for us. */
    readNews(body: string, topic: string, signature: string): StoreNews | null;
  };
  readonly square: SalesSystem;
}
