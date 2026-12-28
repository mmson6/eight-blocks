import type { ExpoConfig } from "expo/config";
import links from "../../app-links.json";
import ours from "../../name.json";
import { version } from "./package.json";

// The app as the stores and the phones know it. What differs between a test version and the real one comes from eas.json.

/** Which address the app asks. `SITE_URL=http://192.168.1.20:3000` lets a phone at home ask the computer beside it (docs/MOBILE.md). */
const site = process.env.SITE_URL ?? `https://${ours.address}`;
const host = new URL(site).host;
const isReal = process.env.APP_KIND === "production" || process.env.APP_KIND === undefined;

/** `market.eightblocks.app`. A store never lets it change, so it is right before the first version goes there. */
const id = `${ours.address.split(".").reverse().join(".")}.app${isReal ? "" : ".test"}`;
const word = ours.name.replaceAll(" ", "").toLowerCase();

/** From `eas init`: without it there are no builds in the cloud and no updates over the air. */
const project = process.env.EAS_PROJECT_ID;
/** Public, both of them: they stand in every copy of the app, and Google lets only our app use them. */
const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
/** "Continue with Google": the name of the website there, and that of the app on an iPhone. Without the first there is no such button. */
const googleWeb = process.env.GOOGLE_CLIENT_ID;
const googleIos = process.env.GOOGLE_IOS_CLIENT_ID;
/** From Firebase, so that Android phones get our notices. EAS keeps the file and gives us its place. Without it they get emails. */
const firebaseFile = process.env.GOOGLE_SERVICES_JSON;
/** The number of our page in the App Store. Apple gives it when the page is made. */
const appStoreId = process.env.APP_STORE_ID;

const LOCATION = "Sorts roasters by distance. It stays on your phone.";
const CAMERA = "Reads the label of a coffee bag, and takes the photo when something is wrong with one.";
const PHOTOS = "To show us a photo when something is wrong with a bag.";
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
  name: isReal ? ours.name : `${ours.name} test`,
  slug: word,
  scheme: word,
  version,
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  backgroundColor: "#F3F1ED",
  extra: {
    site,
    ...(googleWeb ? { googleWeb } : {}),
    ...(googleIos ? { googleIos } : {}),
    ...(appStoreId ? { appStoreId } : {}),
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
    config: { usesNonExemptEncryption: false },
    // "Please do not drink this one" comes through a silence. Nothing else does.
    entitlements: { "com.apple.developer.usernotifications.time-sensitive": true },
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
      backgroundColor: "#2F6FB5",
    },
    ...(firebaseFile ? { googleServicesFile: firebaseFile } : {}),
    ...(mapsKey ? { config: { googleMaps: { apiKey: mapsKey } } } : {}),
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.ACCESS_FINE_LOCATION"],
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
    "expo-apple-authentication",
    "expo-maps",
    [
      "expo-build-properties",
      {
        ios: { deploymentTarget: "18.0" },
        android: { minSdkVersion: 29 },
      },
    ],
    ["expo-font", { fonts: ["./assets/fonts/InstrumentSans-Regular.ttf"] }],
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 214, backgroundColor: "#2F6FB5" }],
    ["expo-location", { locationWhenInUsePermission: LOCATION }],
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
    ["expo-calendar", { calendarPermission: CALENDAR, remindersPermission: false }],
    ["expo-notifications", { icon: "./assets/notice.png", color: "#2F6FB5" }],
    [
      "@stripe/stripe-react-native",
      {
        merchantIdentifier: `merchant.${ours.address.split(".").reverse().join(".")}`,
        enableGooglePay: true,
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
  experiments: { reactCompiler: true },
};

export default config;
