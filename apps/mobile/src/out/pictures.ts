import { fileAt } from "@eightblocks/phone/api/site";
import { Directory, File } from "expo-file-system";
import { widgetsDirectory } from "expo-widgets";

/**
 * The bags that a widget shows. It cannot fetch a picture, so each lies in a folder that both of us can read. Returns its address there. A widget
 * without a picture still says what it has to say, so nothing here fails.
 */
export async function keptPicture(address: string): Promise<string> {
  try {
    if (!widgetsDirectory) return "";
    const folder = new Directory(widgetsDirectory);
    // Our pictures never change under the same address.
    const name = new URL(address, "https://eightblocks.market").pathname
      .split("/")
      .filter(Boolean)
      .slice(-2)
      .join("-");
    const file = new File(folder, name);
    if (file.exists) return file.uri;
    folder.create({ intermediates: true, idempotent: true });
    return (await File.downloadFileAsync(fileAt(address), file)).uri;
  } catch (error) {
    console.warn(`Outside, picture: ${String(error)}`);
    return "";
  }
}
