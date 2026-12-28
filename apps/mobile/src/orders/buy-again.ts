import type { BagWish } from "@eightblocks/contracts";
import { changeBag, withLine } from "../bag/bag";
import { useGo } from "../kit/go";
import { paths } from "../paths";
import { feel } from "../platform/feel";

/** The same coffees go into the bag, and the bag opens. */
export function useBuyAgain() {
  const go = useGo();
  return (again: readonly BagWish[]) => {
    changeBag((bag) => again.reduce((now, line) => withLine(now, line), bag));
    feel.done();
    go(paths.bag);
  };
}
