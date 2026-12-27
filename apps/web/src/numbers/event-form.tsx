"use client";

import { type AnswerOf, deleteEvent, type PlannedEvent, saveEvent, tryEvent } from "@eightblocks/contracts";
import { Button, ButtonLink, Field, Grid, Note, Row, Segments, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { wholeOf } from "./typed";

type Again = PlannedEvent["again"];
type Effect = NonNullable<AnswerOf<typeof tryEvent>["effect"]>;

/** "May 4 and 6", "Apr 29 and May 4" */
const someDays = (days: readonly string[]): string =>
  w.list(
    days.map((d, i) => {
      const before = days[i - 1];
      return before && before.slice(0, 7) === d.slice(0, 7) ? w.dayNumber(d) : w.monthDay(d);
    }),
  );

/** What an event does to the roast, the green and the bank, in one sentence each. */
export function effectWords(e: Effect): string[] {
  const more = e.roastedLb >= 0;
  const amount = Math.abs(e.roastedLb);
  const pounds = Number.isInteger(amount) ? String(amount) : amount.toFixed(1);
  const green = `${Math.abs(e.greenLb)} lb of green`;
  return [
    `Roast ${pounds} lb ${more ? "more" : "less"}${e.roastOn.length > 0 ? `, on ${someDays(e.roastOn)}` : ""}.`,
    !more
      ? `That saves ${green}.`
      : !e.knowsGreen
        ? `That takes ${green}.`
        : e.short.length === 0
          ? `That takes ${green}, which you have.`
          : `That takes ${green}, and you have too little of ${w.list(e.short)}. The next order gets larger.`,
    ...(e.bankCents === null
      ? []
      : [
          `The bank is about ${w.roughly(Math.abs(e.bankCents))} ${e.bankCents >= 0 ? "better" : "lower"} by ${w.monthDay(e.bankBy)}.`,
        ]),
  ];
}

/** Something only the shop knows: a market, a holiday trip, a new café (Web 16.3). */
export function EventForm({
  shop,
  today,
  event,
  coffees,
  back,
}: {
  readonly shop: string;
  readonly today: string;
  readonly event: PlannedEvent | null;
  readonly coffees: readonly { readonly id: string; readonly name: string }[];
  readonly back: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(event?.name ?? "");
  const [from, setFrom] = useState(event?.from ?? "");
  const [until, setUntil] = useState(event?.until && event.until !== event.from ? event.until : "");
  const [again, setAgain] = useState<Again>(event?.again ?? "once");
  const [way, setWay] = useState<"more" | "fewer">((event?.extraBags ?? 1) < 0 ? "fewer" : "more");
  const [bags, setBags] = useState(event ? String(Math.abs(event.extraBags)) : "");
  const [coffeeId, setCoffeeId] = useState(event?.coffeeId ?? "");
  const [effect, setEffect] = useState<Effect | null>(null);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();

  const number = wholeOf(bags);
  const nameWrong = name.trim() === "" ? "Give it a name." : null;
  const fromWrong =
    from === "" ? "Choose a day." : again === "once" && from < today ? "This day has passed." : null;
  const untilWrong = until !== "" && until < from ? "This is before the first day." : null;
  const bagsWrong = number === null || number < 1 ? "Type a number of bags." : null;
  const plan = {
    from,
    until: until === "" ? null : until,
    again,
    extraBags: (number ?? 0) * (way === "fewer" ? -1 : 1),
    coffeeId: coffeeId === "" ? null : coffeeId,
  };
  const ready = !fromWrong && !untilWrong && !bagsWrong;
  const key = JSON.stringify(plan);

  // What it changes stands there before anything is saved.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` holds the whole plan
  useEffect(() => {
    if (!ready) {
      setEffect(null);
      return;
    }
    let here = true;
    const wait = setTimeout(() => {
      askApi(tryEvent, { params: { shop }, body: plan }).then(
        (a) => {
          if (here) setEffect(a.effect);
        },
        () => {
          if (here) setEffect(null);
        },
      );
    }, 400);
    return () => {
      here = false;
      clearTimeout(wait);
    };
  }, [key, ready, shop]);

  const done = () => {
    router.push(back);
    router.refresh();
  };
  const weekday = from ? w.weekdayName(from) : "week";
  return (
    <form
      style={{ maxWidth: 600 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (nameWrong || !ready) return;
        void run(async () => {
          await askApi(saveEvent, {
            params: { shop },
            body: { id: event?.id ?? null, name: name.trim(), ...plan },
          });
          done();
        });
      }}
    >
      <Stack gap={18}>
        <Field
          label="Name"
          maxLength={80}
          placeholder="Farmers market"
          value={name}
          onChange={(e) => setName(e.target.value)}
          wrong={tried ? nameWrong : null}
        />
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="When"
            type="date"
            min={again === "once" ? today : undefined}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            wrong={tried ? fromWrong : null}
          />
          <Select
            label="Again"
            value={again}
            onChange={(e) => setAgain(e.target.value as Again)}
            options={[
              { value: "once", label: "Once" },
              { value: "every_week", label: `Every ${weekday}` },
              { value: "every_month", label: "Every month" },
              { value: "every_year", label: "Every year" },
            ]}
          />
        </Grid>
        {again === "every_year" ? null : (
          <Field
            label={again === "once" ? "Last day, if it takes several" : "Until"}
            type="date"
            optional
            min={from || today}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            wrong={tried ? untilWrong : null}
          />
        )}
        <Segments
          label="More or fewer bags than usual"
          value={way}
          onChange={setWay}
          options={[
            { value: "more", label: "More bags than usual" },
            { value: "fewer", label: "Fewer" },
          ]}
        />
        <Grid cols={2} gap={14}>
          <Field
            label={again === "once" ? "How many bags" : "How many bags each time"}
            inputMode="numeric"
            value={bags}
            onChange={(e) => setBags(e.target.value)}
            wrong={tried ? bagsWrong : null}
          />
          <Select
            label="Which coffee"
            value={coffeeId}
            onChange={(e) => setCoffeeId(e.target.value)}
            options={[
              { value: "", label: "The usual mix" },
              ...coffees.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </Grid>
        {effect ? (
          <Note icon="chart" title="What this changes" live>
            <span>{effectWords(effect).join(" ")}</span>
          </Note>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
          {event ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(deleteEvent, { params: { shop, id: event.id } });
                  done();
                })
              }
            >
              Take it out
            </Button>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}
