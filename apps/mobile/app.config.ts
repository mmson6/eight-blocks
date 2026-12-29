import type { ExpoConfig } from "expo/config";
import {
  AndroidConfig,
  withAndroidStyles,
  withAppBuildGradle,
  withEntitlementsPlist,
  withInfoPlist,
} from "expo/config-plugins";
import links from "../../app-links.json";
import ours from "../../name.json";
import { version } from "./package.json";

// The app as the stores and the phones know it. What differs between a test version and the real one comes from eas.json.

/** Which address the app asks. `SITE_URL=http://192.168.1.20:3000` lets a phone at home ask the computer beside it (docs/MOBILE.md). */
const site = process.env.SITE_URL ?? `https://${ours.address}`;
const host = new URL(site).host;
/**
 * `production`, `test`, or `home`: for somebody's own iPhone on a cable, with a free Apple account. Apple gives that one none of its
 * services, and Xcode stops when an app wants them: notices, links, Apple Pay, “Continue with Apple”.
 */
const kind = process.env.APP_KIND ?? "production";
const isReal = kind === "production";
const isAtHome = kind === "home";
if (isReal && process.env.EXPO_PUBLIC_PRETEND === "yes")
  throw new Error("EXPO_PUBLIC_PRETEND=yes plays the cards. The app for everybody never does.");

/** `market.eightblocks.app`. A store never lets it change, so it is right before the first version goes there. */
const id = `${ours.address.split(".").reverse().join(".")}.app${isReal ? "" : `.${kind}`}`;
const word = ours.name.replaceAll(" ", "").toLowerCase();
/** Our name for Apple Pay. A test version shares it with the real one. */
const merchant = `merchant.${ours.address.split(".").reverse().join(".")}`;

/** `eas init` prints it, and it is no secret. Without it there are no builds in the cloud and no updates over the air. */
const project: string = "";
/** Public, both of them: they stand in every copy of the app, and Google lets only our app use them. */
const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
/** "Continue with Google": the name of the website there, and that of the app on an iPhone. Without the first there is no such button. */
const googleWeb = process.env.GOOGLE_CLIENT_ID;
const googleIos = process.env.GOOGLE_IOS_CLIENT_ID;
/** From Firebase, so that Android phones get our notices. EAS keeps the file and gives us its place. Without it they get emails. */
const firebaseFile = process.env.GOOGLE_SERVICES_JSON;
/** The number of our page in the App Store. Apple gives it when the page is made. */
const appStoreId = process.env.APP_STORE_ID;

const BLUE = "#2F6FB5";
/** What an iPhone shows in the list of widgets, and an Android phone, too (src/out/widgets.*.tsx draws them). */
const HOME = ["systemSmall", "systemMedium"];
const LOCK_SCREEN = ["accessoryRectangular", "accessoryCircular", "accessoryInline"];
const WIDGETS = [
  { name: "NextPickup", displayName: "My next pickup", description: "When your coffee is ready, and where." },
  {
    name: "NextRoast",
    displayName: "The next roast",
    description: "Who roasts next, and until when you can order.",
  },
  {
    name: "AtHome",
    displayName: "At home",
    description: "How old your coffee is, and how many cups are left.",
  },
].map((widget) => ({
  ...widget,
  ios: { supportedFamilies: [...HOME, ...LOCK_SCREEN] },
  android: { targetCellWidth: 2, targetCellHeight: 2, resizeMode: "both" },
}));
/** The small pictures in the menu behind our icon. An iPhone has its own (src/out/icon-menu.ts). */
const MENU = Object.fromEntries(
  ["again", "pickup", "scan", "search"].map((name) => [
    `menu_${name}`,
    { foregroundImage: `./assets/menu/${name}.png`, backgroundColor: "#FFFFFF" },
  ]),
);
const LOCATION = "Sorts roasters by distance. It stays on your phone.";
const CAMERA = "Reads the label of a coffee bag, and takes the photo when something is wrong with one.";
const PHOTOS = "To show us a photo when something is wrong with a bag.";
/** Never asked: the phone's own page takes the date. Apple wants the words all the same, because the part that opens it could ask. */
const CALENDAR = "Adds the day your coffee is ready.";
const FACE = "Opens the app and confirms a payment.";

/**
 * Which addresses of the website open the app (app-links.json). An iPhone reads the same list from the website. The pages of a city stand
 * under its name, and for those an Android phone needs version 12. An older one opens them in the browser.
 */
const OPENS = [
  ...links.exact.map((path) => ({ path })),
  ...links.start.map((pathPrefix) => ({ pathPrefix })),
  ...links.city.flatMap((what) => [
    { pathAdvancedPattern: `/[^/]+/${what}` },
    { pathAdvancedPattern: `/[^/]+/${what}/.*` },
  ]),
];

const config: ExpoConfig = {
  name: isReal ? ours.name : `${ours.name} ${kind}`,
  slug: word,
  // Of its own for each kind: a bank sends somebody back to the app in which they pay, also with two of them on one phone.
  scheme: isReal ? word : `${word}${kind}`,
  version,
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  backgroundColor: "#F3F1ED",
  primaryColor: BLUE,
  extra: {
    site,
    merchant,
    ...(googleWeb ? { googleWeb } : {}),
    ...(googleIos ? { googleIos } : {}),
    ...(appStoreId ? { appStoreId } : {}),
    ...(mapsKey ? { map: true } : {}),
    ...(isAtHome ? { atHome: true } : {}),
    ...(project ? { eas: { projectId: project } } : {}),
  },
  runtimeVersion: { policy: "fingerprint" },
  updates: {
    ...(project ? { url: `https://u.expo.dev/${project}` } : { enabled: false }),
    // Nobody waits at the start. What came over the air counts from the next start on.
    fallbackToCacheTimeout: 0,
  },
  ios: {
    bundleIdentifier: id,
    icon: { light: "./assets/icon.png", dark: "./assets/icon-dark.png", tinted: "./assets/icon-tinted.png" },
    supportsTablet: true,
    usesAppleSignIn: true,
    associatedDomains: [`applinks:${host}`, `webcredentials:${host}`],
    // "Please do not drink this one" comes through a silence. Nothing else does.
    entitlements: { "com.apple.developer.usernotifications.time-sensitive": true },
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // Only the languages that we speak, so that the phone does not offer others.
      CFBundleAllowMixedLocalizations: false,
      LSApplicationQueriesSchemes: ["comgooglemaps"],
    },
  },
  android: {
    package: id,
    adaptiveIcon: {
      foregroundImage: "./assets/icon-front.png",
      monochromeImage: "./assets/icon-one-color.png",
      backgroundColor: BLUE,
    },
    // The app says of many things that they stay on this phone. So Google keeps no copy of them.
    allowBackup: false,
    ...(firebaseFile ? { googleServicesFile: firebaseFile } : {}),
    ...(mapsKey ? { config: { googleMaps: { apiKey: mapsKey } } } : {}),
    // What the packages would ask for and we never do. Whoever installs the app sees a short list.
    blockedPermissions: [
      "ACCESS_FINE_LOCATION",
      "READ_CALENDAR",
      "READ_EXTERNAL_STORAGE",
      "RECORD_AUDIO",
      "SYSTEM_ALERT_WINDOW",
      "WRITE_CALENDAR",
      "WRITE_EXTERNAL_STORAGE",
      "WRITE_SETTINGS",
    ].map((name) => `android.permission.${name}`),
    predictiveBackGestureEnabled: true,
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: OPENS.map((path) => ({ scheme: "https", host, ...path })),
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: { bundler: "metro", output: "single" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
    "expo-maps",
    [
      "expo-build-properties",
      {
        ios: { deploymentTarget: "18.0" },
        // Only a computer at home is asked without https.
        android: {
          minSdkVersion: 29,
          // Stripe's package names classes for putting a new card into Google Wallet. They come with a file that only card issuers get.
          extraProguardRules: "-dontwarn com.stripe.android.pushProvisioning.**",
          ...(site.startsWith("http://") ? { usesCleartextTraffic: true } : {}),
        },
      },
    ],
    ["expo-font", { fonts: ["../../packages/phone/assets/fonts/InstrumentSans-Regular.ttf"] }],
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 214, backgroundColor: BLUE }],
    [
      "expo-location",
      {
        locationWhenInUsePermission: LOCATION,
        // Never asked. Apple wants words for what this package could ask, too, and the true ones are the same.
        locationAlwaysAndWhenInUsePermission: LOCATION,
        locationAlwaysPermission: LOCATION,
        locationFullAccuracyPermission: false,
        motionUsagePermission: false,
      },
    ],
    ["expo-camera", { cameraPermission: CAMERA, microphonePermission: false, recordAudioAndroid: false }],
    [
      "expo-image-picker",
      { photosPermission: PHOTOS, cameraPermission: CAMERA, microphonePermission: false },
    ],
    [
      "expo-audio",
      // Only the sound of the brew timer, and only while the app is open.
      { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false },
    ],
    ["expo-local-authentication", { faceIDPermission: FACE }],
    [
      "expo-calendar",
      {
        calendarPermission: CALENDAR,
        writeOnlyCalendarPermission: CALENDAR,
        writeOnlyAccess: true,
        remindersPermission: false,
      },
    ],
    "expo-apple-authentication",
    [
      "expo-notifications",
      { icon: "./assets/notice.png", color: BLUE, enableBackgroundRemoteNotifications: true },
    ],
    "expo-task-manager",
    ["expo-quick-actions", { androidIcons: MENU }],
    // The widgets and the order on the lock screen are a small program of their own beside the app. A free Apple account has no room for it.
    ...(isAtHome
      ? []
      : [
          [
            "expo-widgets",
            {
              groupIdentifier: `group.${id}`,
              enablePushNotifications: true,
              enableAndroid: true,
              widgets: WIDGETS,
            },
          ] as [string, object],
        ]),
    [
      "@stripe/stripe-react-native",
      {
        merchantIdentifier: merchant,
        enableGooglePay: true,
        // Otherwise every part of the iPhone app has to be a dynamic framework, and `pod install` stops. One of the next versions of this
        // package knows no other way: then `useFrameworks: "dynamic"` above, and this line goes.
        disableSPM: true,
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
  // What Siri reads has to be in the app itself, and not in a package: siri/Siri.swift.
  experiments: { reactCompiler: true, inlineModules: { watchedDirectories: ["siri"] } },
};

/** Some packages ask Apple for their service by themselves, so it is all taken away at the end. */
const withoutApple = (c: ExpoConfig): ExpoConfig =>
  withEntitlementsPlist(c, (made) => {
    made.modResults = {};
    return made;
  });

/** Our server wakes the app for the widgets, and nothing else does. A package asks for more than that by itself. */
const wokenOnlyByUs = (c: ExpoConfig): ExpoConfig =>
  withInfoPlist(c, (made) => {
    made.modResults.UIBackgroundModes = ["remote-notification"];
    return made;
  });

/** What Android draws by itself, such as the two handles at a marked word, is in our color as well, and not in its green one. */
const inOurColor = (c: ExpoConfig): ExpoConfig =>
  withAndroidStyles(c, (made) => {
    made.modResults = AndroidConfig.Styles.assignStylesValue(made.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "colorAccent",
      value: "@color/colorPrimary",
    });
    return made;
  });

/**
 * Before a release Android looks through every package once more, and for that it wants all that a package could ever use. The one for
 * cards names a part that Google gives only to banks, so nothing could be built. Our own checks look at our code.
 */
const withoutThatLook = (c: ExpoConfig): ExpoConfig =>
  withAppBuildGradle(c, (made) => {
    const { contents } = made.modResults;
    const next = contents.replace(/^android \{$/m, "android {\n    lint { checkReleaseBuilds false }");
    if (next === contents)
      throw new Error("build.gradle looks different now: withoutThatLook in app.config.ts");
    made.modResults.contents = next;
    return made;
  });

export default withoutThatLook(inOurColor(wokenOnlyByUs(isAtHome ? withoutApple(config) : config)));
