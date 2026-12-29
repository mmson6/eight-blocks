import { type StyleProp, View, type ViewProps, type ViewStyle } from "react-native";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";

/** Close to the glass of an iPhone, as the drawings show it. */
export function Glass({
  clear = false,
  firm = false,
  style,
  children,
  ...rest
}: ViewProps & {
  readonly clear?: boolean;
  readonly firm?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { c } = useLook();
  const blur = clear ? "blur(14px)" : "blur(22px) saturate(180%)";
  const ground = isIphone
    ? {
        backgroundColor: clear ? "rgba(255,255,255,0.28)" : firm ? c.glassFirm : c.glass,
        backdropFilter: blur,
        boxShadow: clear
          ? "inset 0 0 0 0.75px rgba(255,255,255,0.5)"
          : `inset 0 0 0 0.75px ${c.glassEdge}, 0 6px 24px ${c.shadow}`,
      }
    : { backgroundColor: clear ? "transparent" : c.card };
  return (
    <View style={[ground as ViewStyle, style]} {...rest}>
      {children}
    </View>
  );
}
