import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

// What the two phones read about one of our apps before anybody has opened it. Expo makes it from app.config.ts and from every package that the
// app uses. A package that wants more after an upgrade shows up in a test, and not in the review of a store.

interface Permission {
  readonly $: { readonly "android:name": string; readonly "tools:node"?: string };
}
export interface Made {
  readonly name: string;
  readonly scheme: string;
  readonly ios: { readonly bundleIdentifier: string };
  readonly android: { readonly package: string };
  readonly extra: { readonly merchant?: string };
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

/** `root`: the folder of the app. */
export function whatItAsks(root: string) {
  const run = <T>(file: string, args: readonly string[], env: Record<string, string> = {}): T =>
    JSON.parse(
      execFileSync(process.execPath, [path.join(root, "node_modules", file), ...args], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, EXPO_NO_TELEMETRY: "1", ...env },
      }),
    ) as T;
  const configOf = (kind: string, env: Record<string, string> = {}) =>
    run<Made>("expo/bin/cli", ["config", "--type", "introspect", "--json"], { APP_KIND: kind, ...env });
  const made = (kind: string, env?: Record<string, string>) => configOf(kind, env)._internal.modResults;

  /** The permissions that a package brings along by itself, whatever stands in app.config.ts. */
  function broughtAlong(): readonly string[] {
    const { modules } = run<{
      readonly modules: readonly { readonly projects?: readonly { readonly sourceDir: string }[] }[];
    }>("expo/bin/autolinking", ["resolve", "-p", "android", "--json"]);
    const others = ["@react-native-google-signin/google-signin", "@stripe/stripe-react-native"]
      .map((name) => path.join(root, "node_modules", name))
      .filter((folder) => existsSync(folder));
    const folders = [
      ...modules.flatMap((m) => (m.projects ?? []).map((p) => p.sourceDir)),
      ...others.map((folder) => path.join(realpathSync(folder), "android")),
    ];
    return folders.flatMap((folder) => {
      const file = path.join(folder, "src/main/AndroidManifest.xml");
      if (!existsSync(file)) return [];
      const says = readFileSync(file, "utf8");
      return [...says.matchAll(/<uses-permission[^>]*?android:name="([^"]+)"/g)].flatMap((m) => m[1] ?? []);
    });
  }

  return {
    configOf,
    made,
    /** What an iPhone asks somebody for, with our words for it. */
    questions: (of: ReturnType<typeof made>): readonly (readonly [name: string, words: unknown])[] =>
      Object.entries(of.ios.infoPlist)
        .filter(([key]) => key.endsWith("UsageDescription"))
        .map(([key, words]) => [key.replace(/^NS|UsageDescription$/g, ""), words] as const)
        .sort(([a], [b]) => a.localeCompare(b)),
    /** What stands in the list that somebody sees who installs it on an Android phone. */
    permissions(of: ReturnType<typeof made>): readonly string[] {
      const said = of.android.manifest.manifest["uses-permission"];
      const never = new Set(
        said.filter((p) => p.$["tools:node"] === "remove").map((p) => p.$["android:name"]),
      );
      const all = new Set(
        [...said.map((p) => p.$["android:name"]), ...broughtAlong()].filter((n) => !never.has(n)),
      );
      return [...all].map((name) => name.replace("android.permission.", "")).sort();
    },
  };
}
