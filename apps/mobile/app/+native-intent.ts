import { comesIn } from "@eightblocks/phone/kit/go";
import { forPictures } from "@eightblocks/phone/platform/for-pictures";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import { fromOutside } from "../src/from-outside";
import { bankSendsBack } from "../src/platform/pay";
import { pages } from "../src/sheets";

/** The page over which another one can lie takes a moment at the start. */
const START = 800;

/** Every link that opens the app comes through here first. Null: it stays where it is. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  const page = forPictures(path);
  if (page) return comesIn(page, initial, pages);
  const to = fromOutside(path);
  if ("open" in to) return comesIn(to.open, initial, pages);
  if ("web" in to) {
    setTimeout(() => openOnTheWebsite(to.web), initial ? START : 0);
    return initial ? "/" : null;
  }
  if ("stripe" in to) {
    bankSendsBack(to.stripe);
    return initial ? "/" : null;
  }
  if ("tool" in to) return to.tool;
  return initial ? "/" : null;
}
