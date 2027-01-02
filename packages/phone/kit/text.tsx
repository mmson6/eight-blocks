import { createContext, type ReactNode, use } from "react";
import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from "react-native";
import type { Field } from "../look/colors";
import { useLook } from "../look/look";
import { isBrowser } from "../look/os";
import { type Kind, roomForLetters, styleOf } from "../look/type";

export type Tone = "ink" | "soft" | "link" | "danger" | "green";

/** Inside of it, words have the colors of this coffee. */
const OnField = createContext<Field | null>(null);
export function On({ field, children }: { readonly field: Field | null; readonly children: ReactNode }) {
  return <OnField value={field}>{children}</OnField>;
}
export const useField = (): Field | null => use(OnField);

/** Beyond this, a word that is large already would not fit on any phone. */
const LARGEST: Readonly<Partial<Record<Kind, number>>> = {
  date: 1.35,
  dateLarge: 1.35,
  dateHuge: 1.15,
  clock: 1.1,
  digit: 1.3,
  first: 1.4,
  hero: 1.6,
  heroSmall: 1.6,
  tab: 1.6,
  h1: 1.6,
  coffee: 1.6,
  tabLabel: 1.25,
};
const HEADERS: readonly Kind[] = ["tab", "h1", "h2", "first", "coffee"];
/** Who listens instead of reading goes from one of these to the next. */
const TITLES: readonly Kind[] = [...HEADERS, "hero", "heroSmall"];
/** Large words that go over two lines: none of them stands alone in the last one. Every phone has its own way for that. */
const BALANCED = {
  lineBreakStrategyIOS: "push-out",
  textBreakStrategy: "balanced",
} as const;

export interface TProps extends Omit<TextProps, "style"> {
  readonly k?: Kind;
  readonly tone?: Tone;
  readonly w?: 400 | 500 | 600 | 700;
  readonly color?: string | undefined;
  readonly center?: boolean;
  readonly right?: boolean;
  /** At most so many lines, then "…". */
  readonly lines?: number;
  /** Amounts below each other: every digit has the same width. */
  readonly sums?: boolean;
  readonly flex?: boolean;
  readonly style?: TextStyle;
}

/** "3:00 pm" and "Apr 21" stay in one line. A screen reader and a search read them as before. */
const TOGETHER =
  /(\d) (am|pm)\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December) (\d)/g;
const together = (text: string): string =>
  text.replace(TOGETHER, (_, digit?: string, half?: string, month?: string, day?: string) =>
    digit ? `${digit}\u00A0${half}` : `${month}\u00A0${day}`,
  );

/** An email is one long word. In very large letters it goes on below after its "@", and not after any letter. */
const inTwoAtMost = (text: string): string => text.replace(/@(?=\S{12,})/g, "@\u200B");

/** A size that a page gives to its words grows with the letters of the phone as well. */
const larger = (style: TextStyle | undefined, scale: number): TextStyle | undefined =>
  style && {
    ...style,
    ...(style.fontSize === undefined ? {} : { fontSize: style.fontSize * scale }),
    ...(style.lineHeight === undefined ? {} : { lineHeight: style.lineHeight * scale }),
  };

/** Everything that is written in the app goes through this. */
export function T({
  k = "text",
  tone = "ink",
  w,
  color,
  center,
  right,
  lines,
  sums,
  flex,
  style,
  maxFontSizeMultiplier,
  children,
  ...rest
}: TProps) {
  const { c, text, large } = useLook();
  const field = use(OnField);
  const most = maxFontSizeMultiplier ?? LARGEST[k];
  const isLarge = TITLES.includes(k);
  // A phone makes letters larger itself. A browser does not, so the pictures of large text would show nothing.
  const scale = isBrowser ? Math.min(text, most ?? text) : 1;
  const own = isBrowser && scale !== 1 ? larger(style, scale) : style;
  const tones: Readonly<Record<Tone, string>> = {
    ink: field?.ink ?? c.ink,
    soft: field?.soft ?? c.soft,
    link: field?.ink ?? c.link,
    danger: c.danger,
    green: c.green,
  };
  const all = [
    // Beside something else, words get narrower in a browser by themselves, and on a phone they run out at the side. Then a test has to see it.
    isBrowser ? ({ flexShrink: 0 } as const) : null,
    styleOf(k, w, scale),
    { color: color ?? tones[tone] },
    center ? ({ textAlign: "center" } as const) : right ? ({ textAlign: "right" } as const) : null,
    sums || HEADERS.includes(k)
      ? { fontVariant: [sums ? ("tabular-nums" as const) : ("lining-nums" as const)] }
      : null,
    flex ? { flex: 1 } : null,
    isBrowser && isLarge ? ({ textWrap: "balance" } as TextStyle) : null,
    own,
  ];
  return (
    <Text
      {...(TITLES.includes(k) ? { accessibilityRole: "header" as const } : {})}
      {...(isLarge ? BALANCED : {})}
      {...(most ? { maxFontSizeMultiplier: most } : {})}
      {...(lines ? { numberOfLines: lines } : {})}
      {...rest}
      style={Platform.OS === "ios" ? [all, roomForLetters(StyleSheet.flatten(all) ?? {})] : all}
    >
      {typeof children === "string"
        ? large
          ? inTwoAtMost(together(children))
          : together(children)
        : children}
    </Text>
  );
}
