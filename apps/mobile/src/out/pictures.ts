import { fileAt } from "@eightblocks/phone/api/site";
import { Directory, File } from "expo-file-system";
import { widgetsDirectory } from "expo-widgets";

async function brought(address: string, folder: Directory, name: string): Promise<string> {
  const file = new File(folder, name);
  if (file.exists) return file.uri;
  folder.create({ intermediates: true, idempotent: true });
  // On Android half a picture stays there when the signal breaks off. So it only gets its name when it is whole.
  const part = new File(folder, `${name}.part`);
  await File.downloadFileAsync(fileAt(address), part, { idempotent: true });
  await part.move(file, { overwrite: true });
  return file.uri;
}

/** Two widgets often show the same bag, and ask for it at the same moment. */
const going = new Map<string, Promise<string>>();

/**
 * The bags that a widget shows. It cannot fetch a picture, so each lies in a folder that both of us can read. Returns its address there. A widget
 * without a picture still says what it has to say, so nothing here fails.
 */
export async function keptPicture(address: string): Promise<string> {
  if (!widgetsDirectory) return "";
  // Our pictures never change under the same address.
  const name = new URL(address, "https://eightblocks.market").pathname
    .split("/")
    .filter(Boolean)
    .slice(-2)
    .join("-");
  const now = going.get(name) ?? brought(address, new Directory(widgetsDirectory), name);
  going.set(name, now);
  try {
    return await now;
  } catch (error) {
    console.warn(`Outside, picture: ${String(error)}`);
    return "";
  } finally {
    going.delete(name);
  }
}
