import { type DimensionValue, Platform, View, type ViewProps, type ViewStyle } from "react-native";

export interface BoxProps extends Omit<ViewProps, "style"> {
  readonly row?: boolean;
  readonly gap?: number;
  /** Around, left and right, above and below. */
  readonly p?: number;
  readonly px?: number;
  readonly py?: number;
  readonly pt?: number;
  readonly pb?: number;
  /** Takes the room that is left. */
  readonly flex?: boolean;
  /** Across the direction. A row stands in the middle by itself. */
  readonly at?: "start" | "center" | "end" | "stretch" | "baseline";
  /** Along the direction. */
  readonly spread?: "start" | "center" | "end" | "between";
  readonly wrap?: boolean;
  readonly bg?: string;
  readonly round?: number;
  readonly w?: DimensionValue;
  readonly h?: DimensionValue;
  readonly style?: ViewStyle | readonly (ViewStyle | null | undefined | false)[];
}

const AT = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
  baseline: "baseline",
} as const;
const SPREAD = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" } as const;

/**
 * A share of a row that is not always one: a tablet is turned, or something new stands beside it. With `flex` the height from the time when it was
 * a column would become its width, because Yoga remembers that number until the view is made anew.
 */
export const share = (part = 1): ViewStyle => ({ width: 0, flexGrow: part });

/**
 * Android leaves out a box that has no color. If it gets one later, like the ground below a tab that somebody opens, its round corners are forgotten.
 * So a box with round corners is there from the beginning.
 */
const KEEPS_ITS_CORNERS = Platform.OS === "android" ? ({ collapsable: false } as const) : {};

/** Things below each other, or beside each other. */
export function Box({
  row,
  gap,
  p,
  px,
  py,
  pt,
  pb,
  flex,
  at,
  spread,
  wrap,
  bg,
  round,
  w,
  h,
  style,
  ...rest
}: BoxProps) {
  const look: ViewStyle = {
    ...(row ? { flexDirection: "row", alignItems: AT[at ?? "center"] } : at ? { alignItems: AT[at] } : {}),
    ...(gap === undefined ? {} : { gap }),
    ...(p === undefined ? {} : { padding: p }),
    ...(px === undefined ? {} : { paddingHorizontal: px }),
    ...(py === undefined ? {} : { paddingVertical: py }),
    ...(pt === undefined ? {} : { paddingTop: pt }),
    ...(pb === undefined ? {} : { paddingBottom: pb }),
    // A text inside may then be cut and does not push its neighbor out.
    ...(flex ? { flex: 1, minWidth: 0 } : {}),
    ...(spread ? { justifyContent: SPREAD[spread] } : {}),
    ...(wrap ? { flexWrap: "wrap" } : {}),
    ...(bg ? { backgroundColor: bg } : {}),
    ...(round === undefined ? {} : { borderRadius: round }),
    ...(w === undefined ? {} : { width: w }),
    ...(h === undefined ? {} : { height: h }),
  };
  return (
    <View {...(round === undefined ? {} : KEEPS_ITS_CORNERS)} {...rest} style={[look, style as ViewStyle]} />
  );
}
