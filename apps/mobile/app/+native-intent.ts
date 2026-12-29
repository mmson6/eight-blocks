import { closeSheets } from "@eightblocks/phone/kit/go";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import { fromOutside } from "../src/from-outside";
import { bankSendsBack } from "../src/platform/pay";

/** The page over which another one can lie takes a moment at the start. */
const START = 800;

/** Only where the cards are played: whoever takes pictures opens each page by its address in the app (scripts/walk.mjs). */
const forPictures = (path: string): string | null =>
  process.env.EXPO_PUBLIC_PRETEND === "yes" ? (/^[a-z]+:\/\/go(\/.*)$/.exec(path)?.[1] ?? null) : null;

/** Every link that opens the app comes through here first. Null: it stays where it is. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  const page = forPictures(path);
  if (page) {
    closeSheets();
    return page;
  }
  const to = fromOutside(path);
  if ("open" in to) {
    closeSheets();
    return to.open;
  }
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
