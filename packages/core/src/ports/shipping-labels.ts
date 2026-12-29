import type { BoxWord } from "../orders/box-news";
import type { BoxSize, Parcel } from "../pricing/parcel";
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

/** News about a box, in the words of the mail. What they mean for an order: `whatItMeans`. */
export interface BoxNews {
  readonly eventId: string;
  readonly trackingNumber: string;
  readonly at: Date;
  readonly expectedOn: PlainDate | null;
  readonly kind: BoxWord;
  /** What the mail says, for example why a box comes back. */
  readonly note: string | null;
  /** Where it was scanned. */
  readonly postalCode: string | null;
}

/** The mail has weighed and measured a box, and it is not what its label said. */
export interface BoxMeasured {
  readonly kind: "measured";
  readonly eventId: string;
  /** Their number for the bill about it. It can get another sum later. */
  readonly billId: string;
  /** Their number for the box. */
  readonly ref: string;
  /** What the label costs more than it did. Below zero: less. */
  readonly more: Cents;
  /** The word of the mail for it, such as "Weight". */
  readonly because: string;
  readonly grams: number | null;
  readonly size: BoxSize | null;
}

/** What proves that news come from the label company. */
export interface SignedNews {
  readonly signature: string;
  /** Their newer way to sign, which covers the time and the address as well. */
  readonly newer: { readonly signature: string; readonly at: string; readonly path: string } | null;
}

export interface BoxToSend {
  readonly from: Address;
  readonly to: Address;
  readonly parcel: Parcel;
}

/** The company that sells labels of the mail (EasyPost). */
export interface ShippingLabels {
  checkAddress(address: Address): Promise<AddressAnswer>;
  /** What one box costs today, and how many mail days it takes. */
  price(
    box: BoxToSend,
  ): Promise<{ readonly price: Cents; readonly daysMin: number; readonly daysMax: number }>;
  /** Tells them about a box. This costs nothing yet. The answer is their number for it, which we keep before we buy. */
  prepare(
    box: BoxToSend & {
      readonly reference: string;
      /** The day that stands on the label, if it is not today. */
      readonly on: PlainDate | null;
    },
  ): Promise<string>;
  /** Buys the label for a box they know. After a silence nobody knows whether it was bought, so it looks first: twice is once. */
  buy(ref: string): Promise<LabelBought>;
  /** Asks for the money back. Twice is once, and a label that was never bought costs nothing. Throws if they refuse. */
  cancel(ref: string): Promise<void>;
  /** How a box stands, in case their news did not reach us. The same state asked twice is the same news. */
  look(ref: string): Promise<BoxNews | null>;
  /** The mail collects these boxes on this day. Asked again with the same key it is one visit. */
  askToCollect(ask: {
    readonly key: string;
    readonly from: Address;
    readonly phone: string | null;
    readonly on: PlainDate;
    readonly refs: readonly string[];
  }): Promise<{ readonly confirmation: string }>;
  /** Checks that the text came from them, and reads it. Null: it is not about a box. */
  readNews(body: string, signed: SignedNews): Promise<BoxNews | BoxMeasured | null>;
}
