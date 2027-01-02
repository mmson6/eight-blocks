import type { ExpoConfig } from "expo/config";
import { withXcodeProject } from "expo/config-plugins";
import links from "../../app-links.json";
import {
  BLUE,
  backwards,
  eachPageSays,
  firebaseFile,
  googleWeb,
  heardAs,
  host,
  inOurColor,
  isAtHome,
  isReal,
  kind,
  never,
  ourLetters,
  ourName,
  site,
  underItsIcon,
  withEnoughMemory,
  withoutApple,
  wokenOnlyByUs,
  word,
} from "../../packages/phone/app-config.ts";
import { version } from "./package.json";

// The app for roasteries, as the stores and the phones know it. An app of its own, because it is for other people: it rings, it stays on, and
// it belongs to a shop (docs/MOBILE.md). What both of our apps say in the same way stands in packages/phone/app-config.ts.

/** `market.eightblocks.roasters`. A store never lets it change. */
const id = `${backwards}.roasters${isReal ? "" : `.${kind}`}`;
/** `eas init` prints it, and it is no secret. Without it there are no builds in the cloud and no updates over the air. */
const project: string = "";
/** "Continue with Google" on an iPhone knows each app by a name of its own. */
const googleIos = process.env.GOOGLE_IOS_ROASTERS_CLIENT_ID;
/** The number of its page in the App Store. */
const appStoreId = process.env.APP_STORE_ROASTERS_ID;

const CAMERA = "Reads the code of a customer, the label of a bag and a receipt.";
const PHOTOS = "To choose a photo of a coffee, a receipt or a bag.";
const FACE = "Shows your numbers only to you.";

const SMALL = ["systemSmall"];
const LOCK_SCREEN = ["accessoryRectangular", "accessoryCircular", "accessoryInline"];
/** Whoever works for several shops chooses one for each widget. The app says which ones there are. */
const WHICH_SHOP = {
  title: "Shop",
  description: "Which of your shops this widget shows.",
  parameters: {
    shop: {
      title: "Shop",
      type: "enum",
      dynamic: true,
      // No shop can be called that: their names on the web have no such line in them.
      values: [{ name: "The one I opened last", value: "opened_last" }],
      default: "opened_last",
    },
  },
};
/** src/out/widgets.*.tsx draws them. Names and amounts never stand on a lock screen. */
const WIDGETS = [
  {
    name: "RoastToday",
    displayName: "Roast today",
    description: "What to roast, and how much is done.",
    sizes: [...SMALL, "systemMedium", "systemLarge", ...LOCK_SCREEN],
  },
  {
    name: "OnTheShelf",
    displayName: "On the shelf",
    description: "How many people have a bag there, and who.",
    sizes: SMALL,
  },
  {
    name: "ThisWeek",
    displayName: "This week",
    description: "What came in since Monday. Only for whoever leads the shop.",
    sizes: SMALL,
  },
  {
    name: "NextRoasts",
    displayName: "Next roasts",
    description: "The next days, and how many bags so far.",
    sizes: SMALL,
  },
].map(({ sizes, ...widget }) => ({
  ...widget,
  ios: { supportedFamilies: sizes, configuration: WHICH_SHOP } as object | null,
  android: { targetCellWidth: 2, targetCellHeight: 2, resizeMode: "both" },
}));
/** On Android a widget does not know how large it is, so the wide one is a widget of its own. */
WIDGETS.push({
  name: "RoastPlan",
  displayName: "Today, coffee by coffee",
  description: "Every coffee of today’s roast, with its batches.",
  ios: null,
  android: { targetCellWidth: 4, targetCellHeight: 2, resizeMode: "both" },
});
/** A widget with a choice needs iOS 17. The app itself runs on older ones, too: an iPad from 2017 stands on many counters. */
const widgetsFromSeventeen = (c: ExpoConfig): ExpoConfig =>
  withXcodeProject(c, (made) => {
    const all = Object.values(made.modResults.pbxXCBuildConfigurationSection()) as {
      buildSettings?: Record<string, string>;
    }[];
    const ofWidgets = all.filter((x) => x.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER?.includes("ExpoWidgets"));
    if (ofWidgets.length === 0) throw new Error("The part for widgets has another name now: app.config.ts");
    for (const { buildSettings } of ofWidgets)
      if (buildSettings) buildSettings.IPHONEOS_DEPLOYMENT_TARGET = "17.0";
    return made;
  });
/** The small pictures in the menu behind our icon. An iPhone has its own (src/out/icon-menu.ts). */
const MENU = Object.fromEntries(
  ["scan", "roast", "sold_out", "receipt"].map((name) => [
    `menu_${name}`,
    { foregroundImage: `./assets/menu/${name}.png`, backgroundColor: "#FFFFFF" },
  ]),
);

const config: ExpoConfig = {
  name: isReal ? `${ourName} for Roasters` : `${ourName} Roasters ${kind}`,
  slug: `${word}-roasters`,
  scheme: `${word}roasters${isReal ? "" : kind}`,
  version,
  // A tablet stands on the counter as it likes.
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  backgroundColor: "#F3F1ED",
  primaryColor: BLUE,
  extra: {
    site,
    app: "roaster",
    ...(googleWeb ? { googleWeb } : {}),
    ...(googleIos ? { googleIos } : {}),
    ...(appStoreId ? { appStoreId } : {}),
    ...(isAtHome ? { atHome: true } : {}),
    ...(project ? { eas: { projectId: project } } : {}),
  },
  runtimeVersion: { policy: "fingerprint" },
  updates: {
    ...(project ? { url: `https://u.expo.dev/${project}` } : { enabled: false }),
    fallbackToCacheTimeout: 0,
  },
  ios: {
    bundleIdentifier: id,
    icon: { light: "./assets/icon.png", dark: "./assets/icon-dark.png", tinted: "./assets/icon-tinted.png" },
    supportsTablet: true,
    usesAppleSignIn: true,
    associatedDomains: [`applinks:${host}`, `webcredentials:${host}`],
    // Somebody stands at the counter, or a coffee is stopped. Nothing else comes through a silence.
    entitlements: { "com.apple.developer.usernotifications.time-sensitive": true },
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleAllowMixedLocalizations: false,
      ...heardAs,
      ...eachPageSays,
      // It stands beside the cash register on the same tablet.
      UIRequiresFullScreen: false,
      UISupportedInterfaceOrientations: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationLandscapeLeft",
        "UIInterfaceOrientationLandscapeRight",
      ],
    },
  },
  android: {
    package: id,
    adaptiveIcon: {
      foregroundImage: "./assets/icon-front.png",
      monochromeImage: "./assets/icon-one-color.png",
      backgroundColor: "#FFFFFF",
    },
    allowBackup: false,
    ...(firebaseFile ? { googleServicesFile: firebaseFile } : {}),
    blockedPermissions: never("ACCESS_COARSE_LOCATION"),
    predictiveBackGestureEnabled: true,
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: links.roasters.map((pathPrefix) => ({ scheme: "https", host, pathPrefix })),
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: { bundler: "metro", output: "single" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
    [
      "expo-build-properties",
      {
        // An iPad from 2017 stands on many counters, and an old Android tablet.
        ios: { deploymentTarget: "16.4" },
        android: {
          minSdkVersion: 26,
          ...(site.startsWith("http://") ? { usesCleartextTraffic: true } : {}),
        },
      },
    ],
    ["expo-font", { fonts: ["../../packages/phone/assets/fonts/InstrumentSans-Regular.ttf"] }],
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 214, backgroundColor: BLUE }],
    ["expo-camera", { cameraPermission: CAMERA, microphonePermission: false, recordAudioAndroid: false }],
    [
      "expo-image-picker",
      { photosPermission: PHOTOS, cameraPermission: CAMERA, microphonePermission: false },
    ],
    [
      "expo-audio",
      { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false },
    ],
    ["expo-local-authentication", { faceIDPermission: FACE }],
    "expo-apple-authentication",
    [
      "expo-notifications",
      {
        icon: "./assets/notice.png",
        color: BLUE,
        sounds: ["./assets/sounds/ring.wav"],
        enableBackgroundRemoteNotifications: true,
      },
    ],
    "expo-task-manager",
    ["expo-quick-actions", { androidIcons: MENU }],
    // The first one here has the last word.
    [widgetsFromSeventeen, undefined] as unknown as [string, object],
    [
      "expo-widgets",
      {
        groupIdentifier: `group.${id}`,
        enableAndroid: true,
        widgets: WIDGETS,
      },
    ],
    ...(googleIos
      ? [
          [
            "@react-native-google-signin/google-signin",
            { iosUrlScheme: googleIos.split(".").reverse().join(".") },
          ] as [string, object],
        ]
      : []),
  ],
  experiments: { reactCompiler: true, inlineModules: { watchedDirectories: ["siri"] } },
};

const short = underItsIcon(`${ourLetters} Roasters${isReal ? "" : ` ${kind}`}`);
export default withEnoughMemory(inOurColor(wokenOnlyByUs(short(isAtHome ? withoutApple(config) : config))));
