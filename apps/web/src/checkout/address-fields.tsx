"use client";

import { Field } from "@eightblocks/ui";
import { type Ref, useImperativeHandle, useRef, useState } from "react";

export interface TypedAddress {
  readonly street: string;
  readonly unit: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
/** An empty one. It begins with the state of the shop or of the city. */
export const noAddress = (region: string): TypedAddress => ({
  street: "",
  unit: "",
  city: "",
  region,
  postalCode: "",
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

export function missingInAddress(a: TypedAddress): Record<string, string> {
  const missing: Record<string, string> = {};
  if (a.street.trim().length < 3) missing.street = "Type the street and number.";
  if (!a.city.trim()) missing.city = "Type the city.";
  if (!/^[A-Za-z]{2}$/.test(a.region.trim())) missing.region = "Two letters, like IL.";
  if (!/^\d{5}(-\d{4})?$/.test(a.postalCode.trim())) missing.postalCode = "Five numbers.";
  return missing;
}

export interface AddressFieldsHandle {
  /** Puts the cursor into the first field, or into the one for the apartment. */
  focus(what: "street" | "unit"): void;
}

export function AddressFields({
  value,
  wrong,
  onChange,
  addUnit = "Add an apartment number",
  ref,
}: {
  readonly value: TypedAddress;
  readonly wrong: Readonly<Record<string, string>>;
  readonly onChange: (next: TypedAddress) => void;
  /** An office has a suite. */
  readonly addUnit?: string;
  readonly ref?: Ref<AddressFieldsHandle>;
}) {
  const [unitOpen, setUnitOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    focus(what) {
      if (what === "unit") setUnitOpen(true);
      setTimeout(() => box.current?.querySelector<HTMLInputElement>(`[name="${what}"]`)?.focus(), 50);
    },
  }));
  const field = (key: keyof TypedAddress) => ({
    name: key,
    value: value[key],
    wrong: wrong[key],
    onChange: (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value }),
  });
  return (
    <div ref={box} className="stack" style={{ gap: 12 }}>
      <Field label="Street address" autoComplete="address-line1" {...field("street")} />
      {unitOpen || value.unit ? (
        <Field label="Apartment, suite, floor" optional autoComplete="address-line2" {...field("unit")} />
      ) : (
        <div>
          <button type="button" className="link" onClick={() => setUnitOpen(true)}>
            {addUnit}
          </button>
        </div>
      )}
      <div className="city-row">
        <Field label="City" autoComplete="address-level2" {...field("city")} />
        <Field label="State" autoComplete="address-level1" maxLength={2} {...field("region")} />
        <Field label="ZIP" autoComplete="postal-code" inputMode="numeric" {...field("postalCode")} />
      </div>
    </div>
  );
}
