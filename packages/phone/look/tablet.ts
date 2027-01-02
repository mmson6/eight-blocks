import { Dimensions, Platform } from "react-native";

const { width, height } = Dimensions.get("screen");

/** From 600 on Android calls it a tablet. It is what the thing is when the app starts, not how large a window happens to be. */
export const isAndroidTablet = Platform.OS === "android" && Math.min(width, height) >= 600;
