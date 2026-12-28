import { useRef } from "react";
import type { TextInputInstance } from "react-native";
import { Field, Fields } from "../kit/field";
import type { TypedAddress } from "./state";

/** Street, apartment, city, state and ZIP. The phone fills them in when it knows them. */
export function AddressForm({
  value,
  onChange,
  wrong,
  recipient,
  onRecipient,
}: {
  readonly value: TypedAddress;
  readonly onChange: (next: TypedAddress) => void;
  readonly wrong: Partial<Record<keyof TypedAddress | "recipient", string>>;
  /** Whose name stands on the box, where that is asked. */
  readonly recipient?: string;
  readonly onRecipient?: (name: string) => void;
}) {
  const unit = useRef<TextInputInstance>(null);
  const city = useRef<TextInputInstance>(null);
  const zip = useRef<TextInputInstance>(null);
  const set = (key: keyof TypedAddress) => (text: string) => onChange({ ...value, [key]: text });
  return (
    <Fields>
      {onRecipient ? (
        <Field
          name="Name"
          value={recipient ?? ""}
          onChange={onRecipient}
          placeholder="On the box"
          autoComplete="name"
          textContentType="name"
          wrong={wrong.recipient}
        />
      ) : null}
      <Field
        name="Street"
        value={value.street}
        onChange={set("street")}
        autoComplete="address-line1"
        textContentType="streetAddressLine1"
        returnKeyType="next"
        onSubmitEditing={() => unit.current?.focus()}
        wrong={wrong.street}
      />
      <Field
        name="Apartment"
        value={value.unit}
        onChange={set("unit")}
        box={unit}
        placeholder="Optional"
        autoComplete="address-line2"
        textContentType="streetAddressLine2"
        returnKeyType="next"
        onSubmitEditing={() => city.current?.focus()}
        wrong={wrong.unit}
      />
      <Field
        name="City"
        value={value.city}
        onChange={set("city")}
        box={city}
        autoComplete="postal-address-locality"
        textContentType="addressCity"
        returnKeyType="next"
        onSubmitEditing={() => zip.current?.focus()}
        wrong={wrong.city}
      />
      <Field
        name="State"
        value={value.region}
        onChange={(text) => set("region")(text.toUpperCase().slice(0, 2))}
        autoComplete="postal-address-region"
        textContentType="addressState"
        autoCapitalize="characters"
        wrong={wrong.region}
      />
      <Field
        name="ZIP"
        value={value.postalCode}
        onChange={set("postalCode")}
        box={zip}
        autoComplete="postal-code"
        textContentType="postalCode"
        inputMode="numeric"
        maxLength={10}
        wrong={wrong.postalCode}
      />
    </Fields>
  );
}
