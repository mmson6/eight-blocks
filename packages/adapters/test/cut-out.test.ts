import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cutOut } from "../src/services/cut-out";

const picture = async (name: string) =>
  new Uint8Array(await readFile(path.resolve(import.meta.dirname, "../../../assets/demo", name)));

describe("a bag, cut out of its picture", () => {
  // Paper, a blue bag, and a dark one that stands in its own shadow.
  it.each(["pink.jpg", "guji.jpg", "nyeri.jpg"])(
    "%s stands alone, whole and close to its edges",
    async (name) => {
      const cut = await cutOut(await picture(name));
      if (!cut) throw new Error("not cut out");
      const { data, info } = await sharp(cut).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const clear = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
      // The corners are free, and the label in the middle is not a hole.
      expect(clear(0, info.height - 1)).toBeLessThan(40);
      expect(clear(info.width - 1, 0)).toBeLessThan(40);
      expect(clear(info.width >> 1, info.height >> 1)).toBe(255);
      // Nothing of the floor or the wall came along: these bags are 1.7 times as high as wide.
      expect(info.height / info.width).toBeGreaterThan(1.6);
      expect(info.height / info.width).toBeLessThan(1.8);
    },
  );

  it.each(["storefront.jpg", "tray.jpg", "shelf.jpg", "counter.jpg"])(
    "%s has no plain background, and nothing is cut",
    async (name) => {
      expect(await cutOut(await picture(name))).toBeNull();
    },
  );

  it("something that is no picture is no bag", async () => {
    expect(await cutOut(new TextEncoder().encode("not a picture"))).toBeNull();
  });
});
