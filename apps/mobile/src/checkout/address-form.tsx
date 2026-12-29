import { Field, Fields } from "@eightblocks/phone/kit/field";
import type { Wrongs } from "@eightblocks/phone/kit/wrongs";
import { PART_OF_ADDRESS } from "@eightblocks/phone/platform/autofill";
import * as w from "@eightblocks/words";
import { useRef } from "react";
import type { TextInputInstance } from "react-native";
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
  readonly onChange: (next: TypedAddress, part: keyof TypedAddress) => void;
  readonly wrong: Wrongs;
  /** Whose name stands on the box, where that is asked. */
  readonly recipient?: string;
  readonly onRecipient?: (name: string) => void;
}) {
  const unit = useRef<TextInputInstance>(null);
  const city = useRef<TextInputInstance>(null);
  const zip = useRef<TextInputInstance>(null);
  const set = (key: keyof TypedAddress) => (text: string) => onChange({ ...value, [key]: text }, key);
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
          maxLength={100}
          wrong={wrong.recipient}
        />
      ) : null}
      <Field
        name="Street"
        value={value.street}
        onChange={set("street")}
        autoComplete={PART_OF_ADDRESS.street}
        textContentType="streetAddressLine1"
        returnKeyType="next"
        onSubmitEditing={() => unit.current?.focus()}
        maxLength={120}
        wrong={wrong.street}
      />
      <Field
        name="Apartment"
        value={value.unit}
        onChange={set("unit")}
        box={unit}
        placeholder="Optional"
        autoComplete={PART_OF_ADDRESS.unit}
        textContentType="streetAddressLine2"
        returnKeyType="next"
        onSubmitEditing={() => city.current?.focus()}
        maxLength={30}
        wrong={wrong.unit}
      />
      <Field
        name="City"
        value={value.city}
        onChange={set("city")}
        box={city}
        autoComplete={PART_OF_ADDRESS.city}
        textContentType="addressCity"
        returnKeyType="next"
        onSubmitEditing={() => zip.current?.focus()}
        maxLength={60}
        wrong={wrong.city}
      />
      <Field
        name="State"
        value={value.region}
        // The phone may know it as "Iowa".
        onChange={(text) => set("region")(w.stateCode(text) ?? text.toUpperCase().slice(0, 2))}
        autoComplete={PART_OF_ADDRESS.region}
        textContentType="addressState"
        autoCapitalize="characters"
        wrong={wrong.region}
      />
      <Field
        name="ZIP"
        value={value.postalCode}
        onChange={set("postalCode")}
        box={zip}
        autoComplete={PART_OF_ADDRESS.zip}
        textContentType="postalCode"
        inputMode="numeric"
        maxLength={10}
        wrong={wrong.postalCode}
      />
    </Fields>
  );
}
