import { answerHere, answerItsMe, askLater, setOffToday } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import type { Answers } from "@eightblocks/phone/platform/answers";
import type { Tapped } from "@eightblocks/phone/platform/notices.types";
import { isOneThatStays } from "@eightblocks/phone/platform/stays";
import { shopIn } from "../links";
import { keepLater } from "../today/later";
import { NOTICE_BUTTONS } from "./notice-buttons";

/** "Yes, it is me" or "No", for the tablet that asks (8.15). */
export const answerTheTablet = ({ data, button }: Tapped): Promise<unknown> =>
  ask(answerItsMe, { params: { id: data.ask ?? "" }, body: { isMe: button === "yes" } });

/** What counts from a locked phone. No page is there then (packages/phone/platform/answers.ts). */
export const noticeAnswers: Answers = {
  isOne: (t) => isOneThatStays(NOTICE_BUTTONS, t),
  give: async (t) => {
    const shop = shopIn(t.opens);
    if (!shop) throw new Error(`No shop stands in ${t.opens}`);
    switch (t.button) {
      case "one_minute":
      case "opens_soon":
        await ask(answerHere, {
          params: { shop, id: t.data.arrival ?? "" },
          body: { answer: t.button },
        });
        return;
      case "off_today":
        await ask(setOffToday, { params: { shop }, body: { off: true } });
        return;
      case "later": {
        const roastOn = t.data.on ?? "";
        const { askAt } = await ask(askLater, { params: { shop }, body: { roastOn } });
        keepLater({ roastOn, askAt });
        return;
      }
      default:
        await answerTheTablet(t);
    }
  },
};
