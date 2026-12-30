/** What a coffee stands on, in our apps and on a card in a wallet (decision 0030). It stays the same at night. */
export interface Field {
  readonly field: string;
  readonly ink: string;
  /** Quiet words on it, still 4.5 to 1. */
  readonly soft: string;
}

export const COFFEE_FIELDS = {
  raspberry: { field: "#B9405C", ink: "#FFFFFF", soft: "#FFEDF0" },
  currant: { field: "#8E2A40", ink: "#FFFFFF", soft: "#FBD9E0" },
  plum: { field: "#5B3A5E", ink: "#FFFFFF", soft: "#EBDDED" },
  rust: { field: "#B04A2F", ink: "#FFFFFF", soft: "#FFEAE3" },
  peach: { field: "#F2C6AE", ink: "#2A1710", soft: "#6B4636" },
  blossom: { field: "#EBCBD3", ink: "#2E161D", soft: "#6E4450" },
  mango: { field: "#F0A85A", ink: "#2C1904", soft: "#5E3A10" },
  honey: { field: "#EDB64B", ink: "#2C1E02", soft: "#614508" },
  straw: { field: "#E2C272", ink: "#2A2008", soft: "#5E4A1A" },
  lemon: { field: "#EFD36B", ink: "#2A2204", soft: "#5F4F10" },
  lime: { field: "#C3CC7A", ink: "#1F230A", soft: "#4A511E" },
  sage: { field: "#A9BDA3", ink: "#142016", soft: "#33473A" },
  caramel: { field: "#E09A5C", ink: "#2A1606", soft: "#573210" },
  hazelnut: { field: "#D9B68E", ink: "#2A1C0E", soft: "#5F4527" },
  cinnamon: { field: "#9C5834", ink: "#FFFFFF", soft: "#FFF1E8" },
  cocoa: { field: "#54402F", ink: "#FFFFFF", soft: "#E8DACD" },
  chocolate: { field: "#2A201C", ink: "#FFFFFF", soft: "#D9CCC5" },
  smoke: { field: "#3A3A3C", ink: "#FFFFFF", soft: "#D6D6D9" },
} as const satisfies Readonly<Record<string, Field>>;

/** Whoever does not know a color yet that came later shows the calmest one. */
export const coffeeField = (color: string | null | undefined): Field =>
  (COFFEE_FIELDS as Readonly<Record<string, Field>>)[color ?? ""] ?? COFFEE_FIELDS.straw;
