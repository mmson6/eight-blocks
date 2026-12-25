"use client";

import { type EmailTopic, setEmailTopic } from "@hereabouts/contracts";
import { Toggle } from "@hereabouts/ui";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const TOPICS: readonly (readonly [EmailTopic, title: string, sub: string])[] = [
  [
    "roast_days",
    "Roast days",
    "On the last day to order, before a roaster you follow roasts. At most two a week from one roaster",
  ],
  ["new_coffee", "New coffee", "When a roaster you follow adds one"],
  ["openings", "Openings near you", "When a new roaster joins Hereabouts"],
  ["one_question", "One question", "A week after a coffee that is new to you: would you buy it again?"],
];

/** Each switch counts at once (Web 4.5). */
export function EmailTopics({ topics }: { readonly topics: Readonly<Record<EmailTopic, boolean>> }) {
  const [on, setOn] = useState(topics);
  const { wrong, run } = useCall();
  const turn = (topic: EmailTopic, to: boolean) => {
    setOn({ ...on, [topic]: to });
    void run(async () => {
      try {
        await askApi(setEmailTopic, { params: { topic }, body: { on: to } });
      } catch (error) {
        setOn((now) => ({ ...now, [topic]: !to }));
        throw error;
      }
    });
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
