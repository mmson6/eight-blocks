import { Photo } from "@eightblocks/phone/kit/photo";
import { Platform, View, type ViewStyle } from "react-native";

/** Bags that come with the app, for the pages before anybody has seen a real one. Their roasters are invented. */
const BAGS = {
  brazil: require("../../assets/bags/brazil.webp") as number,
  decaf: require("../../assets/bags/decafp.webp") as number,
  guji: require("../../assets/bags/guji.webp") as number,
  house: require("../../assets/bags/house.webp") as number,
  nyeri: require("../../assets/bags/nyeri.webp") as number,
  pink: require("../../assets/bags/pink.webp") as number,
  yirg: require("../../assets/bags/yirg.webp") as number,
};
export type OwnBagName = keyof typeof BAGS;

export function OwnBag({
  of,
  height,
  style,
}: {
  readonly of: OwnBagName;
  readonly height: number;
  readonly style?: ViewStyle;
}) {
  const [y, blur] = [height * 0.05, height * 0.06];
  const shadow: ViewStyle =
    Platform.OS === "ios"
      ? {
          shadowColor: "#000000",
          shadowOpacity: 0.26,
          shadowRadius: blur,
          shadowOffset: { width: 0, height: y },
        }
      : { filter: `drop-shadow(0px ${y}px ${blur}px rgba(0,0,0,0.26))` };
  return (
    <View style={[{ height, width: height * 0.6 }, shadow, style]} aria-hidden>
      <Photo source={BAGS[of]} style={{ width: "100%", height: "100%" }} contentFit="contain" alt="" />
    </View>
  );
}
