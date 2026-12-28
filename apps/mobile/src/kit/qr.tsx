import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";

/** A code for the camera of the shop. Always dark on white, also at night: some cameras read nothing else. */
export function Qr({
  text,
  label,
  size,
}: {
  readonly text: string;
  readonly label: string;
  readonly size: number;
}) {
  const { data, size: cells } = encode(text, { ecc: "M", border: 0 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <View
      style={{
        width: size,
        height: size,
        padding: size * 0.05,
        borderRadius: 16,
        backgroundColor: "#FFFFFF",
      }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${cells} ${cells}`}>
        <Path d={path} fill="#15171A" />
      </Svg>
    </View>
  );
}
