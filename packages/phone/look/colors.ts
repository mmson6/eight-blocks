import type { CoffeeColor } from "@eightblocks/contracts";
import { byOs } from "./os";

// Every color of the app stands in this file (docs/DESIGN.md, "The app"). A screen takes them by their name from `useLook`.

export interface Colors {
  readonly page: string;
  /** A card on the page, and a group of rows. */
  readonly card: string;
  readonly sheet: string;
  /** A group on a sheet. At night a sheet is as light as a card, so what stands on it is lighter once more. */
  readonly raised: string;
  readonly ink: string;
  readonly soft: string;
  /** Behind a quiet button. */
  readonly fill: string;
  readonly line: string;
  /** The arrow at the end of a row, the handle of a sheet. */
  readonly faint: string;
  /** The one main button. */
  readonly blue: string;
  readonly onBlue: string;
  /** Words that lead somewhere. */
  readonly link: string;
  readonly paleBlue: string;
  readonly onPaleBlue: string;
  readonly danger: string;
  readonly paleDanger: string;
  readonly green: string;
  readonly glass: string;
  /** The same over two grounds at once, dark at the left and light at the right: the bar of a tablet. */
  readonly glassFirm: string;
  readonly glassEdge: string;
  readonly shadow: string;
  /** The chosen tab. */
  readonly tab: string;
  readonly tabs: string;
  /** Behind a menu that lies on the page. */
  readonly menu: string;
  readonly onPaleDanger: string;
  /** It waits for an answer, or its day is near. */
  readonly amber: string;
  readonly onAmber: string;
  readonly paleGreen: string;
  readonly onPaleGreen: string;
  /** Around a tick that nobody has made yet. */
  readonly ring: string;
  /** The chosen one of several, on `fill`. */
  readonly chosen: string;
  /** The dark card: what is to be done now. It stays dark at night. */
  readonly now: string;
  readonly onNow: string;
  readonly softNow: string;
  readonly lineNow: string;
  readonly fillNow: string;
}

const light: Colors = {
  page: byOs("#F3F1ED", "#FBFAF8"),
  card: byOs("#FFFFFF", "#F0EEEA"),
  sheet: byOs("#F7F6F3", "#FBFAF8"),
  raised: byOs("#FFFFFF", "#F0EEEA"),
  ink: "#15171A",
  soft: "#60656B",
  fill: "rgba(21,23,26,0.07)",
  line: "rgba(21,23,26,0.11)",
  faint: "#C9C6BF",
  blue: "#2F6FB5",
  onBlue: "#FFFFFF",
  link: "#2965A8",
  paleBlue: "#E3EDF8",
  onPaleBlue: "#1C4C80",
  danger: "#B3261E",
  paleDanger: "#F9E4E1",
  green: "#34A853",
  glass: "rgba(255,255,255,0.74)",
  glassFirm: "rgba(255,255,255,0.88)",
  glassEdge: "rgba(255,255,255,0.9)",
  shadow: "rgba(0,0,0,0.12)",
  tab: byOs("#245A96", "#1C4C80"),
  tabs: "#F0EEEA",
  menu: byOs("rgba(252,251,249,0.9)", "#F0EEEA"),
  onPaleDanger: "#7D1A14",
  amber: "#FBEBCB",
  onAmber: "#66430A",
  paleGreen: "#DDEFE2",
  onPaleGreen: "#1C5733",
  ring: "#858178",
  chosen: "#FFFFFF",
  now: "#15171A",
  onNow: "#FFFFFF",
  softNow: "#B4B8BE",
  lineNow: "rgba(255,255,255,0.16)",
  fillNow: "rgba(255,255,255,0.14)",
};

const dark: Colors = {
  page: byOs("#000000", "#111316"),
  card: byOs("#1B1D20", "#1E2124"),
  sheet: byOs("#1C1D1F", "#111316"),
  raised: byOs("#2A2C2F", "#1E2124"),
  ink: "#F6F5F3",
  soft: "#A2A7AD",
  fill: "rgba(255,255,255,0.12)",
  line: "rgba(255,255,255,0.14)",
  faint: "#4A4F55",
  blue: "#8BBAEE",
  onBlue: "#0B2239",
  link: "#8BBAEE",
  paleBlue: "#1B324B",
  onPaleBlue: "#CFE2F7",
  danger: "#F2998F",
  paleDanger: "#3C1D1A",
  green: "#34A853",
  glass: "rgba(38,40,43,0.72)",
  glassFirm: "rgba(38,40,43,0.9)",
  glassEdge: "rgba(255,255,255,0.16)",
  shadow: "rgba(0,0,0,0.5)",
  tab: byOs("#8BBAEE", "#CFE2F7"),
  tabs: "#1A1D20",
  menu: byOs("rgba(38,40,43,0.92)", "#1E2124"),
  onPaleDanger: "#F7C9C3",
  amber: "#3A2A0C",
  onAmber: "#F3D79B",
  paleGreen: "#173323",
  onPaleGreen: "#BFE6CD",
  ring: "#7C8289",
  chosen: "#63666B",
  now: "#24272B",
  onNow: "#FFFFFF",
  softNow: "#B4B8BE",
  lineNow: "rgba(255,255,255,0.16)",
  fillNow: "rgba(255,255,255,0.14)",
};

export const colorsOf = (isDark: boolean): Colors => (isDark ? dark : light);

/** What a coffee stands on. It stays the same at night. */
export interface Field {
  readonly field: string;
  readonly ink: string;
  /** Quiet words on it, still 4.5 to 1. */
  readonly soft: string;
}

const FIELDS: Readonly<Record<CoffeeColor, Field>> = {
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
};

/** An app does not know the colors that came after it. */
export const fieldOf = (color: CoffeeColor | (string & {}) | null | undefined): Field =>
  (FIELDS as Readonly<Record<string, Field>>)[color ?? ""] ?? FIELDS.straw;

/** These are so dark that a darker ground on them would not be seen. */
const DARKEST: ReadonlySet<string> = new Set(["#2A201C", "#3A3A3C", "#15171A", "#24272B"]);
const brightness = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r = 0, g = 0, b = 0] = [n >> 16, (n >> 8) & 255, n & 255].map((part) => {
    const c = part / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How well one color can be read on another one, from 1 to 21, as the rules for the web count it (WCAG 1.4.3). */
export const contrastOf = (a: string, b: string): number => {
  const [x, y] = [brightness(a), brightness(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** So much of white (255) or black (0) in a color. */
const mix = (hex: string, other: 0 | 255, share: number): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  const parts = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (other - c) * share));
  return `#${parts.map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
};
/**
 * Behind something small on such a color, like a quiet button. What stands on it has the ink of the color. It is not clear like glass, because
 * a bag can stand behind it.
 */
export const paleOn = (f: Field): string => {
  if (f.ink !== "#FFFFFF") return mix(f.field, 255, 0.42);
  return DARKEST.has(f.field) ? mix(f.field, 255, 0.16) : mix(f.field, 0, 0.24);
};

/** Behind the small picture of a row: what the row is about. */
export const SIGNS = {
  blue: "#2F6FB5",
  steel: "#3E6A94",
  brown: "#6B4733",
  gray: "#6B7178",
  green: "#2F7D46",
  red: "#B3261E",
  berry: "#8E2A40",
  yellow: "#A87514",
  ink: "#15171A",
} as const;
export type Sign = keyof typeof SIGNS;
