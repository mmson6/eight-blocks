import { createContext, type ReactNode, use, useMemo } from "react";
import { useColorScheme, useWindowDimensions } from "react-native";
import { useKept } from "../platform/kept-value";
import { type Colors, colorsOf } from "./colors";
import { fromAddress, isBrowser } from "./os";

export type LookChoice = "phone" | "light" | "dark";

export interface Look {
  readonly c: Colors;
  readonly dark: boolean;
  /** How much larger than usual this person reads. The version in a browser has to do it itself. */
  readonly text: number;
  /** From here on, what stands beside each other stands below each other. */
  readonly large: boolean;
  /** A tablet, a phone that opens, a window. Then a page has a width of its own, and lists stand in columns. */
  readonly wide: boolean;
  readonly width: number;
  readonly height: number;
}

const LARGE = 1.3;
const WIDE = 700;
/** Nobody reads lines longer than this. */
export const PAGE_WIDTH = 640;

const Context = createContext<Look | null>(null);

export function LookProvider({ children }: { readonly children: ReactNode }) {
  const phone = useColorScheme();
  const [choice] = useKept<LookChoice>("look", "phone");
  const { width, height, fontScale } = useWindowDimensions();
  const asked = isBrowser ? fromAddress("look") : null;
  const isDark = (asked ?? (choice === "phone" ? phone : choice)) === "dark";
  const text = isBrowser ? Number(fromAddress("text") ?? 1) : fontScale;
  const look = useMemo<Look>(
    () => ({
      c: colorsOf(isDark),
      dark: isDark,
      text,
      large: text >= LARGE,
      wide: width >= WIDE,
      width,
      height,
    }),
    [isDark, text, width, height],
  );
  return <Context value={look}>{children}</Context>;
}

/** For what stands on a sheet. */
export function OnSheet({ children }: { readonly children: ReactNode }) {
  const look = useLook();
  const raised = useMemo(() => ({ ...look, c: { ...look.c, card: look.c.raised } }), [look]);
  return <Context value={raised}>{children}</Context>;
}

const CardContext = createContext(false);
/** For what stands on a card. The color of a card cannot be seen there. */
export const OnCard = ({ children }: { readonly children: ReactNode }) => (
  <CardContext value>{children}</CardContext>
);
export const useOnCard = (): boolean => use(CardContext);

export function useLook(): Look {
  const look = use(Context);
  if (!look) throw new Error("useLook needs a LookProvider above it");
  return look;
}
