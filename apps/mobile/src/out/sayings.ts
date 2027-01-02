import type { Order } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { type CardSays, CHOOSE, pickupTurns, type Turn } from "./turns";

/** "Yes. Blue Door is open until 3:00 pm." What Siri says to "Is my coffee ready?", in advance for the next two weeks. */
export function sayings(orders: readonly Order[], now: Date, isIn: boolean): Turn<string>[] {
  if (!isIn) return [{ from: now.getTime(), says: "Please open Eight Blocks once and sign in." }];
  return pickupTurns(orders, [], now, isIn).map(({ from, says }) => ({ from, says: spoken(says) }));
}

const spoken = (s: CardSays): string => {
  if (s.steps === null)
    return s.opens === "/orders" ? "Please open the app once." : "You have no order right now.";
  const line = s.line.endsWith(".") ? s.line : `${s.line}.`;
  if (s.title.startsWith("Ready at "))
    return `Yes. It is ready at ${s.title.slice("Ready at ".length)}. ${line}`;
  if (s.title === CHOOSE)
    return `Not yet. There is a question ${s.line.charAt(0).toLowerCase()}${line.slice(1)} Please open the app and choose.`;
  if (s.title === "Wait for our notice")
    return "It should be ready about now. We tell you as soon as we know.";
  return `Not yet. ${s.title}. ${w.sentence(line)}`;
};
