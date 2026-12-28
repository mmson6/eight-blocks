import { requireNativeModule } from "expo";
import type { ReadLine } from "../shelf/label";

const reader = requireNativeModule<{
  read(picture: string, forget: boolean): Promise<readonly ReadLine[]>;
}>("LabelReader");

/**
 * Every line that is written on a picture. The phone reads it by itself (modules/label-reader): the picture never leaves it. `forget`:
 * the camera made it only for this, and it is deleted.
 */
export const readPicture = (uri: string, forget: boolean): Promise<readonly ReadLine[]> =>
  reader.read(uri, forget).catch(() => []);
