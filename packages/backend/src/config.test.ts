import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Env, loadConfig } from "./config";

const example = readFileSync(new URL("../../../.env.example", import.meta.url), "utf8");
const named = [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1] ?? "");
/** Read by the migrations and by the website, not by the API. */
const ELSEWHERE = [
  "MIGRATION_DATABASE_URL",
  "API_URL",
  "PUBLIC_SITE",
  "NEXT_PUBLIC_MAP_TILES_URL",
  "NEXT_PUBLIC_MAP_CREDIT",
];

describe("the settings", () => {
  it("stand in .env.example, every one of them and no other", () => {
    expect(named.sort()).toEqual([...Object.keys(Env.shape), ...ELSEWHERE].sort());
  });

  it("may stay empty: whoever copies .env.example can start at once", () => {
    const copy = Object.fromEntries(
      [...example.matchAll(/^([A-Z][A-Z0-9_]*)=(.*)$/gm)].map((m) => [m[1], m[2]]),
    );
    expect(loadConfig(copy)).toMatchObject({
      env: "development",
      stripe: null,
      wallets: { apple: null, google: null },
    });
  });

  it("take the print of a key only as Google Play shows it", () => {
    const print =
      "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5";
    const given = {
      DATABASE_URL: "postgres://x",
      ANDROID_APP_KEYS: print,
      ANDROID_ROASTER_APP_KEYS: ` ${print}, ${print}`,
    };
    expect(loadConfig(given).androidKeys).toEqual([print, print, print]);
    expect(() => loadConfig({ ...given, ANDROID_APP_KEYS: print.replaceAll(":", "") })).toThrow(
      /ANDROID_APP_KEYS/,
    );
  });

  it("stop the start in production while something is missing that the law or the safety needs", () => {
    const bare = { NODE_ENV: "production", DATABASE_URL: "postgres://x" };
    expect(() => loadConfig(bare)).toThrow(/AUTH_SECRET, WEB_KEY, POSTAL_ADDRESS, SUPPORT_PHONE/);
    const full = {
      ...bare,
      AUTH_SECRET: "a",
      WEB_KEY: "b",
      POSTAL_ADDRESS: "c",
      SUPPORT_PHONE: "+13125550190",
    };
    expect(loadConfig(full)).toMatchObject({ env: "production", stripe: null, webKey: "b" });
    expect(() => loadConfig({ ...full, SUPPORT_PHONE: "312 555 0190" })).toThrow(/SUPPORT_PHONE/);
  });
});
