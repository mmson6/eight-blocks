import Constants from "expo-constants";
import { APP } from "../api/site";
import { byOs } from "../look/os";

/** Apple gives the number of our page when it is made (docs/MOBILE.md). Until then the App Store opens at our name. */
const APPLE_ID = (Constants.expoConfig?.extra as { appStoreId?: string } | undefined)?.appStoreId;
/** Of the app that people get. A version for tests has another name, and no page in a store. */
const ANDROID_ID = APP.startsWith("roaster-") ? "market.eightblocks.roasters" : "market.eightblocks.app";
const GOOGLE = `https://play.google.com/store/apps/details?id=${ANDROID_ID}`;

export const STORE_PAGE: string = byOs(
  APPLE_ID
    ? `https://apps.apple.com/app/id${APPLE_ID}`
    : "https://apps.apple.com/us/search?term=Eight%20Blocks",
  GOOGLE,
);
export const STORE_NAME: string = byOs("the App Store", "Google Play");
/** Where stars are given. null: our page in the App Store does not exist yet. */
export const RATE_PAGE: string | null = byOs(
  APPLE_ID ? `https://apps.apple.com/app/id${APPLE_ID}?action=write-review` : null,
  `${GOOGLE}&showAllReviews=true`,
);
