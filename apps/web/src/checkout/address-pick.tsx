"use client";

import type { SavedAddress } from "@eightblocks/contracts";
import { Choices } from "@eightblocks/ui";
import type { TypedAddress } from "./address-fields";

/** What is chosen when none of the addresses that somebody keeps is the one. */
export const ANOTHER = "another";

export const typedOf = (a: SavedAddress): TypedAddress => ({
  street: a.street,
  unit: a.unit ?? "",
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
});

/** The addresses that somebody keeps in their account, and one more line for another one. */
export function AddressPick({
  saved,
  pick,
  onPick,
  another,
}: {
  readonly saved: readonly SavedAddress[];
  readonly pick: string;
  readonly onPick: (id: string) => void;
  /** What happens to an address that is typed now. */
  readonly another: string;
}) {
  if (saved.length === 0) return null;
  return (
    <Choices
      name="to"
      legend="Address"
      hideLegend
      value={pick}
      onChange={onPick}
      options={[
        ...saved.map((a) => ({
          value: a.id,
          title: [a.street, a.unit].filter(Boolean).join(", "),
          detail: `${a.recipient}, ${a.city}, ${a.region} ${a.postalCode}`,
        })),
        { value: ANOTHER, title: "Another address", detail: another },
      ]}
    />
  );
}
