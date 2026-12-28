import Constants from "expo-constants";
import { byOs } from "../look/os";

/** Apple gives the number of our page when it is made (docs/MOBILE.md). Until then the App Store opens at our name. */
const APPLE_ID = (Constants.expoConfig?.extra as { appStoreId?: string } | undefined)?.appStoreId;
export const STORE_PAGE: string = byOs(
  APPLE_ID
    ? `https://apps.apple.com/app/id${APPLE_ID}`
    : "https://apps.apple.com/us/search?term=Eight%20Blocks",
  "https://play.google.com/store/apps/details?id=market.eightblocks.app",
);
