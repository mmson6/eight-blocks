import { closeSheets } from "@eightblocks/phone/kit/go";
import { forPictures } from "@eightblocks/phone/platform/for-pictures";
import { fromOutside } from "../src/from-outside";
import { clearTabAt } from "../src/kit/beside";
import { workFor } from "../src/shop/whose";

/** Every link that opens the app comes through here first. null: it stays where it is. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  const page = forPictures(path);
  if (page) {
    closeSheets();
    clearTabAt(page);
    return page;
  }
  const to = fromOutside(path);
  if ("open" in to) {
    if (to.shop) workFor(to.shop);
    closeSheets();
    clearTabAt(String(to.open));
    return String(to.open);
  }
  if ("tool" in to) return to.tool;
  return initial ? "/" : null;
}
