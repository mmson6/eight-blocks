import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";

/**
 * The account of a shop at the payment company, and the money we send there (Stripe Connect). The owner tells them who
 * the business is and which bank it has, in their form on our page. We never see a tax number or an account number.
 */
export interface PayoutGateway {
  /** The script that draws their form (Web 6.8). */
  readonly formScriptUrl: string;

  /** Opens an account. The same `key` again gives the same account. */
  open(shop: {
    readonly key: string;
    readonly shopId: string;
    readonly name: string;
    readonly email: string;
    readonly country: string;
  }): Promise<{ readonly accountId: string }>;

  /** A secret for the form in the browser. It works once and for a short time, so nobody keeps it. */
  form(accountId: string): Promise<{ readonly secret: string }>;

  look(accountId: string): Promise<ShopAccount>;

  /** From our balance to the shop's account and on to its bank. The same payout again sends nothing twice. */
  send(o: MoneyToSend): Promise<MoneySent & { readonly transferId: string }>;

  /** The bank sent it back. The money waits in the shop's account, and goes out once more from there. */
  sendAgain(o: MoneyToSend): Promise<MoneySent>;
}

export interface MoneyToSend {
  /** Our row, and how many times it goes to the bank with this one. Their news brings both back. */
  readonly id: string;
  readonly attempt: number;
  readonly accountId: string;
  readonly amount: Cents;
  readonly currency: string;
  readonly description: string;
}

export interface MoneySent {
  readonly payoutId: string;
  readonly arrivesOn: PlainDate;
}

export interface ShopAccount {
  /** Money can go there, and from there to a bank. */
  readonly canBePaid: boolean;
  /** "Ending 2207". null: no bank yet. */
  readonly bankLast4: string | null;
  /** They still want to know something before money can go out. */
  readonly asksForMore: boolean;
}
