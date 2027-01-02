import type { BagWish } from "@eightblocks/contracts";
import { useGo } from "@eightblocks/phone/kit/go";
import { feel } from "@eightblocks/phone/platform/feel";
import { changeBag, withLine } from "../bag/bag";
import { paths } from "../paths";

/** The same coffees go into the bag, and the bag opens. */
export function useBuyAgain() {
  const go = useGo();
  return (again: readonly BagWish[]) => {
    changeBag((bag) => again.reduce((now, line) => withLine(now, line), bag));
    feel.done();
    go(paths.bag);
  };
}
