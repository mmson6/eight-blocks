"use client";

import { countDayAgain, excuseDay, type OurQuality } from "@eightblocks/contracts";
import { Button, Choices, Field, Line, Lines, P, Section, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { AskWhy } from "./ask-why";

type Why = OurQuality["excused"][number]["why"];
const WHY: Readonly<Record<Why, string>> = { storm: "A storm", outage: "Our own servers were down" };

/** Days no shop of a city answers for (Web 10.24, 13.3). */
export function ExcusedDays({
  days,
  cities,
  today,
}: {
  readonly days: OurQuality["excused"];
  readonly cities: OurQuality["cities"];
  readonly today: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const { busy, wrong, run } = useCall();
  const [pressed, setPressed] = useState("");
  const nameOf = (slug: string) => cities.find((c) => c.slug === slug)?.name ?? slug;
  return (
    <Section
      title="Days no shop answers for"
      sub="A storm, or our own servers were down. What was promised for such a day is in no scorecard of the city."
    >
      <Stack gap={16}>
        {days.length > 0 ? (
          <Lines label="Days no shop answers for">
            {days.map((d) => {
              const key = `${d.city} ${d.day}`;
              return (
                <Line key={key} title={w.day(d.day, today)} sub={`${WHY[d.why]}, ${nameOf(d.city)}`}>
                  <Button
                    look="second"
                    small
                    aria-label={`Count it again: ${w.day(d.day, today)}`}
                    busy={busy && pressed === key}
                    onClick={() => {
                      setPressed(key);
                      void run(async () => {
                        await askApi(countDayAgain, { params: { city: d.city, day: d.day } });
                        router.refresh();
                      });
                    }}
                  >
                    Count it again
                  </Button>
                </Line>
              );
            })}
          </Lines>
        ) : (
          <P>None in the last 90 days.</P>
        )}
        <Wrong>{wrong}</Wrong>
        <div>
          <Button look="second" small onClick={() => setAdding(true)}>
            Leave a day out
          </Button>
        </div>
      </Stack>
      {adding ? <LeaveOut cities={cities} today={today} onClose={() => setAdding(false)} /> : null}
    </Section>
  );
}

function LeaveOut({
  cities,
  today,
  onClose,
}: {
  readonly cities: OurQuality["cities"];
  readonly today: string;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [city, setCity] = useState(cities[0]?.slug ?? "");
  const [day, setDay] = useState(today);
  const [why, setWhy] = useState<Why>("storm");
  return (
    <AskWhy
      title="Leave a day out"
      text="Late and cancelled orders of this day count for no shop of the city. The scorecards change tonight."
      button="Leave it out"
      onClose={onClose}
      check={() => (day ? null : "Pick the day.")}
      send={async (because) => {
        await askApi(excuseDay, { params: { city, day }, body: { why, because } });
        router.refresh();
      }}
      says={(error) => (error.details.field === "day" ? "A day of the last 90, or of the next 7." : null)}
    >
      {cities.length > 1 ? (
        <Select
          label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          options={cities.map((c) => ({ value: c.slug, label: c.name }))}
        />
      ) : null}
      <Field label="Day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      <Choices
        name="why"
        legend="What happened"
        value={why}
        onChange={(v) => setWhy(v as Why)}
        options={(["storm", "outage"] as const).map((v) => ({ value: v, title: WHY[v] }))}
      />
    </AskWhy>
  );
}
