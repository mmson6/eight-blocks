import { byOs } from "@eightblocks/phone/look/os";
import Constants from "expo-constants";

/** Apple gives the number of our page when it is made (docs/MOBILE.md). Until then the App Store opens at our name. */
const APPLE_ID = (Constants.expoConfig?.extra as { appStoreId?: string } | undefined)?.appStoreId;
/** Where stars are given. Null: our page in the App Store does not exist yet. */
export const RATE_PAGE: string | null = byOs(
  APPLE_ID ? `https://apps.apple.com/app/id${APPLE_ID}?action=write-review` : null,
  "https://play.google.com/store/apps/details?id=market.eightblocks.app&showAllReviews=true",
);
export const STORE_PAGE: string = byOs(
  APPLE_ID
    ? `https://apps.apple.com/app/id${APPLE_ID}`
    : "https://apps.apple.com/us/search?term=Eight%20Blocks",
  "https://play.google.com/store/apps/details?id=market.eightblocks.app",
);
