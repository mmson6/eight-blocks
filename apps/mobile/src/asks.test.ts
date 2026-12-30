import path from "node:path";
import { whatItAsks } from "@eightblocks/phone/test/what-it-asks";
import { beforeAll, describe, expect, it, vi } from "vitest";

// What the two phones read about our app before anybody has opened it.

// Each question starts a program of Expo. On a computer that is busy with something else it takes a while.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const { configOf, made, questions, permissions } = whatItAsks(path.resolve(import.meta.dirname, ".."));

describe("what our app wants from a phone", () => {
  let real: ReturnType<typeof made>;
  beforeAll(() => {
    real = made("production");
  });

  it("asks an iPhone only for what it needs, in our own words", () => {
    const asks = questions(real);
    expect(asks.map(([name]) => name)).toEqual([
      "Calendars",
      "CalendarsWriteOnlyAccess",
      "Camera",
      "FaceID",
      "LocationAlways",
      "LocationAlwaysAndWhenInUse",
      "LocationWhenInUse",
      "PhotoLibrary",
    ]);
    for (const [name, words] of asks) expect(words, name).not.toMatch(/PRODUCT_NAME/);
    // Our server wakes it for the widgets. Nothing runs by itself.
    expect(real.ios.infoPlist.UIBackgroundModes).toEqual(["remote-notification"]);
  });

  it("uses these services of Apple. A free account on a cable has only the folder for the widgets", () => {
    expect(Object.keys(real.ios.entitlements).sort()).toEqual([
      "aps-environment",
      "com.apple.developer.applesignin",
      "com.apple.developer.associated-domains",
      "com.apple.developer.in-app-payments",
      "com.apple.developer.usernotifications.time-sensitive",
      // A shelf that the app and its widgets share.
      "com.apple.security.application-groups",
    ]);
    expect(made("home").ios.entitlements).toEqual({
      "com.apple.security.application-groups": ["group.market.eightblocks.app.home"],
    });
  });

  it("asks Apple Pay for the name that it has there, also in a test version at another address", () => {
    const test = configOf("test", { SITE_URL: "https://staging.eightblocks.market" });
    for (const phone of [real, test._internal.modResults])
      expect(phone.ios.entitlements["com.apple.developer.in-app-payments"]).toEqual([test.extra.merchant]);
  });

  it("shares nothing with a test version that lies beside it on the same phone", () => {
    const names = ["production", "test", "home"].map((kind) => {
      const { name, scheme, ios, android } = configOf(kind);
      return [name, scheme, ios.bundleIdentifier, android.package];
    });
    for (const i of [0, 1, 2, 3]) expect(new Set(names.map((n) => n[i])).size).toBe(3);
  });

  it("cannot be built for everybody with cards that are only played", () => {
    expect(() => made("production", { EXPO_PUBLIC_PRETEND: "yes" })).toThrow();
    expect(made("test", { EXPO_PUBLIC_PRETEND: "yes" }).ios.entitlements).toBeDefined();
  });

  it("shows a short list to whoever installs it on an Android phone", () => {
    expect(permissions(real)).toEqual([
      "ACCESS_COARSE_LOCATION",
      "ACCESS_NETWORK_STATE",
      "ACCESS_WIFI_STATE",
      "CAMERA",
      "INTERNET",
      "MODIFY_AUDIO_SETTINGS",
      "POST_NOTIFICATIONS",
      // From Android 16 on: the order of today stands on the lock screen, and as a word beside the clock.
      "POST_PROMOTED_NOTIFICATIONS",
      "RECEIVE_BOOT_COMPLETED",
      "USE_BIOMETRIC",
      "USE_FINGERPRINT",
      "VIBRATE",
    ]);
  });
});
