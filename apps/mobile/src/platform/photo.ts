import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Picker from "expo-image-picker";

/** Longer sides are made smaller before they leave the phone, so nobody waits for ten megabytes. */
const LONGEST = 2200;

/** A picture as our server takes it: a JPEG, upright. */
export async function asJpeg(uri: string): Promise<Uint8Array<ArrayBuffer>> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: LONGEST, maxHeight: LONGEST });
  const picture = await context.renderAsync();
  const { base64 = "" } = await picture.saveAsync({ format: SaveFormat.JPEG, compress: 0.86, base64: true });
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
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
