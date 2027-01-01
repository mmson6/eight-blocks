import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import * as card from "../apps/mobile/src/orders/brief";
import * as app from "../apps/mobile/src/orders/star";
import * as web from "../apps/web/src/orders/order-words";
import { Order, OrderBrief } from "../packages/contracts/src/index";
import { differences, madeUp } from "./made-up";

const before = (file: string) =>
  import(
    path.join(os.tmpdir(), "said", path.basename(path.resolve(import.meta.dirname, "..")), "code", file)
  );

/** Each answer that is not the same, with the number of the order that brings it out. */
function same<T>(
  name: string,
  make: (seed: number) => T,
  was: (thing: T) => unknown,
  is: (thing: T) => unknown,
) {
  test(name, { timeout: 600_000 }, () => {
    const { answers, found } = differences({ make, before: was, after: is });
    expect(found.slice(0, 20).join("\n\n"), `${found.length} of ${answers} answers are not the same`).toBe(
      "",
    );
  });
}

const webBefore = await before("apps/web/src/orders/order-words.ts");
const appBefore = await before("apps/mobile/src/orders/star.ts");
const cardBefore = await before("apps/mobile/src/orders/brief.ts");
const order = (n: number) => madeUp(Order, n);
const brief = (n: number) => madeUp(OrderBrief, n);

same("an order on its page, website", order, webBefore.starOf, web.starOf);
same("an order in the list, website", brief, webBefore.pillOf, web.pillOf);
same("an order on its page, app", order, appBefore.starOf, (o) => app.starOf(o));
same("an order in the list, app", brief, cardBefore.cardOfOrder, card.cardOfOrder);
