import { describe, expect, it } from "vitest";
import { forAndroid, forApple } from "./our-app";

describe("which addresses belong to our app", () => {
  it("says nothing until the app has a key", () => {
    expect(forApple(undefined)).toBeNull();
    expect(forAndroid("")).toBeNull();
  });

  it("tells an iPhone the pages, and first what stays in the browser", () => {
    const { applinks, webcredentials } = forApple("ABCDE12345") as {
      applinks: { details: { appIDs: string[]; components: { "/": string; exclude?: boolean }[] }[] };
      webcredentials: { apps: string[] };
    };
    const [detail] = applinks.details;
    expect(detail?.appIDs[0]).toBe("ABCDE12345.market.eightblocks.app");
    expect(webcredentials.apps).toEqual(detail?.appIDs);
    const all = detail?.components ?? [];
    const firstOpen = all.findIndex((c) => !c.exclude);
    // The first line that fits counts, and a star of Apple also takes a slash.
    expect(all.slice(0, firstOpen).map((c) => c["/"])).toContain("/roaster/*");
    expect(all.slice(firstOpen).every((c) => !c.exclude)).toBe(true);
    expect(all.map((c) => c["/"])).toEqual(expect.arrayContaining(["/orders*", "/bag", "/*/coffee/*"]));
  });

  it("tells an Android phone which keys sign the app", () => {
    const [first] = forAndroid("AA:BB, CC:DD") as { target: object }[];
    expect(first?.target).toEqual({
      namespace: "android_app",
      package_name: "market.eightblocks.app",
      sha256_cert_fingerprints: ["AA:BB", "CC:DD"],
    });
  });
});
