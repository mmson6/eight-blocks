/** What our server said about a payment, as far as the card sheet has to know it. */
export type Served =
  /** It went through, or the bank asks something (`asks`). The sheet looks itself, with this. */
  | { readonly secret: string; readonly asks?: true }
  /** Nothing was charged. The page says why. */
  | { readonly no: string };
export type Serve = (cardToken: string) => Promise<Served>;

/**
 * `served`: our server heard of it, and what it said is known. `stopped`: they closed it, and nothing happened. `refused`: the bank said no
 * after its question. `failed`: it broke before our server heard of it, so nothing was charged.
 */
export type HowPaid = "served" | "stopped" | "refused" | "failed";

export interface PayFor {
  /** About so much. What is charged is said when it is charged. */
  readonly totalCents: number;
  readonly name: string;
  readonly email: string;
  /** Somebody is signed in, so the cards they keep are there. */
  readonly hasAccount: boolean;
  /** The first one of many, or only to keep a card for them (App 7.3, 7.9). */
  readonly again?: "regular" | "keep" | undefined;
}

export interface Paying {
  readonly state: "loading" | "ready" | "failed";
  /** "Visa 6411", "Apple Pay". null: nothing is chosen yet. */
  readonly chosen: string | null;
  /** Lets somebody choose. False: they closed it, and everything is as before. */
  choose(): Promise<boolean>;
  /**
   * Pays so many cents with what is chosen. The card sheet asks for a finger or a face where it has to, gives our server a word for the card, and lets the
   * bank ask its question.
   */
  confirm(serve: Serve, cents: number): Promise<HowPaid>;
  /** Straight with Apple Pay or Google Pay, whatever else is chosen: the button in the bag. */
  byWallet(serve: Serve, cents: number): Promise<HowPaid>;
  retry(): void;
}
