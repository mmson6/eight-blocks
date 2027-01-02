import type { ReadLine } from "../shelf/label";

/** A browser cannot read a picture. The tests say what stands on it: `window.onThePicture`. */
export const readPicture = async (_uri: string, _forget: boolean): Promise<readonly ReadLine[]> =>
  (globalThis as { onThePicture?: readonly ReadLine[] }).onThePicture ?? [];
