import { OPENS_IN_MINUTES } from "@eightblocks/core/live";
import type { NoticeButton, NoticeTopic } from "@eightblocks/phone/platform/notices.types";
import { TEAM_TOPICS } from "@eightblocks/words";

// The buttons under a notice of the team (roasters 9.1 to 9.3), by the name of the message in docs/JOBS_AND_MESSAGES.md. What customers hear at
// once opens the app, because there it can be taken back. The rest counts from a locked phone.

export const NOTICE_BUTTONS: Readonly<Record<string, readonly NoticeButton[]>> = {
  here: [
    { id: "hand_over", title: "Hand over" },
    { id: "one_minute", title: "One minute", stays: "yes" },
    { id: "off_today", title: "Off today", stays: "yes" },
  ],
  closed_door: [
    { id: "opens_soon", title: `We open in ${OPENS_IN_MINUTES} minutes`, stays: "yes" },
    { id: "closed_today", title: "Closed today" },
  ],
  did_you_roast: [
    { id: "all_roasted", title: "All roasted" },
    { id: "only_some", title: "Only some" },
    { id: "later", title: "Later tonight", stays: "yes" },
  ],
  are_they_ready: [{ id: "all_ready", title: "Yes, all of them" }],
  its_me: [
    { id: "yes", title: "Yes, it is me", stays: "unlocked" },
    { id: "no", title: "No", stays: "yes" },
  ],
};

/** On Android each of these is a line in the settings of the phone. Which one a notice belongs to is said in packages/adapters/src/services/push.ts. */
export const NOTICE_TOPICS: readonly NoticeTopic[] = [
  { id: "ring", name: "Somebody waits for you", how: "loud", sound: "ring.wav" },
  { id: "safety", name: "What cannot wait", how: "loud" },
  { id: "always", name: "What the shop has to know", how: "plain" },
  ...Object.entries(TEAM_TOPICS).map(([id, { name }]) => ({ id, name, how: "plain" as const })),
  { id: "quiet", name: "Only in the list, without a sound", how: "quiet" },
];
