import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Picker from "expo-image-picker";

/** Longer sides are made smaller before they leave the phone, so nobody waits for ten megabytes. */
const LONGEST = 2200;

/** The middle of a picture, as high as it is wide times `shape`. */
function middle(w: number, h: number, shape: number) {
  const [width, height] = w * shape > h ? [Math.round(h / shape), h] : [w, Math.round(w * shape)];
  return { originX: Math.round((w - width) / 2), originY: Math.round((h - height) / 2), width, height };
}

/** A picture as our server takes it: a JPEG, upright. `shape`: only its middle, so many times as high as it is wide. */
export async function asJpeg(uri: string, shape?: number): Promise<Uint8Array<ArrayBuffer>> {
  let picture = await ImageManipulator.manipulate(uri, {
    maxWidth: LONGEST,
    maxHeight: LONGEST,
  }).renderAsync();
  if (shape)
    picture = await ImageManipulator.manipulate(picture)
      .crop(middle(picture.width, picture.height, shape))
      .renderAsync();
  const { base64 = "" } = await picture.saveAsync({ format: SaveFormat.JPEG, compress: 0.86, base64: true });
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** With the camera of the phone. null: somebody closed it again, or it is not allowed. */
export async function takePhoto(): Promise<string | null> {
  const may = await Picker.requestCameraPermissionsAsync().catch(() => null);
  if (!may?.granted) return null;
  const taken = await Picker.launchCameraAsync({ mediaTypes: "images", exif: false });
  return taken.canceled ? null : (taken.assets[0]?.uri ?? null);
}

/** Photos that are on the phone already. The phone shows its own page, so we need no permission and see only what somebody picks. */
export async function choosePhotos(most: number): Promise<readonly string[]> {
  const picked = await Picker.launchImageLibraryAsync({
    mediaTypes: "images",
    allowsMultipleSelection: most > 1,
    selectionLimit: most,
    exif: false,
  });
  return picked.canceled ? [] : picked.assets.map((a) => a.uri);
}
