import type { Pictures } from "@eightblocks/core";
import sharp from "sharp";
import { cutOut } from "./cut-out";

/** Phones take pictures of 4,000 pixels and more. Nobody needs that on a page. */
const LONGEST_SIDE = 2000;

export function makePictures(): Pictures {
  return {
    cutOut,

    async clean(bytes) {
      try {
        // `rotate` without an angle turns it upright. Writing it anew leaves out everything that was not the picture.
        const { data, info } = await sharp(bytes, { limitInputPixels: 80_000_000, failOn: "error" })
          .rotate()
          .resize({ width: LONGEST_SIDE, height: LONGEST_SIDE, fit: "inside", withoutEnlargement: true })
          .flatten({ background: "#ffffff" })
          .jpeg({ quality: 82, mozjpeg: true })
          .toBuffer({ resolveWithObject: true });
        return { bytes: new Uint8Array(data), type: "image/jpeg", width: info.width, height: info.height };
      } catch {
        return null;
      }
    },
  };
}
