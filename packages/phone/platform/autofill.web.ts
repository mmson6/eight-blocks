import type { TextInputProps } from "react-native";

/** The same in the words of a browser, which React Native does not know. */
export const PART_OF_ADDRESS = {
  street: "address-line1",
  unit: "address-line2",
  city: "address-level2",
  region: "address-level1",
  zip: "postal-code",
} as unknown as Readonly<Record<string, TextInputProps["autoComplete"]>>;
