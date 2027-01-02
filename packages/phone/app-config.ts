import type { ExpoConfig } from "expo/config";
import {
  AndroidConfig,
  withAndroidManifest,
  withAndroidStyles,
  withEntitlementsPlist,
  withGradleProperties,
  withInfoPlist,
} from "expo/config-plugins";
import ours from "../../name.json" with { type: "json" };

// What the settings of both our apps say in the same way (apps/mobile/app.config.ts, apps/roasters/app.config.ts). Expo reads it before
// anything of the app is there.

/** Which address the app asks. `SITE_URL=http://192.168.1.20:3000` lets a phone at home ask the computer beside it (docs/MOBILE.md). */
export const site: string = process.env.SITE_URL ?? `https://${ours.address}`;
export const host: string = new URL(site).host;
/**
 * `production`, `test`, or `home`: for somebody's own iPhone on a cable, with a free Apple account. Apple gives that one none of its
 * services, and Xcode stops when an app wants them: notices, links, Apple Pay, “Continue with Apple”.
 */
export const kind: string = process.env.APP_KIND ?? "production";
export const isReal: boolean = kind === "production";
export const isAtHome: boolean = kind === "home";
if (isReal && process.env.EXPO_PUBLIC_PRETEND === "yes")
  throw new Error("EXPO_PUBLIC_PRETEND=yes plays the cards. The app for everybody never does.");

/** `market.eightblocks`. A store never lets a name change that begins with it. */
export const backwards: string = ours.address.split(".").reverse().join(".");
export const word: string = ours.name.replaceAll(" ", "").toLowerCase();
export const ourName: string = ours.name;
export const ourLetters: string = ours.letters;

/** Public, all of them: they stand in every copy of the app, and Google lets only our apps use them. Without the first there is no such button. */
export const googleWeb = process.env.GOOGLE_CLIENT_ID;
/** From Firebase, so that Android phones get our notices. EAS keeps the file and gives us its place. Without it they get emails. */
export const firebaseFile = process.env.GOOGLE_SERVICES_JSON;

/** “… in Eight Blocks”: Siri knows an app by the name under its icon, and that one is longer in the second app and in the versions for a test. */
export const heardAs = { INAlternativeAppNames: [{ INAlternativeAppName: ourName }] };

/** An iPhone asks each page whether the clock and the battery are black or white on it. Without this line nobody could tell it (kit/frame.tsx). */
export const eachPageSays = { UIViewControllerBasedStatusBarAppearance: true };

export const BLUE = "#2F6FB5";
export const FACE = "Opens the app and confirms a payment.";

/** What the packages would ask for and we never do. Whoever installs the app sees a short list. */
export const never = (...more: readonly string[]): string[] =>
  [
    "ACCESS_FINE_LOCATION",
    "READ_EXTERNAL_STORAGE",
    "RECORD_AUDIO",
    "SYSTEM_ALERT_WINDOW",
    "WRITE_EXTERNAL_STORAGE",
    "WRITE_SETTINGS",
    ...more,
  ].map((name) => `android.permission.${name}`);

type Change = (c: ExpoConfig) => ExpoConfig;
const SHARED = "com.apple.security.application-groups";
/**
 * Some packages ask Apple for their service by themselves, so it is all taken away at the end. Only the folder that the app shares with its widgets
 * stays: a free account may have it (https://developer.apple.com/help/account/reference/supported-capabilities-ios/), and they are empty without it.
 */
export const withoutApple: Change = (c) =>
  withEntitlementsPlist(c, (made) => {
    const shared = made.modResults[SHARED];
    made.modResults = shared ? { [SHARED]: shared } : {};
    return made;
  });

/** Under an icon there is room for about twelve letters. The stores and the settings of the phone show the whole name. */
export const underItsIcon =
  (short: string): Change =>
  (c) =>
    withAndroidManifest(
      { ...c, ios: { ...c.ios, infoPlist: { ...c.ios?.infoPlist, CFBundleDisplayName: short } } },
      (made) => {
        AndroidConfig.Manifest.getMainActivityOrThrow(made.modResults).$["android:label"] = short;
        return made;
      },
    );

/** Our server wakes the app for the widgets, and nothing else does. A package asks for more than that by itself. */
export const wokenOnlyByUs: Change = (c) =>
  withInfoPlist(c, (made) => {
    made.modResults.UIBackgroundModes = ["remote-notification"];
    return made;
  });

/** What Android draws by itself, such as the two handles at a marked word, is in our color as well, and not in its green one. */
export const inOurColor: Change = (c) =>
  withAndroidStyles(c, (made) => {
    made.modResults = AndroidConfig.Styles.assignStylesValue(made.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "colorAccent",
      value: "@color/colorPrimary",
    });
    return made;
  });

const MEMORY = { key: "org.gradle.jvmargs", value: "-Xmx4g -XX:MaxMetaspaceSize=1g" };
/** The last step of an Android build makes the app small. With the memory that Expo gives it, it stood still for an hour and ended nowhere. */
export const withEnoughMemory: Change = (c) =>
  withGradleProperties(c, (made) => {
    made.modResults = [
      ...made.modResults.filter((x) => x.type !== "property" || x.key !== MEMORY.key),
      { type: "property", ...MEMORY },
    ];
    return made;
  });
