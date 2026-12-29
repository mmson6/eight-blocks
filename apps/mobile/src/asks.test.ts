import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

// What the two phones read about our app before anybody has opened it. Expo makes it from app.config.ts and from every package that we
// use. A package that wants more after an upgrade shows up here, and not in the review of a store.

// Each question starts a program of Expo. On a computer that is busy with something else it takes a while.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const root = path.resolve(import.meta.dirname, "..");
const run = <T>(file: string, args: readonly string[], env: Record<string, string> = {}): T =>
  JSON.parse(
    execFileSync(process.execPath, [path.join(root, "node_modules", file), ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, EXPO_NO_TELEMETRY: "1", ...env },
    }),
  ) as T;

interface Permission {
  readonly $: { readonly "android:name": string; readonly "tools:node"?: string };
}
interface Made {
  readonly name: string;
  readonly scheme: string;
  readonly ios: { readonly bundleIdentifier: string };
  readonly android: { readonly package: string };
  readonly extra: { readonly merchant: string };
  readonly _internal: {
    readonly modResults: {
      readonly ios: {
        readonly infoPlist: Readonly<Record<string, unknown>>;
        readonly entitlements: Readonly<Record<string, unknown>>;
      };
      readonly android: {
        readonly manifest: { readonly manifest: { readonly "uses-permission": readonly Permission[] } };
      };
    };
  };
}
const configOf = (kind: string, env: Record<string, string> = {}) =>
  run<Made>("expo/bin/cli", ["config", "--type", "introspect", "--json"], { APP_KIND: kind, ...env });
const made = (kind: string, env?: Record<string, string>) => configOf(kind, env)._internal.modResults;

/** The permissions that a package brings along by itself, whatever stands in app.config.ts. */
function broughtAlong(): readonly string[] {
  const { modules } = run<{
    readonly modules: readonly { readonly projects?: readonly { readonly sourceDir: string }[] }[];
  }>("expo/bin/autolinking", ["resolve", "-p", "android", "--json"]);
  const others = ["@react-native-google-signin/google-signin", "@stripe/stripe-react-native"];
  const folders = [
    ...modules.flatMap((m) => (m.projects ?? []).map((p) => p.sourceDir)),
    ...others.map((name) => path.join(realpathSync(path.join(root, "node_modules", name)), "android")),
  ];
  return folders.flatMap((folder) => {
    const file = path.join(folder, "src/main/AndroidManifest.xml");
    if (!existsSync(file)) return [];
    const says = readFileSync(file, "utf8");
    return [...says.matchAll(/<uses-permission[^>]*?android:name="([^"]+)"/g)].flatMap((m) => m[1] ?? []);
  });
}

describe("what our app wants from a phone", () => {
  let real: ReturnType<typeof made>;
  beforeAll(() => {
    real = made("production");
  });

  it("asks an iPhone only for what it needs, in our own words", () => {
    const asks = Object.entries(real.ios.infoPlist).filter(([key]) => key.endsWith("UsageDescription"));
    expect(asks.map(([key]) => key.replace(/^NS|UsageDescription$/g, "")).sort()).toEqual([
      "Calendars",
      "CalendarsWriteOnlyAccess",
      "Camera",
      "FaceID",
      "LocationAlways",
      "LocationAlwaysAndWhenInUse",
      "LocationWhenInUse",
      "PhotoLibrary",
    ]);
    for (const [key, words] of asks) expect(words, key).not.toMatch(/PRODUCT_NAME/);
    // Our server wakes it for the widgets. Nothing runs by itself.
    expect(real.ios.infoPlist.UIBackgroundModes).toEqual(["remote-notification"]);
  });

  it("uses these services of Apple, and none on a cable with a free account", () => {
    expect(Object.keys(real.ios.entitlements).sort()).toEqual([
      "aps-environment",
      "com.apple.developer.applesignin",
      "com.apple.developer.associated-domains",
      "com.apple.developer.in-app-payments",
      "com.apple.developer.usernotifications.time-sensitive",
      // A shelf that the app and its widgets share.
      "com.apple.security.application-groups",
    ]);
    expect(made("home").ios.entitlements).toEqual({});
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
    const said = real.android.manifest.manifest["uses-permission"];
    const never = new Set(said.filter((p) => p.$["tools:node"] === "remove").map((p) => p.$["android:name"]));
    const all = new Set(
      [...said.map((p) => p.$["android:name"]), ...broughtAlong()].filter((n) => !never.has(n)),
    );
    expect([...all].map((name) => name.replace("android.permission.", "")).sort()).toEqual([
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
