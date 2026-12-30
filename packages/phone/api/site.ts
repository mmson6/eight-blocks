import type { AppKind } from "@eightblocks/contracts";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { isBrowser, OS } from "../look/os";

/** The address of the website. It passes the calls of the app on to the API, like those of a browser. In a browser it is our own. */
export const SITE: string = isBrowser
  ? ""
  : ((Constants.expoConfig?.extra?.site as string | undefined) ?? "");

/** From a cable, with a free Apple account (app.config.ts): this one has no Apple Pay and no way in with Apple. */
export const IS_AT_HOME: boolean = Constants.expoConfig?.extra?.atHome === true;

export const VERSION: string = Constants.expoConfig?.version ?? "1.0.0";

/** The app for roasteries, and not the one for customers. */
export const IS_FOR_SHOPS: boolean = Constants.expoConfig?.extra?.app === "roaster";
/** `x-app`: the API knows by it that an app is asking, and how old it is. */
const KIND: AppKind = IS_FOR_SHOPS ? `roaster-${OS}` : OS === "ios" ? "iphone" : "android";
export const APP: string = `${KIND} ${VERSION}`;

/** Stands in the list of places where somebody is signed in: "Our app 1.0 on iPhone". */
export const USER_AGENT: string =
  Platform.OS === "ios"
    ? `EightBlocks/${VERSION} (${Device.deviceType === Device.DeviceType.TABLET ? "iPad" : "iPhone"}; iOS ${Device.osVersion ?? ""})`
    : `EightBlocks/${VERSION} (Android ${Device.osVersion ?? ""}; ${Device.modelName ?? ""})`;

/**
 * Pictures come with their whole address. The pretend world stands under another one than it says: in a browser under its own, and for a
 * phone "localhost" is the phone.
 */
export const fileAt = (address: string): string =>
  isBrowser
    ? new URL(address, window.location.href).pathname
    : address.replace(/^http:\/\/localhost(:\d+)?(?=\/)/, SITE);

/** A page of the website, to send to a friend or to open. */
export const webPage = (path: string): string => `${isBrowser ? window.location.origin : SITE}${path}`;
