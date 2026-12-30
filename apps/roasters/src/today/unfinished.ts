import type { Href } from "expo-router";
import { paths } from "../paths";

type Found = readonly string[];
interface Unfinished {
  readonly says: string;
  readonly to: Href;
}
// Somebody was called away in the middle of a page (rule 19). The keys are those of `useTyped` on these pages.
const PAGES: readonly (readonly [RegExp, (found: Found) => Unfinished])[] = [
  [
    /^write\/([\w-]+)$/,
    ([, n = ""]) => ({ says: `A message about ${n} is not sent yet`, to: paths.write(n) }),
  ],
  [
    /^problem\/([\w-]+)$/,
    ([, id = ""]) => ({ says: "An answer to a question is not sent yet", to: paths.problem(id) }),
  ],
  [
    /^stopped\/([\w-]+)$/,
    ([, id = ""]) => ({ says: "A note about a stopped coffee is not saved yet", to: paths.stopped(id) }),
  ],
  [
    /^weigh\/([\d-]+)\/([\w-]+)\/(\d+)\//,
    ([, on = "", coffee = "", batch = "1"]) => ({
      says: `The weight of batch ${batch} is not saved yet`,
      to: paths.weigh(on, coffee, Number(batch)),
    }),
  ],
  [
    /^batch\/([\w-]+)\//,
    ([, id = ""]) => ({ says: "A change in the roast log is not saved yet", to: paths.batch(id) }),
  ],
  [
    /^details\/([\w-]+)$/,
    ([, id = ""]) => ({ says: "Changes to a coffee are not saved yet", to: paths.details(id) }),
  ],
  [/^price\/([\w-]+)/, ([, id = ""]) => ({ says: "A new price is not saved yet", to: paths.price(id) })],
  [/^days-off\//, () => ({ says: "Days off are not saved yet", to: paths.shopAt("days-off") })],
  [/^pause$/, () => ({ says: "Orders are not paused yet", to: paths.shopAt("pause") })],
  [/^pickup$/, () => ({ says: "The words about your pickup are not saved yet", to: paths.shopAt("pickup") })],
  [/^missing\//, () => ({ says: "The numbers of last week are not saved yet", to: paths.missing() })],
  [/^receipt\/([\w-]+)\//, ([, id = ""]) => ({ says: "A receipt is not saved yet", to: paths.receipt(id) })],
  [/^us$/, () => ({ says: "A question to us is not sent yet", to: paths.writeToUs })],
  [/^balance$/, () => ({ says: "What is in the bank is not saved yet", to: paths.ahead })],
];

/** The newest one that somebody can go on with. null: nothing waits. */
export function unfinishedOf(keys: readonly string[]): Unfinished | null {
  for (const key of keys)
    for (const [like, to] of PAGES) {
      const found = like.exec(key);
      if (found) return to(found);
    }
  return null;
}
