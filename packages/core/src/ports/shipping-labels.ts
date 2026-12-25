import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";

/** Where a box goes, as the customer typed it. */
export interface Address {
  readonly recipient: string;
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}

/** What the mail says about an address (docs/WORDS.md, part 1). The customer can always overrule it. */
export type AddressAnswer =
  | { readonly says: "fine"; readonly spelled: Address }
  | { readonly says: "unit_missing" }
  | { readonly says: "number_unknown" }
  | { readonly says: "did_you_mean"; readonly spelled: Address }
  | { readonly says: "unknown" }
  /** The service is silent. The address is taken as it is and checked again before the label is bought. */
  | { readonly says: "nothing" };

export interface LabelBought {
  readonly ref: string;
  readonly trackingNumber: string;
  readonly price: Cents;
  readonly expectedOn: PlainDate | null;
  /** A page to print. */
  readonly url: string;
}

/** News about a box. */
export type BoxNews = {
  readonly eventId: string;
  readonly trackingNumber: string;
  readonly at: Date;
  readonly expectedOn: PlainDate | null;
  readonly kind: "scanned" | "moving" | "late" | "delivered" | "returning" | "returned" | "other";
  /** What the mail says, for example why a box comes back. */
  readonly note: string | null;
};

/** The company that sells labels of the mail (EasyPost). */
export interface ShippingLabels {
  checkAddress(address: Address): Promise<AddressAnswer>;
  /** What one box costs today, and how many mail days it takes. */
  price(box: {
    readonly from: Address;
    readonly to: Address;
    readonly grams: number;
  }): Promise<{ readonly price: Cents; readonly daysMin: number; readonly daysMax: number }>;
  /** Buys one label. The same key again gives the same label. */
  buy(box: {
    readonly key: string;
    readonly from: Address;
    readonly to: Address;
    readonly grams: number;
    readonly reference: string;
  }): Promise<LabelBought>;
  /** Money back for a label that was never used. */
  cancel(ref: string): Promise<void>;
  /** Asks the mail to collect boxes at the shop. */
  askToCollect(ask: {
    readonly key: string;
    readonly from: Address;
    readonly on: PlainDate;
    readonly refs: readonly string[];
  }): Promise<{ readonly confirmation: string }>;
  readNews(body: string, signature: string): Promise<BoxNews>;
}
