import os from "node:os";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { OrderFacts } from "../packages/core/src/orders/order-now";
import { differences } from "./made-up";

// The code of before and the code of now, asked the same.

/** A file of the code of before: the second folder of `pnpm said`. */
export const before = (file: string) =>
  import(
    path.join(os.tmpdir(), "said", path.basename(path.resolve(import.meta.dirname, "..")), "code", file)
  );
/** The same thing, as the server sent it then and as it sends it now. */
export type Both<T> = { readonly before: T; readonly after: T };

/** Each answer that is not the same, with the number that brings it out. `but`: where it is meant to differ, and why. */
export function same<T>(
  name: string,
  make: (seed: number) => Both<T>,
  then: (thing: T) => unknown,
  now: (thing: T) => unknown,
  but: readonly (readonly [why: string, when: (thing: T) => boolean])[] = [],
) {
  test(name, { timeout: 600_000 }, () => {
    const seen = new Map<string, number>();
    const { answers, stops, found } = differences({
      make,
      before: (x) => then(x.before),
      after: (x) => {
        const why = but.find(([, when]) => when(x.after));
        if (!why) return now(x.after);
        seen.set(why[0], (seen.get(why[0]) ?? 0) + 1);
        now(x.after);
        return then(x.before);
      },
    });
    for (const [why, n] of seen) console.error(`${name}: ${n} times not compared. ${why}`);
    // Two that only stop say the same, too.
    expect(stops, `${stops} of ${answers} answers are only a stop`).toBeLessThan(answers / 10);
    expect(found.slice(0, 12).join("\n\n"), `${found.length} of ${answers} answers are not the same`).toBe(
      "",
    );
  });
}

export const TODAY = "2027-04-22";
/** An order about which nothing is known but this. */
export const facts = (
  o: Partial<OrderFacts<string>> & Pick<OrderFacts<string>, "status" | "get">,
): OrderFacts<string> => ({
  today: TODAY,
  isOpen: o.status === "placed",
  waitsForAddress: false,
  roastOn: null,
  late: "on_time",
  chooseFrom: null,
  newTime: null,
  holdUntil: null,
  keptUntil: TODAY,
  shippedAt: null,
  gotItAt: null,
  arrives: null,
  lateDays: 3,
  box: null,
  wantsBack: null,
  instead: null,
  newBags: 1,
  isAllStopped: false,
  isStopOpen: false,
  isUnsafe: false,
  neverCame: false,
  choice: null,
  ...o,
});

/** What stands on a page, with its links, and without its look. */
export const text = (page: ReactElement): string =>
  renderToStaticMarkup(page)
    .replace(/ (class|style|id|for|aria-[a-z]+|data-[a-z]+)="[^"]*"/g, "")
    .replace(/<svg.*?<\/svg>/g, "");
