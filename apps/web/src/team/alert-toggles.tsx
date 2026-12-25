"use client";

import { type AlertTopic, type AnswerOf, type getTeam, setAlerts } from "@hereabouts/contracts";
import { Rule, Stack, Toggle } from "@hereabouts/ui";
import { Fragment, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

export interface AlertChoice {
  readonly topic: AlertTopic;
  readonly name: string;
  readonly sub: string;
}

/** What this person hears about. A switch counts at once, and it is only theirs. */
export function AlertToggles({
  shop,
  alerts: first,
  choices,
}: {
  readonly shop: string;
  readonly alerts: AnswerOf<typeof getTeam>["alerts"];
  readonly choices: readonly AlertChoice[];
}) {
  const [alerts, setAll] = useState(first);
  const { wrong, run } = useCall();
  const change = (topic: AlertTopic, on: boolean) => {
    const before = alerts;
    const next = { ...alerts, [topic]: on };
    // One email for each order, or one a day: never both.
    if (on && topic === "new_order_each") next.new_orders_daily = false;
    if (on && topic === "new_orders_daily") next.new_order_each = false;
    setAll(next);
    void run(async () => {
      try {
        await askApi(setAlerts, { params: { shop }, body: { alerts: { [topic]: on } } });
      } catch (error) {
        setAll(before);
        throw error;
      }
    });
  };
  return (
    <>
      <Stack gap={2}>
        {choices.map((a, i) => (
          <Fragment key={a.topic}>
            {i > 0 ? <Rule /> : null}
            <Toggle
              label={a.name}
              sub={a.sub}
              on={alerts[a.topic] ?? false}
              onChange={(on) => change(a.topic, on)}
            />
          </Fragment>
        ))}
      </Stack>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
