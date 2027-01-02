"use client";

import { type EmailTopic, setEmailTopic } from "@eightblocks/contracts";
import { ASK_AFTER_DAYS, TELL_BEFORE_EACH } from "@eightblocks/core/live";
import { Toggle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useAtOnce, Wrong } from "../browser/use-call";

const TOPICS: readonly (readonly [EmailTopic, title: string, sub: string])[] = [
  [
    "roast_days",
    "Roast days",
    `On the last day to order, before a roaster you follow roasts. At most ${w.numberWord(TELL_BEFORE_EACH)} a week from one roaster`,
  ],
  ["new_coffee", "New coffee", "When a roaster you follow adds one"],
  ["openings", "Openings near you", "When a new roaster joins Eight Blocks"],
  [
    "one_question",
    "One question",
    `${w.sentence(w.span(ASK_AFTER_DAYS))} after a coffee that is new to you: would you buy it again?`,
  ],
];

/** Each switch counts at once (Web 4.5). */
export function EmailTopics({ topics }: { readonly topics: Readonly<Record<EmailTopic, boolean>> }) {
  const [on, setOn] = useState(topics);
  const { wrong, save } = useAtOnce();
  const turn = (topic: EmailTopic, to: boolean) => {
    const show = (is: boolean) => setOn((now) => ({ ...now, [topic]: is }));
    show(to);
    save(
      async () => {
        await askApi(setEmailTopic, { params: { topic }, body: { on: to } });
      },
      () => show(!to),
    );
  };
  return (
    <div className="stack lined-toggles">
      {TOPICS.map(([topic, title, sub]) => (
        <Toggle key={topic} label={title} sub={sub} on={on[topic]} onChange={(to) => turn(topic, to)} />
      ))}
      <Wrong>{wrong}</Wrong>
    </div>
  );
}
