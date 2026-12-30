import { comesIn } from "@eightblocks/phone/kit/go";
import { forPictures } from "@eightblocks/phone/platform/for-pictures";
import { fromOutside } from "../src/from-outside";
import { clearTabAt } from "../src/kit/beside";
import { pages } from "../src/sheets";
import { workFor } from "../src/shop/whose";

/** Every link that opens the app comes through here first. null: it stays where it is. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  const page = forPictures(path);
  if (page) {
    clearTabAt(page);
    return comesIn(page, initial, pages);
  }
  const to = fromOutside(path);
  if ("open" in to) {
    const open = String(to.open);
    if (to.shop) workFor(to.shop);
    clearTabAt(open);
    return comesIn(open, initial, pages);
  }
  if ("tool" in to) return to.tool;
  return initial ? "/" : null;
}
