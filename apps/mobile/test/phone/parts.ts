import { jest } from "@jest/globals";

/**
 * The parts of a phone that a computer lacks. Each has the names of the real one, says yes, and does nothing else. What a part really does
 * is on the list of what has to be seen on a real phone (docs/MOBILE.md, part 7).
 */
const real = (name: string) => jest.requireActual<Record<string, unknown>>(name);
const listener = () => ({ remove: () => undefined });
const nothing = () => undefined;
const later = async () => undefined;

jest.doMock("expo-constants", () => ({
  __esModule: true,
  default: { ...(real("expo-constants").default as object), expoConfig: globalThis.OUR_CONFIG },
}));

const locked = new Map<string, string>();
const kept = new Map<string, string>();
jest.doMock("expo-secure-store", () => ({
  getItem: (key: string) => locked.get(key) ?? null,
  setItem: (key: string, value: string) => void locked.set(key, value),
}));
jest.doMock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => kept.get(key) ?? null,
    setItemSync: (key: string, value: string) => void kept.set(key, value),
    removeItemSync: (key: string) => kept.delete(key),
  },
}));

/** Notices, as the phone hands them to the app: the one that opened it waits there, and the others come while it is open. */
let last: object | null = null;
const hears = new Map<string, Set<(e?: object) => void>>();
const tell = (name: string, e?: object) => {
  for (const run of hears.get(name) ?? []) run(e);
};
const notices = {
  tap: (response: object) => {
    last = response;
    tell("onDidReceiveNotificationResponse", response);
  },
  arrive: (notice: object) => tell("onDidReceiveNotification", notice),
};
const emitter = {
  getLastNotificationResponse: () => last,
  clearLastNotificationResponse: () => {
    last = null;
  },
  emit: tell,
  addListener: (name: string, run: (e?: object) => void) => {
    const all = hears.get(name) ?? new Set();
    hears.set(name, all.add(run));
    return { remove: () => all.delete(run) };
  },
};

jest.doMock("expo", () => {
  const expo = real("expo") as {
    requireNativeModule: (name: string) => unknown;
    requireNativeView: (name: string) => unknown;
  };
  const parts: Readonly<Record<string, object>> = {
    // modules/label-reader
    LabelReader: { read: async () => [] },
    // modules/lock-screen: what stands outside of the app
    LockScreen: {
      setUp: nothing,
      setPhone: nothing,
      liveToken: () => null,
      show: later,
      keepOnly: later,
      find: nothing,
      setSayings: nothing,
      hasWidget: async () => false,
      wakeWidgets: nothing,
    },
    // modules/wallet
    Wallet: { canAdd: () => true, add: async () => true },
    ExpoNotificationsEmitter: emitter,
    ExpoNotificationChannelManager: {},
    ExpoNotificationChannelGroupManager: {},
  };
  const { createElement } = real("react") as unknown as typeof import("react");
  const { Pressable } = real("react-native") as unknown as typeof import("react-native");
  /** Apple's own button for a card. */
  const ofApple = ({ onAdd, ...rest }: { readonly onAdd: () => void }) =>
    createElement(Pressable, { ...rest, accessibilityRole: "button", onPress: onAdd });
  return {
    ...expo,
    requireNativeModule: (name: string) => parts[name] ?? expo.requireNativeModule(name),
    requireNativeView: (name: string) => (name === "Wallet" ? ofApple : expo.requireNativeView(name)),
  };
});
jest.doMock("expo-widgets", () => ({
  widgetsDirectory: null,
  createWidget: () => ({ updateTimeline: nothing, updateSnapshot: nothing }),
  createLiveActivity: () => ({}),
}));
jest.doMock("expo-quick-actions", () => ({ initial: null, setItems: later, addListener: listener }));
jest.doMock("expo-task-manager", () => ({ defineTask: nothing }));
// They close the window each time. How a passkey is made shows a browser (apps/e2e/app/signin.spec.ts).
jest.doMock("react-native-passkeys", () => ({
  isSupported: () => true,
  get: async () => null,
  create: async () => null,
}));
// The one for fingers asks the one for movements for its second engine, and there is only one here.
jest.doMock("react-native-worklets", () => ({
  ...real("react-native-worklets"),
  getUIRuntimeHolder: () => ({}),
}));
jest.doMock("expo-notifications", () => {
  const yes = async () => ({ granted: true, canAskAgain: true, status: "granted" });
  return {
    ...real("expo-notifications"),
    getPermissionsAsync: yes,
    requestPermissionsAsync: yes,
    getDevicePushTokenAsync: async () => ({ type: "ios", data: "a-phone" }),
    setNotificationChannelAsync: later,
    setNotificationCategoryAsync: later,
    scheduleNotificationAsync: later,
    cancelScheduledNotificationAsync: later,
  };
});
jest.doMock("expo-location", () => {
  const yes = async () => ({ granted: true, status: "granted" });
  return {
    ...real("expo-location"),
    getForegroundPermissionsAsync: yes,
    requestForegroundPermissionsAsync: yes,
    getLastKnownPositionAsync: async () => null,
    getCurrentPositionAsync: async () => ({ coords: { latitude: 41.9237, longitude: -87.6993 } }),
  };
});
jest.doMock("expo-local-authentication", () => ({
  ...real("expo-local-authentication"),
  getEnrolledLevelAsync: async () => 3,
  supportedAuthenticationTypesAsync: async () => [2],
  authenticateAsync: async () => ({ success: true }),
}));
jest.doMock("expo-network", () => ({ addNetworkStateListener: listener }));
jest.doMock("expo-audio", () => ({
  setAudioModeAsync: later,
  useAudioPlayer: () => ({ seekTo: later, play: nothing }),
}));
jest.doMock("expo-image-picker", () => ({
  launchImageLibraryAsync: async () => ({ canceled: true, assets: null }),
}));
jest.doMock("expo-calendar/legacy", () => ({
  createEventInCalendarAsync: async () => ({ action: "saved", id: "1" }),
}));
jest.doMock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure: nothing,
    hasPlayServices: async () => true,
    signIn: async () => ({ type: "cancelled", data: null }),
    signOut: later,
  },
}));
jest.doMock("@stripe/stripe-react-native", () => ({
  ...real("@stripe/stripe-react-native/jest/mock"),
  initPaymentSheet: async () => ({}),
  presentPaymentSheet: async () => ({ didCancel: true }),
  resetPaymentSheetCustomer: later,
}));

/** How many calls are on their way, so that a test can wait for the last one. */
const line = { open: 0 };
// Expo puts its own one there, which needs a phone.
require("expo");
Object.defineProperty(globalThis, "fetch", {
  configurable: true,
  writable: true,
  value: async (...call: Parameters<typeof fetch>) => {
    line.open++;
    try {
      return await globalThis.lineOut(...call);
    } finally {
      line.open--;
    }
  },
});
Object.assign(globalThis, { phone: { locked, kept, line, notices } });
