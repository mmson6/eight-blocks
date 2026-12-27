"use client";

import { Button, Note } from "@eightblocks/ui";
import type { ReactNode } from "react";

/** The same address the way the mail writes it. */
export interface Spelled {
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}

/** The mail is not sure about an address, and the customer decides (docs/WORDS.md, part 1). */
export function AddressNote({
  says,
  spelled,
  onUse,
  onTake,
  onAddUnit,
  onChange,
}: {
  readonly says: string;
  readonly spelled?: Spelled | undefined;
  /** "It is right, use it" */
  readonly onUse: () => void;
  readonly onTake: (s: Spelled) => void;
  readonly onAddUnit: () => void;
  readonly onChange: () => void;
}) {
  const buttons = (...all: (ReactNode | false)[]) => (
    <div className="row row--wrap" style={{ gap: 8, paddingTop: 8 }}>
      {all}
    </div>
  );
  const second = (label: string, press: () => void) => (
    <Button key={label} look="second" small onClick={press}>
      {label}
    </Button>
  );
  switch (says) {
    case "unit_missing":
      return (
        <Note kind="look" title="Is the apartment missing?">
          <span>
            USPS knows this address, but it has several apartments. Without the number the box may come back.
          </span>
          {buttons(second("Add the apartment", onAddUnit), second("It is a house, use it", onUse))}
        </Note>
      );
    case "did_you_mean":
      return (
        <Note kind="look" title="Is this your address?">
          <span>
            Did you mean{" "}
            {spelled
              ? `${spelled.street}${spelled.unit ? `, ${spelled.unit}` : ""}, ${spelled.city}, ${spelled.region} ${spelled.postalCode}`
              : "another address"}
            ?
          </span>
          {buttons(
            spelled && second("Yes", () => spelled && onTake(spelled)),
            second("No, keep mine", onUse),
          )}
        </Note>
      );
    case "number_unknown":
      return (
        <Note kind="look" title="USPS does not know this number">
          <span>Please look at the street and the number once more.</span>
          {buttons(second("Change it", onChange), second("It is right, use it", onUse))}
        </Note>
      );
    default:
      return (
        <Note kind="look" title="USPS does not know this address">
          <span>A box sent there may come back, and sending it again costs the postage.</span>
          {buttons(second("Change it", onChange), second("It is right, use it", onUse))}
        </Note>
      );
  }
}
