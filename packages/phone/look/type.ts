import type { TextStyle } from "react-native";
import { byOs, isBrowser, isIphone } from "./os";

/** "Intelligentsia" in very large letters wants a whole line for itself, or it breaks in the middle. */
export const hasLongWord = (text: string): boolean => /[^\s-]{10}/.test(text);

/**
 * Every size of writing. The phone makes them larger for whoever set it so, lines and all. A screen names what the words are and never a
 * size.
 */
interface Size {
  readonly size: number;
  readonly line: number;
  /** Between the letters, as a part of the size. */
  readonly track?: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly dates?: true;
}

const CLOSE = byOs(-0.012, 0);
const BOLD = byOs(700, 500) as 700 | 500;
/** A word in a row or on a button that carries weight. Roboto is heavier than the letters of an iPhone. */
export const STRONG = byOs(600, 500) as 600 | 500;

const KINDS = {
  /** The name of a page that one of the tabs opens. */
  tab: isIphone
    ? { size: 34, line: 38, track: -0.022, weight: 700 }
    : { size: 26, line: 31, track: 0, weight: 500 },
  /** The name of any other page. */
  h1: isIphone
    ? { size: 34, line: 38, track: -0.022, weight: 700 }
    : { size: 32, line: 36, track: -0.01, weight: 500 },
  h2: { size: 22, line: 29, track: CLOSE, weight: BOLD },
  h3: { size: 19, line: 25, track: CLOSE, weight: 700 },
  /** On the very first page. */
  first: { size: 42, line: 46, track: -0.03, weight: 700 },
  /** On a large card in the color of its coffee. */
  hero: { size: 32, line: 35, track: -0.026, weight: 700 },
  heroSmall: { size: 26, line: 29, track: -0.022, weight: 700 },
  coffee: { size: 28, line: 31, track: -0.022, weight: 700 },
  card: { size: 20, line: 25, track: CLOSE, weight: 700 },
  /** The name of a sheet. */
  sheet: isIphone
    ? { size: 17, line: 22, track: CLOSE, weight: 600 }
    : { size: 22, line: 29, track: 0, weight: 500 },
  body: { size: 17, line: byOs(24, 25), track: CLOSE },
  row: { size: byOs(17, 16), line: byOs(22, 21), track: CLOSE },
  rowSub: { size: byOs(15, 14), line: byOs(20, 18), track: CLOSE },
  text: { size: 16, line: 21, track: CLOSE },
  small: { size: 15, line: 20, track: CLOSE },
  note: { size: 14, line: 18, track: CLOSE },
  tiny: { size: 13, line: 17, track: CLOSE },
  button: { size: 17, line: 22, track: -0.01, weight: STRONG },
  buttonSmall: { size: 16, line: 21, track: -0.01, weight: STRONG },
  chip: { size: 15, line: 20, track: CLOSE, weight: 500 },
  tabLabel: byOs({ size: 11, line: 13, weight: 600 }, { size: 12, line: 16, weight: 500 }),
  /** The day of the month. Coffee is about dates, so they are the largest thing on the page. */
  date: { size: 62, line: 52, track: -0.07, dates: true },
  dateLarge: { size: 84, line: 71, track: -0.07, dates: true },
  dateHuge: { size: 132, line: 111, track: -0.07, dates: true },
  /** The clock of a brew, to read from the other side of the kitchen. */
  clock: { size: 96, line: 81, track: -0.07, dates: true },
  digit: { size: 32, line: 40, dates: true },
} as const satisfies Record<string, Size>;
export type Kind = keyof typeof KINDS;

const SYSTEM = isBrowser
  ? byOs(
      "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif",
      "'Google Sans Flex', 'Google Sans', Roboto, system-ui, sans-serif",
    )
  : undefined;
const DATES = "InstrumentSans-Regular";

export function styleOf(kind: Kind, weight?: Size["weight"], scale = 1): TextStyle {
  const k: Size = KINDS[kind];
  const w = weight ?? k.weight ?? 400;
  const family = k.dates ? DATES : SYSTEM;
  return {
    fontSize: k.size * scale,
    // The lower parts of "g" and "y" need the room. Android cuts a line that is lower than its letters.
    lineHeight: k.line * scale,
    letterSpacing: (k.track ?? 0) * k.size * scale,
    ...(k.dates ? { includeFontPadding: false } : { fontWeight: `${w}` }),
    ...(family ? { fontFamily: family } : {}),
  };
}

/** So high are the letters of each family with everything above and below them, as a part of their size. */
const NATURAL = { dates: 1.22, system: 1.2 } as const;
/**
 * An iPhone cuts what stands above its line, and where a line is lower than its letters it puts them at the foot of it. Android and every browser
 * put them in the middle and cut nothing. So on an iPhone such words get room above and move down by the difference, and nothing around them
 * moves.
 */
export function roomForLetters(style: TextStyle): TextStyle | null {
  const { fontSize, lineHeight } = style;
  if (typeof fontSize !== "number" || typeof lineHeight !== "number") return null;
  const over = fontSize * (style.fontFamily === DATES ? NATURAL.dates : NATURAL.system) - lineHeight;
  if (over <= 0) return null;
  const down = over / 2;
  const [top, bottom, above] = [
    style.marginTop ?? style.marginVertical ?? style.margin ?? 0,
    style.marginBottom ?? style.marginVertical ?? style.margin ?? 0,
    style.paddingTop ?? style.paddingVertical ?? style.padding ?? 0,
  ];
  // A margin that is no number, like "auto", is none that a word can have here.
  if (typeof top !== "number" || typeof bottom !== "number" || typeof above !== "number") return null;
  return { paddingTop: above + over, marginTop: top + down - over, marginBottom: bottom - down };
}
