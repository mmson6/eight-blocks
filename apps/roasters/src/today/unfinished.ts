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
    // What went in stands there by itself, and is written anew when a scale shows other units.
    /^weigh\/([\d-]+)\/([\w-]+)\/(\d+)\/out$/,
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
  // Which size somebody looked at last is no new price.
  [/^price\/([\w-]+)$/, ([, id = ""]) => ({ says: "A new price is not saved yet", to: paths.price(id) })],
  [/^days-off\//, () => ({ says: "Days off are not saved yet", to: paths.shopAt("days-off") })],
  [/^pause$/, () => ({ says: "Orders are not paused yet", to: paths.shopAt("pause") })],
  [/^pause-again$/, () => ({ says: "Your break is not changed yet", to: paths.shopAt("pause") })],
  [/^pickup$/, () => ({ says: "The words about your pickup are not saved yet", to: paths.shopAt("pickup") })],
  [/^missing\//, () => ({ says: "The numbers of last week are not saved yet", to: paths.missing() })],
  [/^receipt\/([\w-]+)\//, ([, id = ""]) => ({ says: "A receipt is not saved yet", to: paths.receipt(id) })],
  [
    /^disagree\/([\w-]+)$/,
    ([, id = ""]) => ({ says: "What you see differently is not sent yet", to: paths.disagree(id) }),
  ],
  [
    /^cannot-make\/([\w-]+)$/,
    ([, n = ""]) => ({ says: `Nobody has been asked about ${n} yet`, to: paths.cannotMake(n) }),
  ],
  [
    /^cannot-roast\/([\w-]+)\/([\w-]+)$/,
    ([, on = "", coffee = ""]) => ({
      says: "A coffee is not taken out of the roast yet",
      to: paths.cannotRoast(on, coffee),
    }),
  ],
  [
    /^stop\/([\w-]+)\/([\d-]+)$/,
    ([, coffee = "", on = ""]) => ({ says: "A roast is not off sale yet", to: paths.stopBatch(coffee, on) }),
  ],
  [
    /^other-hours\/([\d-]+)$/,
    ([, day = ""]) => ({
      says: "A note for your customers is not saved yet",
      to: paths.otherHours(day, "note"),
    }),
  ],
  [
    /^parcel\/([\w-]+)$/,
    ([, n = ""]) => ({ says: "The number of a box for a café is not saved yet", to: paths.business(n) }),
  ],
  [/^new-coffee$/, () => ({ says: "A new coffee is not saved yet", to: paths.newCoffee })],
  [/^(arrived|came-in)$/, () => ({ says: "Green coffee that came in is not saved yet", to: paths.arrived })],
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
