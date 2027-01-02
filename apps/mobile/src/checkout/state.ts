import type { Bag } from "@eightblocks/contracts";
import { makeShared } from "@eightblocks/phone/api/shared";

export interface TypedAddress {
  readonly street: string;
  readonly unit: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
export const noAddress = (region: string): TypedAddress => ({
  street: "",
  unit: "",
  city: "",
  region,
  postalCode: "",
});

/** What somebody typed on the way to paying. The sheets change it, and the page shows it. */
export const checkout = makeShared<{
  readonly email: string;
  /** null: the name of the account. */
  readonly name: string | null;
  /** One of the addresses they keep. null: the first one. */
  readonly addressId: string | null;
  /** Typed by somebody without an account. */
  readonly address: TypedAddress | null;
  /** The mail writes one of the addresses they keep in another way, and they said yes to it. */
  readonly corrected: { readonly id: string; readonly address: TypedAddress } | null;
  /** The mail does not know this address, and they said that it is right. It is asked about any other one. */
  readonly right: TypedAddress | null;
  readonly usePoints: boolean;
  /**
   * The checkout that this phone has begun, what was asked when it began, and what it said last: with the exact postage, and without a
   * discount that does not apply. It counts as long as nothing else is asked.
   */
  readonly begun: { readonly id: string; readonly asked: string; readonly bag: Bag } | null;
}>({
  email: "",
  name: null,
  addressId: null,
  address: null,
  corrected: null,
  right: null,
  usePoints: false,
  begun: null,
});

/** An address that somebody keeps, as it stands in the fields. */
export const typedOf = (a: {
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}): TypedAddress => ({
  street: a.street,
  unit: a.unit ?? "",
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
});

/** What the API takes. */
export const asInput = (a: TypedAddress, recipient: string) => ({
  recipient: recipient.trim(),
  street: a.street.trim(),
  unit: a.unit.trim() || null,
  city: a.city.trim(),
  region: a.region.trim().toUpperCase(),
  postalCode: a.postalCode.trim(),
});

export type AddressTo = ReturnType<typeof asInput> & { readonly overruled: boolean };

/** Whether they said of this very address that it is right. A gift, or another address of theirs, is not meant by it. */
export const isSaidRight = (right: TypedAddress | null, to: AddressTo): boolean => {
  const line = (a: TypedAddress) => JSON.stringify(asInput(a, ""));
  return right !== null && line(right) === line(typedOf(to));
};

export function missingInAddress(a: TypedAddress): Partial<Record<keyof TypedAddress, string>> {
  return {
    ...(a.street.trim().length < 3 ? { street: "Type the street and number." } : {}),
    ...(a.city.trim() ? {} : { city: "Type the city." }),
    ...(/^[A-Za-z]{2}$/.test(a.region.trim()) ? {} : { region: "Two letters, like IL." }),
    ...(/^\d{5}(-\d{4})?$/.test(a.postalCode.trim()) ? {} : { postalCode: "Five numbers." }),
  };
}
/** "2718 W Palmer St, Apt 2, 60647" */
export const inOneLine = (a: {
  readonly street: string;
  readonly unit: string | null;
  readonly postalCode: string;
}): string => [a.street, a.unit, a.postalCode].filter(Boolean).join(", ");
