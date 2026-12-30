import { useLook } from "@eightblocks/phone/look/look";
import { useState } from "react";
import { TextInput } from "react-native";

/** The number between a minus and a plus, in the letters of `Num`. A tap on it opens the keys of the device, because forty taps are no way (rule 25). */
export function TypedNum({
  value,
  label,
  size,
  width,
  onChange,
}: {
  /** As it is written while nobody types: "4.50". */
  readonly value: string;
  /** What it counts, for whoever has the screen read aloud. */
  readonly label: string;
  readonly size: number;
  readonly width: number;
  readonly onChange: (n: number) => void;
}) {
  const { c } = useLook();
  /** null: nobody types. */
  const [text, setText] = useState<string | null>(null);
  const isWhole = !value.includes(".");
  return (
    <TextInput
      accessibilityLabel={label}
      value={text ?? value}
      onFocus={() => setText(value)}
      onBlur={() => setText(null)}
      onChangeText={(next) => {
        const plain = next.replace(",", ".").replace(isWhole ? /\D/g : /[^\d.]/g, "");
        setText(plain);
        const n = Number(plain);
        if (plain !== "" && Number.isFinite(n)) onChange(n);
      }}
      keyboardType={isWhole ? "number-pad" : "decimal-pad"}
      returnKeyType="done"
      selectTextOnFocus
      maxLength={7}
      maxFontSizeMultiplier={1.1}
      style={{
        fontFamily: "InstrumentSans-Regular",
        fontSize: size,
        height: size * 1.25,
        letterSpacing: -size * 0.03,
        color: c.ink,
        textAlign: "center",
        width,
        padding: 0,
      }}
    />
  );
}
