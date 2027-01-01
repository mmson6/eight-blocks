"use client";

import {
  type AnswerOf,
  type getPhoneAlerts,
  setPhoneAlerts,
  setVacation,
  type TeamTopic,
} from "@eightblocks/contracts";
import { Button, Field, Lined, Muted, Row, Rule, SmallTitle, Stack, Text, Toggle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { Fragment, useState } from "react";
import { askApi } from "../browser/api";
import { useAtOnce, useCall, Wrong } from "../browser/use-call";

type Alerts = AnswerOf<typeof getPhoneAlerts>;

/** The second switch of the alerts: what comes to the phone with our app for roasteries (roasters 8.7). */
export function PhoneAlerts({
  shop,
  today,
  shopHours,
  alerts: first,
}: {
  readonly shop: string;
  readonly today: string;
  /** So long a question to the shop waits for an answer. */
  readonly shopHours: number;
  readonly alerts: Alerts;
}) {
  const [on, setOn] = useState<ReadonlyMap<TeamTopic, boolean>>(
    new Map(first.alerts.map((a) => [a.topic, a.on])),
  );
  const { wrong, save } = useAtOnce();
  const change = (topic: TeamTopic, yes: boolean) => {
    const put = (value: boolean) => setOn((now) => new Map(now).set(topic, value));
    put(yes);
    save(
      async () => {
        await askApi(setPhoneAlerts, { params: { shop }, body: { [topic]: yes } });
      },
      () => put(!yes),
    );
  };
  return (
    <Lined as="section">
      <Stack gap={12}>
        <SmallTitle as="h2">On your phone</SmallTitle>
        <Muted size={14}>
          With “Eight Blocks for Roasters” on it. From 9:00 pm to 6:00 am it stays quiet, except for somebody
          at the counter, a bag to set aside, and a coffee that nobody should drink.
        </Muted>
        <Stack gap={2}>
          {first.alerts.map(({ topic }, i) => {
            const sub = w.topicSub(topic, first.hasTablet);
            return (
              <Fragment key={topic}>
                {i > 0 ? <Rule /> : null}
                <Toggle
                  label={w.TEAM_TOPICS[topic].name}
                  {...(sub ? { sub } : {})}
                  on={on.get(topic) ?? false}
                  onChange={(yes) => change(topic, yes)}
                />
              </Fragment>
            );
          })}
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Rule />
        <Vacation
          today={today}
          shopHours={shopHours}
          until={first.vacationUntil}
          alone={!first.someoneElseCanAnswer}
        />
      </Stack>
    </Lined>
  );
}

function Vacation({
  today,
  shopHours,
  until: first,
  alone,
}: {
  readonly today: string;
  readonly shopHours: number;
  readonly until: string | null;
  /** Nobody else could answer our questions then. */
  readonly alone: boolean;
}) {
  const [until, setUntil] = useState(first);
  const [day, setDay] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const save = (value: string | null) =>
    run(async () => {
      await askApi(setVacation, { body: { until: value } });
      setUntil(value);
    });
  if (until && until >= today)
    return (
      <Stack gap={10}>
        <Text as="p">Your phone is quiet until {w.longDay(until)}.</Text>
        <div>
          <Button look="second" small busy={busy} onClick={() => save(null)}>
            I am back
          </Button>
        </div>
        <Wrong>{wrong}</Wrong>
      </Stack>
    );
  return (
    <Stack gap={10}>
      <Row gap={10} align="end" wrap>
        <Field
          label="On vacation? Quiet until"
          type="date"
          min={w.plusDays(today, 1)}
          max={w.plusDays(today, 120)}
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setWrong("");
          }}
        />
        <Button
          look="second"
          busy={busy}
          onClick={() => (day ? void save(day) : setWrong("Choose the day on which you are back."))}
        >
          Save
        </Button>
      </Row>
      {alone ? (
        <Muted size={14}>
          Nobody else on your team can answer our questions. After {shopHours} hours without an answer we
          believe the customer, so tell somebody, or invite them.
        </Muted>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}
