import { hangs } from "../kit/beside";
import { lookFor } from "../orders/looked-for";
import { type Shown, show } from "../orders/shown";
import { chooseDay } from "../roast/day";

/**
 * Whoever comes next finds the lists as always, and not what somebody else looked at: a name above the shelf, the list of what is done, a roast of
 * another day, and what hangs under the bar. Below its bell everything new would count as read.
 */
export function beginAnew(list: Shown = "shelf"): void {
  lookFor("");
  show(list);
  chooseDay(null);
  hangs.reset();
}
