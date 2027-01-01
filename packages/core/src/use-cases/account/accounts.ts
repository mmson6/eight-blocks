import type { FlavorFamily } from "../../catalog/publish";

/** One switch for each kind of email that is not about an order (Web 4.5). */
export const EMAIL_TOPICS = ["roast_days", "new_coffee", "openings", "one_question"] as const;
export type EmailTopic = (typeof EMAIL_TOPICS)[number];
/** Without an answer. Openings of roasters somebody has never heard of are only for those who want them. */
export const ON_AT_FIRST: Readonly<Record<EmailTopic, boolean>> = {
  roast_days: true,
  new_coffee: true,
  openings: false,
  one_question: true,
};

export interface AddressTyped {
  readonly recipient: string;
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
/** What the mail said when it was typed. `overruled`: "It is right, use it". */
export type AddressChecked = "ok" | "unit_missing" | "overruled" | "unknown";
export interface SavedAddress extends AddressTyped {
  readonly id: string;
  readonly checked: AddressChecked;
  readonly isDefault: boolean;
}

/** Three questions (Web 12.3, App 1.8 to 1.10). Null: skipped. */
export const BREW_WAYS = ["pour_over", "espresso", "french_press", "cold_brew"] as const;
export type BrewWay = (typeof BREW_WAYS)[number];
export interface TasteAnswers {
  readonly brew: BrewWay | null;
  readonly family: FlavorFamily | null;
  /** How long a 12 oz bag lasts them. */
  readonly bagLastsDays: number | null;
}

/** Whoever took the place of an email address, and until when the old one can take it back (Web 5.44). */
export interface EmailChange {
  readonly id: string;
  readonly userId: string;
  readonly from: string;
  readonly to: string;
  readonly changedAt: Date;
  readonly undoUntil: Date;
  readonly undoneAt: Date | null;
}

export type LeftBecause =
  "buys_elsewhere" | "too_many_messages" | "too_expensive" | "no_roaster_near" | "second_account";

/** Somebody who left, and whose last orders are still on their way. */
export interface Leaving {
  readonly id: string;
  readonly email: string;
}

export interface Accounts {
  /** Locks the person. Null: there is no such account. */
  get(userId: string): Promise<{ readonly name: string; readonly email: string } | null>;
  rename(userId: string, name: string): Promise<void>;
  /** For all orders that come: how the counter reads their name. */
  nameForCounter(userId: string, name: string): Promise<void>;
  /** False: this address has an account of its own. */
  setEmail(userId: string, email: string): Promise<boolean>;
  addEmailChange(o: {
    readonly userId: string;
    readonly from: string;
    readonly to: string;
    readonly tokenHash: string;
    readonly at: Date;
    readonly undoUntil: Date;
  }): Promise<string>;
  emailChange(tokenHash: string): Promise<EmailChange | null>;
  /** This one is taken back, and every later one with it: whoever had the account meanwhile may have changed it again. */
  emailChangeUndone(c: EmailChange, at: Date): Promise<void>;
  /** What waits for the old address waits for the new one, and a "stop" holds for both. */
  moveAddress(
    from: string,
    to: string,
    hashes: { readonly from: string; readonly to: string },
  ): Promise<void>;

  /** Signs out everywhere, except in this one browser. */
  endSessions(userId: string, except: string | null): Promise<void>;
  /** All of them, whenever they were made. One of us keeps theirs: another one can only be made with it. */
  dropPasskeys(userId: string): Promise<void>;
  /** Google, Apple and passkeys that were added after this moment. */
  dropWaysSince(userId: string, since: Date): Promise<void>;

  addresses(userId: string): Promise<SavedAddress[]>;
  saveAddress(
    userId: string,
    address: AddressTyped & {
      readonly id: string | null;
      readonly checked: AddressChecked;
      readonly isDefault: boolean;
      readonly at: Date;
    },
  ): Promise<string>;
  deleteAddress(userId: string, id: string): Promise<void>;

  emailTopics(userId: string, emailHash: string): Promise<Record<EmailTopic, boolean>>;
  setEmailTopic(userId: string, emailHash: string, topic: EmailTopic, on: boolean, at: Date): Promise<void>;

  /** What somebody likes. Without any answer we forget what we had. */
  saveTaste(userId: string, answers: TasteAnswers, at: Date): Promise<void>;
  /** Whether what they bought counts for that, too. */
  tasteFromOrders(userId: string, on: boolean): Promise<void>;

  /**
   * After a payment. Whoever buys from a shop for the first time hears before its next roasts: it is what the page of
   * the shops they follow says, and one tap ends it. Somebody who stopped following is not followed again.
   */
  followNew(userId: string, checkoutId: string, at: Date): Promise<void>;

  /** The holder of their cards at the payment company. */
  cardHolder(userId: string): Promise<string | null>;
  setCardHolder(userId: string, holder: string, at: Date): Promise<string>;

  /** Shops that need this person, because nobody else owns them. */
  ownedShops(userId: string): Promise<{ readonly slug: string; readonly name: string }[]>;
  /**
   * Orders that still need a name and an address. `onTheWay`: the coffee is not there yet. `notFinished`: it is, but a report has no answer,
   * or money has not come back to them, or did so in these last days.
   */
  ordersNotOver(
    userId: string,
    o: { readonly moneyBackSince: Date },
  ): Promise<{ readonly onTheWay: number; readonly notFinished: number }>;
  addLeaving(o: {
    readonly userId: string;
    readonly email: string;
    readonly because: LeftBecause | null;
    readonly at: Date;
  }): Promise<string>;
  /**
   * Everything that is only about them goes. Orders that are over lose the name, open ones become the orders of a guest
   * with this address, because they still have to arrive.
   */
  forget(o: {
    readonly userId: string;
    readonly email: string;
    readonly emailHash: string;
    readonly moneyBackSince: Date;
    readonly at: Date;
  }): Promise<void>;
  /** People who left, and whose last order has been over since this moment. */
  leaversDone(overSince: Date): Promise<Leaving[]>;
  /** Now the address goes, too. `isBack`: they have a new account by now, so nobody says goodbye. */
  finishLeaving(l: Leaving, at: Date): Promise<{ readonly isBack: boolean }>;
}
