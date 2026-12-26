import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Each names its folder. With the folder left open, all our source would travel to the server, too.
export const asset = (name: string): Promise<Buffer> => readFile(join(process.cwd(), "assets", name));
export const shown = (name: string): Promise<Buffer> => readFile(join(process.cwd(), "public", name));
/** An SVG as an address, so that it can stand inside a picture. */
export const drawing = async (name: string): Promise<string> =>
  `data:image/svg+xml;base64,${(await shown(name)).toString("base64")}`;
