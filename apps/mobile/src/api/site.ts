import type { AppKind } from "@eightblocks/contracts";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { isBrowser, OS } from "../look/os";

/** The address of the website. It passes the calls of the app on to the API, like those of a browser. In a browser it is our own. */
export const SITE: string = isBrowser
  ? ""
  : ((Constants.expoConfig?.extra?.site as string | undefined) ?? "");

export const VERSION: string = Constants.expoConfig?.version ?? "1.0.0";

/** `x-app`: the API knows by it that an app is asking, and how old it is. */
export const APP: string = `${(OS === "ios" ? "iphone" : "android") satisfies AppKind} ${VERSION}`;

/** Stands in the list of places where somebody is signed in: "Our app 1.0 on iPhone". */
export const USER_AGENT: string =
  Platform.OS === "ios"
    ? `EightBlocks/${VERSION} (${Device.deviceType === Device.DeviceType.TABLET ? "iPad" : "iPhone"}; iOS ${Device.osVersion ?? ""})`
    : `EightBlocks/${VERSION} (Android ${Device.osVersion ?? ""}; ${Device.modelName ?? ""})`;

/** Pictures come with their whole address. The pretend world of the tests stands under another one than it says. */
export const fileAt = (address: string): string =>
  isBrowser ? new URL(address, window.location.href).pathname : address;

/** A page of the website, to send to a friend or to open. */
export const webPage = (path: string): string => `${isBrowser ? window.location.origin : SITE}${path}`;
