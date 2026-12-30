import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { serverNow } from "../shop/pulse";

/** "Later tonight": we ask again then. Until that hour the card says so, and stays quiet. */
interface Later {
  readonly roastOn: string;
  readonly askAt: string;
}
export const keepLater = (later: Later): void => keep("later_tonight", later);
export const askedLater = (roastOn: string): string | null => {
  const kept = keptValue<Later>("later_tonight");
  return kept && kept.roastOn === roastOn && Date.parse(kept.askAt) > serverNow() ? kept.askAt : null;
};
