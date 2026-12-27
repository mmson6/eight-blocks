"use client";

import type { ApiError } from "@eightblocks/contracts";
import { type ReactNode, useRef, useState } from "react";
import {
  AddressFields,
  type AddressFieldsHandle,
  missingInAddress,
  type TypedAddress,
} from "../checkout/address-fields";
import { AddressNote, type Spelled } from "../checkout/address-note";

/** The address of a business, with what the mail says about it. `send` runs the form again, with another spelling or in spite of it. */
export function useAddress(
  first: TypedAddress,
  send: (how: { readonly address: TypedAddress; readonly overruled: boolean }) => void,
) {
  const [address, setAddress] = useState(first);
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const [unclear, setUnclear] = useState<{ says: string; spelled?: Spelled | undefined } | null>(null);
  const fields = useRef<AddressFieldsHandle>(null);

  /** What is not there yet, next to the gaps of the form itself. True: it can be sent. */
  const isWhole = (use: TypedAddress, others: Readonly<Record<string, string>> = {}): boolean => {
    const gaps = { ...others, ...missingInAddress(use) };
    setMissing(gaps);
    setUnclear(null);
    const [gap] = Object.keys(gaps);
    if (gap) document.querySelector<HTMLElement>(`[name="${gap}"]`)?.focus();
    return gap === undefined;
  };
  /** An answer of the server that is about the address. Null: it is about something else. */
  const says = (error: ApiError): string | null => {
    if (error.code !== "address_unclear") return null;
    const d = error.details as { says?: string; spelled?: Spelled };
    setUnclear({ says: d.says ?? "unknown", spelled: d.spelled });
    // The note says it.
    return " ";
  };
  const back = (to: "street" | "unit") => () => {
    setUnclear(null);
    fields.current?.focus(to);
  };
  const note: ReactNode = unclear ? (
    <AddressNote
      says={unclear.says}
      spelled={unclear.spelled}
      onUse={() => send({ address, overruled: true })}
      onTake={(s) => {
        const next = { ...s, unit: s.unit ?? "" };
        setAddress(next);
        send({ address: next, overruled: false });
      }}
      onAddUnit={back("unit")}
      onChange={back("street")}
    />
  ) : null;
  return {
    address,
    setAddress,
    missing,
    isWhole,
    says,
    note,
    fields: (
      <AddressFields
        ref={fields}
        value={address}
        wrong={missing}
        onChange={setAddress}
        addUnit="Add a suite or floor"
      />
    ),
  };
}
