import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Platform, type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from "react-native";
import { useLook } from "../look/look";

const HAS_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable();

/**
 * What floats above the page. From iOS 26 on it is the glass of the phone itself, before that it is blurred. On Android it is a plain
 * ground, as everything there.
 */
export function Glass({
  clear = false,
  firm = false,
  style,
  children,
  ...rest
}: ViewProps & {
  readonly clear?: boolean;
  /** It lies over dark and light at once, and what is written on it has to be read on both. */
  readonly firm?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { c, dark } = useLook();
  if (HAS_GLASS)
    return (
      <GlassView
        glassEffectStyle={clear ? "clear" : "regular"}
        colorScheme={dark ? "dark" : "light"}
        isInteractive
        // Over something black this glass is black, too, and our letters on it stay as dark as they are.
        style={firm ? [style, { backgroundColor: c.glassFirm }] : style}
        {...rest}
      >
        {children}
      </GlassView>
    );
  if (Platform.OS === "android")
    return (
      <View style={[{ backgroundColor: clear ? "rgba(255,255,255,0.28)" : c.card }, style]} {...rest}>
        {children}
      </View>
    );
  return (
    <View style={[style, { overflow: "hidden" }]} {...rest}>
      <BlurView
        intensity={clear ? 20 : 50}
        tint={dark ? "systemThinMaterialDark" : "systemThinMaterialLight"}
        style={StyleSheet.absoluteFill}
      />
      {firm ? <View style={[StyleSheet.absoluteFill, { backgroundColor: c.glassFirm }]} /> : null}
      {children}
    </View>
  );
}
