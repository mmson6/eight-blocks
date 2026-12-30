import type { Answers } from "@eightblocks/phone/platform/answers";
import { remind } from "@eightblocks/phone/platform/notices";
import { now } from "@eightblocks/phone/platform/now";
import { isOneThatStays } from "@eightblocks/phone/platform/stays";
import { afterTap, NOTICE_BUTTONS, remindWhen } from "./notice-buttons";

/** What only puts a notice off, or away: "Remind me at 5:00 pm", "Not this time". Nobody has to see the app for it. */
export const noticeAnswers: Answers = {
  isOne: (t) => isOneThatStays(NOTICE_BUTTONS, t),
  give: async ({ opens, kind, title, body, button }) => {
    const then = afterTap({ opens, button });
    if (then && "remind" in then)
      await remind({ id: `again:${opens}`, title, body, at: remindWhen(then.remind, now()), opens, kind });
  },
};
