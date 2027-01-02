import type { CoffeeColor } from "@eightblocks/contracts";
import { coffeeField, type Field } from "@eightblocks/words";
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
  glassFirm: "rgba(38,40,43,0.92)",
  glassEdge: "rgba(255,255,255,0.16)",
  shadow: "rgba(0,0,0,0.5)",
  // Lighter than a link: on an iPad the bar with the tabs lies on the color of a coffee, and some of these are nearly white.
  tab: byOs("#A9CDF5", "#CFE2F7"),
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

export type { Field };
/** A blend that only one café gets has no page of its own, and so nobody has given it a color. */
export const NO_COLOR = "gray";
const GRAY: Field = { field: "#B9BDC3", ink: "#15171A", soft: "#3E4349" };

/** An app does not know the colors that came after it. */
export const fieldOf = (color: CoffeeColor | (string & {}) | null | undefined): Field =>
  color === NO_COLOR ? GRAY : coffeeField(color);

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

/** A dark coffee on a dark page at night: nobody would see its ground. Then a line goes around it. */
export const edgeOf = (
  color: string,
  on: string,
  line: string,
): { readonly borderWidth?: number; readonly borderColor?: string } =>
  contrastOf(color, on) < 1.6 ? { borderWidth: 1.5, borderColor: line } : {};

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
