import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";
import { Cup } from "./logo";

/** A code for the camera of the shop. Always dark on white, also at night: some cameras read nothing else. */
export function Qr({
  text,
  label,
  size,
  signed = false,
}: {
  readonly text: string;
  readonly label: string;
  readonly size: number;
  /** Our cup in the middle, for a code that hangs on a wall. It has so many spare dots that a camera reads it all the same. */
  readonly signed?: boolean;
}) {
  const { data, size: cells } = encode(text, { ecc: signed ? "H" : "M", border: 0 });
  const sign = size * 0.19;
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
      {signed ? (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: sign,
              height: sign,
              borderRadius: sign * 0.27,
              borderWidth: sign * 0.11,
              borderColor: "#FFFFFF",
              backgroundColor: "#2F6FB5",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Cup width={sign * 0.5} color="#FFFFFF" />
          </View>
        </View>
      ) : null}
    </View>
  );
}
