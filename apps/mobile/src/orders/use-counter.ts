import { type Here, lookAtHere, type Order, sayGotIt, sayHere, undoGotIt } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { know, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { useGo } from "@eightblocks/phone/kit/go";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useCallback, useState } from "react";
import { milesFrom } from "../area/find";
import { paths } from "../paths";
import { renewOrders } from "./use-order";

// "I am here" (App C.2 to C.12). The phone never says more than is true: without a signal nobody knows whether it still rings there.

/** So often it asks while somebody waits, and so often on the page of an order that nobody has rung for. */
const [AT_THE_COUNTER, OTHERWISE] = [4, 30];
/** So long an answer counts without another one. Then it is "Say your name". */
const COUNTS = 60_000;

/** Whether an order can be picked up over the counter right now. */
export const waitsThere = (o: Order): boolean => ["ready", "still_there"].includes(placeOf(o.state).is);
/** A ready bag that was bought a moment ago. Nobody has set it aside yet, and whoever stands in the shop already can have it all the same. */
const isJustBought = (o: Order): boolean =>
  o.get === "pickup" && placeOf(o.state).is === "from_the_shelf" && !o.choice;
/** "I am here" rings for it, if they come themselves. A friend has the button on a page of their own (App C.8). */
export const mayRingFor = (o: Order): boolean => (waitsThere(o) || isJustBought(o)) && !o.friend && !o.isTest;

/**
 * What the shop knows of them. undefined: nothing has come yet. null: there is no signal. `unheard`: at that moment they have pressed, and
 * nobody has heard it. An older answer says nothing about it.
 */
export function useAtCounter(
  number: string,
  on = true,
  isAtTheCounter = false,
  unheard = 0,
): Here | null | undefined {
  const q = useAsk(
    lookAtHere,
    { params: { number } },
    {
      when: on && number !== "",
      fresh: 0,
      every: (last) => (isAtTheCounter || (last && last.state !== "quiet") ? AT_THE_COUNTER : OTHERWISE),
    },
  );
  const failed = q.errorUpdateCount > 0;
  // Also while it asks once more: "One moment" and "Say your name" would take turns every few seconds.
  if (q.data === undefined) return failed ? null : undefined;
  // Each call that fails draws the page anew, so an old answer goes away by itself.
  const isOut = failed && (q.isError || q.fetchStatus === "paused");
  const isOld = q.dataUpdatedAt < unheard || (isOut && Date.now() - q.dataUpdatedAt > COUNTS);
  return isOld ? null : q.data;
}

/** What somebody can say at the counter. */
export function useSayHere(number: string) {
  const { run, ...press } = usePress();
  const [unheard, setUnheard] = useState(0);
  const params = { number };
  const say = useCallback(
    (what: "counter" | "not_found" | "not_yet") =>
      run(
        async () => {
          know(
            lookAtHere,
            { params: { number } },
            await ask(sayHere, { params: { number }, body: { what } }),
          );
          if (what !== "not_yet") feel.done();
        },
        (error) => {
          // Somebody has handed it over meanwhile, and the page of the order says so.
          if (error.code === "too_late") void renewOrders();
          // Without a signal the page says "Say your name", and that is all there is to do.
          if (error.code === "no_answer") setUnheard(Date.now());
          return error.code === "no_answer" || error.code === "too_late" ? "" : null;
        },
      ),
    [run, number],
  );
  const take = () =>
    run(async () => {
      await ask(sayGotIt, { params });
      feel.done();
      await renewOrders();
    });
  const giveBack = () =>
    run(async () => {
      await ask(undoGotIt, { params });
      await renewOrders();
    });
  return { ...press, unheard, say, take, giveBack };
}

/** A few blocks. A phone does not know its place better than that inside a house. */
const FAR = 0.3;
/** Asked once for each order. Whoever says yes is not asked again. */
const said = new Set<string>();

/**
 * The button "I am here": its page opens at once, and rings by itself. If the phone may know where it is, and that is far away, it asks
 * first. Nothing about the place leaves the phone.
 */
export function useImHere(): (o: Pick<Order, "number" | "shop">) => Promise<void> {
  const go = useGo();
  return useCallback(
    async (o) => {
      const ring = () => go(paths.counter(o.number, true));
      const miles = said.has(o.number) || !o.shop.at ? null : await milesFrom(o.shop.at);
      if (miles === null || miles < FAR) return ring();
      askUser({
        title: `Are you at ${w.shortShop(o.shop.name)} already?`,
        text: "It rings there right away.",
        buttons: [
          { name: "Not yet", kind: "cancel" },
          {
            name: "Yes, I am here",
            run: () => {
              said.add(o.number);
              ring();
            },
          },
        ],
      });
    },
    [go],
  );
}
