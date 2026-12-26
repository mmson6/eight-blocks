import { cpSync, existsSync } from "node:fs";
import path from "node:path";

// The small server that Next makes does not take the pictures, the styles and the scripts of the browser along. We have no other
// place for them, so they go beside it.
const web = path.resolve(import.meta.dirname, "..");
const packed = path.join(web, ".next/standalone/apps/web");

// One path whose folder Next cannot tell, and everything that lies here travels to the server, also a file with keys.
if (existsSync(path.join(packed, "src"))) {
  console.error(
    "Our source would travel to the server. Somewhere a file is read by a path without a fixed folder: see the warning above.",
  );
  process.exit(1);
}
for (const folder of ["public", ".next/static"])
  cpSync(path.join(web, folder), path.join(packed, folder), { recursive: true });
