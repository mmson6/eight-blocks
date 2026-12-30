import { useLook } from "@eightblocks/phone/look/look";
import { useState } from "react";
import { TextInput } from "react-native";

/** The number between a minus and a plus, in the letters of `Num`. A tap on it opens the keys of the device, because forty taps are no way (rule 25). */
export function TypedNum({
  value,
  label,
  size,
  width,
  isLate = false,
  onChange,
}: {
  /** As it is written while nobody types: "4.50". */
  readonly value: string;
  /** What it counts, for whoever has the screen read aloud. */
  readonly label: string;
  readonly size: number;
  /** As much room as it always has. Without it the number takes what it needs, and its unit stands right behind it. */
  readonly width?: number;
  /** Each number is sent. Then "1" on the way to "12" must not be one of them: it says so when the keys are gone. */
  readonly isLate?: boolean;
  readonly onChange: (n: number) => void;
}) {
  const { c } = useLook();
  /** null: nobody types. */
  const [text, setText] = useState<string | null>(null);
  const isWhole = !value.includes(".");
  const shown = text ?? value;
  const needs = [...shown].reduce((sum, sign) => sum + (/\d/.test(sign) ? 0.6 : 0.28), 0.12) * size;
  const tell = (typed: string) => {
    const n = Number(typed);
    if (typed !== "" && Number.isFinite(n)) onChange(n);
  };
  return (
    <TextInput
      accessibilityLabel={label}
      value={shown}
      onFocus={() => setText(value)}
      onBlur={() => {
        if (isLate && text !== null) tell(text);
        setText(null);
      }}
      onChangeText={(next) => {
        const plain = next.replace(",", ".").replace(isWhole ? /\D/g : /[^\d.]/g, "");
        setText(plain);
        if (!isLate) tell(plain);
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
        width: width ?? Math.max(needs, size),
        padding: 0,
      }}
    />
  );
}
