import type { TextInputProps } from "react-native";

type Part = "street" | "unit" | "city" | "region" | "zip";

/**
 * What a field of an address asks for, so that the phone can fill it in. In the words of Android, because React Native would translate
 * "address-line1" into the state there, and "address-line2" into the city. An iPhone goes by `textContentType`.
 */
export const PART_OF_ADDRESS: Readonly<Record<Part, TextInputProps["autoComplete"]>> = {
  street: "street-address",
  unit: "postal-address-unit",
  city: "postal-address-locality",
  region: "postal-address-region",
  zip: "postal-code",
};
