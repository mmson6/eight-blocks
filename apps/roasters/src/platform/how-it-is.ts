import { requireNativeModule } from "expo";
import Constants from "expo-constants";
import type { HowItIs } from "./how-it-is.types";

export type { HowItIs } from "./how-it-is.types";

const tablet = requireNativeModule<{
  howItIs(): Promise<Partial<HowItIs> & Pick<HowItIs, "volume">>;
}>("ShopTablet");

/** Its battery, how loud it is, and where its sound goes (modules/shop-tablet). */
export const howItIs = async (): Promise<HowItIs> => ({
  battery: null,
  isCharging: null,
  goesTo: null,
  hasKeyboard: false,
  ...(await tablet.howItIs()),
});
export const APP_VERSION: string = Constants.expoConfig?.version ?? "";
