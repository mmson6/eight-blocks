import type { Href } from "expo-router";
import { ActivityIndicator, type ViewStyle } from "react-native";
import { paleOn } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { Box } from "./box";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { T, useField } from "./text";

export type ButtonKind =
  /** The one thing to do here. */
  | "main"
  | "dark"
  | "soft"
  /** On a card in the color of a coffee. */
  | "white"
  /** On the color of a coffee, beside the one that counts. */
  | "pale"
  /** On a photo. */
  | "onPicture"
  /** Only words. */
  | "plain"
  /** Takes something away. */
  | "danger"
  /** The same as the one button that does it, in a sheet that asks. */
  | "dangerSoft";

export interface ButtonProps {
  readonly children: string;
  readonly kind?: ButtonKind;
  readonly to?: Href;
  readonly onPress?: () => void;
  readonly icon?: IconName;
  readonly off?: boolean;
  readonly busy?: boolean;
  readonly small?: boolean;
  /** Somebody presses it standing, in a hurry, or with wet hands. */
  readonly large?: boolean;
  /** Fills the hand, on a screen that somebody reads from the other end of a shop. */
  readonly huge?: boolean;
  /** As wide as its words, beside others. */
  readonly narrow?: boolean;
  /** Shares a row with others in equal parts. */
  readonly flex?: boolean;
  readonly label?: string;
  readonly testID?: string;
}

export function Button({
  children,
  kind = "main",
  to,
  onPress,
  icon,
  off = false,
  busy = false,
  small = false,
  large = false,
  huge = false,
  narrow = false,
  flex = false,
  label,
  testID,
}: ButtonProps) {
  const { c } = useLook();
  const field = useField();
  const grounds: Readonly<Record<ButtonKind, readonly [ground: string, ink: string]>> = {
    main: [c.blue, c.onBlue],
    dark: field
      ? field.ink === "#FFFFFF"
        ? ["#FFFFFF", "#15171A"]
        : [field.ink, "#FFFFFF"]
      : [c.ink, c.page],
    soft: byOs([c.fill, c.ink], [c.paleBlue, c.onPaleBlue]),
    white: ["#FFFFFF", "#15171A"],
    pale: field ? [paleOn(field), field.ink] : [c.fill, c.ink],
    onPicture: ["rgba(20,22,25,0.62)", "#FFFFFF"],
    plain: ["transparent", field?.ink ?? c.link],
    danger: ["transparent", c.danger],
    dangerSoft: [byOs(c.fill, c.paleDanger), c.danger],
  };
  const [ground, ink] = grounds[kind];
  const isPlain = kind === "plain" || kind === "danger";
  const height = isPlain ? 44 : huge ? 88 : large ? 62 : small ? byOs(44, 48) : byOs(50, 56);
  const style: ViewStyle = {
    minHeight: height,
    backgroundColor: ground,
    // Two of them without a ground stand beside each other, and nothing holds their words apart.
    paddingHorizontal: huge ? 40 : isPlain && flex ? 6 : small || flex ? 16 : 22,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    opacity: off ? 0.4 : 1,
    ...(flex ? { flex: 1 } : narrow ? { alignSelf: "flex-start" } : { alignSelf: "stretch" }),
  };
  return (
    <Press
      round={height / 2}
      style={style}
      feel={isPlain ? "plain" : "card"}
      to={to}
      onPress={onPress}
      off={off}
      busy={busy}
      label={label}
      {...(testID ? { testID } : {})}
    >
      {busy ? (
        // The words stay where they are, so the button keeps its width.
        <Box style={{ position: "absolute" }}>
          <ActivityIndicator color={ink} accessibilityLabel="One moment" />
        </Box>
      ) : null}
      {icon ? (
        <Box style={{ opacity: busy ? 0 : 1 }}>
          <Icon name={icon} size={20} color={ink} stroke={2} />
        </Box>
      ) : null}
      <T
        k={small ? "buttonSmall" : "button"}
        color={ink}
        center
        maxFontSizeMultiplier={1.6}
        style={{
          opacity: busy ? 0 : 1,
          flexShrink: 1,
          ...(huge
            ? { fontSize: 26, lineHeight: 32 }
            : large && !isPlain
              ? { fontSize: 19, lineHeight: 24 }
              : {}),
        }}
      >
        {children}
      </T>
    </Press>
  );
}
