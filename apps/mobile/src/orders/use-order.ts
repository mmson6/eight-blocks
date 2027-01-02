import { answerChoice, getOrder, home, listOrders, type Order, whoAmI } from "@eightblocks/contracts";
import { bagOf } from "@eightblocks/core/live";
import { type ApiError, ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { feel } from "@eightblocks/phone/platform/feel";
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";

/** One order. It stays on the phone, because at a counter in a basement there is no signal. While it is open, it looks again by itself. */
export const useOrder = (number: string, every = 30) =>
  useAsk(getOrder, { params: { number } }, { keep: true, every, fresh: 10, when: number !== "" });

/**
 * At the counter: as soon as they have pressed their button, this page closes, and the order below it says the rest. The code lies over the
 * name, and only the page in front can close. So first the code goes, and then the name.
 */
export function useOrderAtCounter(number: string, close: () => void) {
  const page = useOrder(number, 8);
  // They have it, or nobody has to come for it anymore.
  const isDone = page.data && ["with_them", "gone"].includes(bagOf(page.data.state));
  const isInFront = useIsFocused();
  const before = useRef(isDone);
  const isOver = useRef(false);
  const closeNow = useRef(close);
  useEffect(() => {
    closeNow.current = close;
  });
  useEffect(() => {
    if (before.current === false && isDone) {
      isOver.current = true;
      if (isInFront) feel.done();
    }
    before.current = isDone;
    if (!isOver.current || !isInFront) return;
    isOver.current = false;
    closeNow.current();
  }, [isDone, isInFront]);
  return page;
}

/** Something about an order changed. */
export const renewOrders = (): Promise<unknown> => renew(getOrder, listOrders, home, whoAmI);

type Option = NonNullable<Order["choice"]>["options"][number];
export const answerIsLate = (error: ApiError): string | null =>
  error.code === "too_late" || error.code === "changed_meanwhile"
    ? "The time for this answer is over. The page shows how it goes on."
    : null;

/** What somebody wants after something went another way. */
export function useAnswer(number: string) {
  const press = usePress();
  const answer = (option: Option): Promise<boolean> =>
    press.run(
      async (key) => {
        await ask(answerChoice, { params: { number }, body: { option } }, { key });
        feel.done();
        await renewOrders();
      },
      (error) => {
        if (answerIsLate(error)) void renewOrders();
        return answerIsLate(error);
      },
    );
  return { ...press, answer };
}
