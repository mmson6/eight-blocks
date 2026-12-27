"use client";

import {
  type AnswerOf,
  addExtraRoast,
  type getRoastDays,
  type RoastRhythm,
  saveRoastDay,
  stopRoastDay,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Field,
  Grid,
  Icon,
  Inline,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { plusDays } from "../work/line-words";
import { daysAround, nextOn, timesOfDay } from "./day-words";

type Days = AnswerOf<typeof getRoastDays>;

/** A weekday and a time under one name. */
function DayAndTime({
  label,
  days,
  day,
  time,
  onDay,
  onTime,
  anyTime,
  help,
}: {
  readonly label: string;
  readonly days: readonly { readonly value: string; readonly label: string }[];
  readonly day: string;
  /** Minutes after midnight. null: any time. */
  readonly time: number | null;
  readonly onDay: (value: string) => void;
  readonly onTime: (value: number | null) => void;
  readonly anyTime?: boolean;
  readonly help?: string;
}) {
  return (
    <fieldset className="plain-fieldset">
      <legend className="field__label">{label}</legend>
      <div className="day-time">
        <Select
          label={`${label}, day`}
          hideLabel
          value={day}
          onChange={(e) => onDay(e.target.value)}
          options={days}
        />
        <Select
          label={`${label}, time`}
          hideLabel
          value={time === null ? "" : String(time)}
          onChange={(e) => onTime(e.target.value === "" ? null : Number(e.target.value))}
          options={[...(anyTime ? [{ value: "", label: "Any time" }] : []), ...timesOfDay(time)]}
        />
      </div>
      {help ? <span className="field__help">{help}</span> : null}
    </fieldset>
  );
}

/** What a visitor of the page will read, while the owner still types. */
export const WhatCustomersSee = ({
  on,
  orderBy,
  pickupFrom,
  today,
  title = "What customers see",
}: {
  readonly on: string;
  readonly orderBy: string;
  readonly pickupFrom: string;
  readonly today: string;
  readonly title?: string;
}) => (
  <Panel>
    <Stack gap={8}>
      <Text strong tone="accent" size={14}>
        {title}
      </Text>
      <Text strong size={18}>
        Roasts {w.day(on, today)}
      </Text>
      <Text as="p" size={15}>
        Order by {orderBy}. Pickup from {pickupFrom}.
      </Text>
    </Stack>
  </Panel>
);

/**
 * One roast day of the week (Web 8.18), or one roast on a day of its own. Every field of the two is the same, only
 * the day itself is not.
 */
export function DayForm({
  shop,
  today,
  days,
  rhythm,
  weekday,
  once,
  startWith,
}: {
  readonly shop: string;
  readonly today: string;
  readonly days: Days;
  /** null: a new day. */
  readonly rhythm: RoastRhythm | null;
  readonly weekday: number;
  /** "One extra roast": a date instead of a weekday. */
  readonly once?: boolean;
  /** The times of another day, as a beginning. */
  readonly startWith: RoastRhythm | null;
}) {
  const router = useRouter();
  const like = rhythm ?? startWith;
  const [on, setOn] = useState(plusDays(today, 3));
  const day = once ? new Date(`${on || today}T00:00:00Z`).getUTCDay() : weekday;
  const [often, setOften] = useState(String(rhythm?.everyWeeks ?? 1));
  const [closesDay, setClosesDay] = useState(String(like?.closes.daysBefore ?? 1));
  const [closesAt, setClosesAt] = useState(like?.closes.at ?? 18 * 60);
  const afterDays = daysAround(day, 1);
  const open = afterDays.filter((d) => days.openOn.length === 0 || days.openOn.includes(d.weekday));
  const [pickDay, setPickDay] = useState(String(like?.pickup.daysAfter ?? 1));
  const pick = open.some((d) => d.value === pickDay) ? pickDay : (open[0]?.value ?? pickDay);
  const [pickAt, setPickAt] = useState(like?.pickup.at ?? 10 * 60);
  const [boxDay, setBoxDay] = useState(String(like?.boxes.daysAfter ?? 1));
  const [boxAt, setBoxAt] = useState(like?.boxes.at ?? null);
  const [most, setMost] = useState(rhythm?.maxBags?.toString() ?? "");
  // The first day of a shop is the day of all its coffees, until somebody says otherwise.
  const [ids, setIds] = useState<readonly string[]>(
    (rhythm?.coffees ?? (startWith || once ? [] : days.coffees)).map((c) => c.id),
  );
  const { busy, wrong, setWrong, run } = useCall();
  const [full, setFull] = useState<{ readonly on: string; readonly orders: number } | null>(null);
  const name = w.weekdayLong(weekday);

  const read = () => {
    const bags = most.trim() === "" ? null : Number(most);
    if (bags !== null && !(Number.isInteger(bags) && bags > 0)) return "The most bags is a number, or empty.";
    if (Number(closesDay) === 0 && Number(pick) === 0 && closesAt >= pickAt) {
      return "Orders have to close before pickup starts.";
    }
    return {
      closesDaysBefore: Number(closesDay),
      closesAt,
      pickupDaysAfter: Number(pick),
      pickupAt: pickAt,
      boxesDaysAfter: Number(boxDay),
      boxesAt: boxAt,
      maxBags: bags,
      coffees: [...ids],
    };
  };
  const save = () => {
    const body = read();
    if (typeof body === "string") return setWrong(body);
    if (once && ids.length === 0) return setWrong("Choose at least one coffee.");
    void run(
      async () => {
        if (once) {
          const { boxesDaysAfter: _days, boxesAt: _at, ...rest } = body;
          await askApi(addExtraRoast, { params: { shop }, body: { ...rest, on } });
          router.push(paths.shop(shop, "days"));
        } else {
          const { offPage, onSale } = await askApi(saveRoastDay, {
            params: { shop },
            body: { ...body, id: rhythm?.id, weekday, everyWeeks: Number(often) },
          });
          router.push(paths.shop(shop, "days", { off: offPage.join("; "), on: onSale.join("; ") }));
        }
        router.refresh();
      },
      (error) =>
        error.details.why === "there_already"
          ? once
            ? "You roast on that day already. Open it and add the coffee there."
            : "This day is there already."
          : error.details.why === "day_off"
            ? "You are closed on that day. Take it out of your days off first."
            : error.details.why === "is_over"
              ? "Orders for that roast would be closed already. Choose a later day."
              : null,
    );
  };
  const stop = () =>
    run(
      async () => {
        if (!rhythm) return;
        const { offPage } = await askApi(stopRoastDay, { params: { shop, id: rhythm.id } });
        router.push(paths.shop(shop, "days", { off: offPage.join("; ") }));
        router.refresh();
      },
      (error) => {
        if (error.details.why !== "has_orders") return null;
        setFull({ on: String(error.details.on), orders: Number(error.details.orders) });
        return " ";
      },
    );

  // The first date that these times still make possible.
  const next = (() => {
    if (once) return on;
    const first = nextOn(day, plusDays(today, Number(closesDay)));
    return first;
  })();
  const bags = Number(most);
  const { green } = days;
  const inBatches = (() => {
    if (!green || !Number.isInteger(bags) || bags <= 0) return "";
    const lb = bags * green.forABagLb;
    const batches = Math.ceil(lb / green.inABatchLb);
    return `${w.count(bags, "bag")} of 12 oz are about ${Math.round(lb)} lb of green, ${w.numberWord(batches)} ${batches === 1 ? "batch" : "batches"}. `;
  })();
  const helpWithBags = `${inBatches}When they are sold, orders go to the next ${once ? "roast" : name}.`;

  let warning: ReactNode = null;
  if (full) {
    warning = (
      <Text as="p" tone="error" role="alert">
        {w.day(full.on, today)} has {w.count(full.orders, "order")}.{" "}
        <Inline to={paths.shop(shop, `roasts/${full.on}/move`)}>Move that roast first</Inline>, then you can
        stop roasting on {name}s.
      </Text>
    );
  } else if (wrong.trim() !== "") warning = <Wrong>{wrong}</Wrong>;

  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          <WhatCustomersSee
            on={next}
            today={today}
            orderBy={`${w.day(plusDays(next, -Number(closesDay)), today)}, ${w.clock(closesAt)}`}
            pickupFrom={`${w.day(plusDays(next, Number(pick)), today)}, ${w.clock(pickAt)}`}
          />
          {rhythm?.next && rhythm.next.bags > 0 ? (
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Changes count from the next open roast</SmallTitle>
                <Muted as="p" size={16}>
                  {w.day(rhythm.next.on, today)} already has {w.count(rhythm.next.bags, "bag")}. Its times
                  stay as they are.
                </Muted>
              </Stack>
            </Panel>
          ) : null}
          {once ? null : (
            <ButtonLink look="second" small full to={paths.shop(shop, "days/extra")}>
              <Icon name="plus" size={18} />
              One extra roast
            </ButtonLink>
          )}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[1, 2]} gap={14} rowGap={18}>
          {once ? (
            <Field
              label="On which day"
              type="date"
              min={today}
              max={plusDays(today, 27)}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          ) : (
            <Select
              label="How often"
              value={often}
              onChange={(e) => setOften(e.target.value)}
              options={[
                { value: "1", label: "Every week" },
                { value: "2", label: "Every other week" },
              ]}
            />
          )}
          <DayAndTime
            label="Orders close"
            days={daysAround(day, -1)}
            day={closesDay}
            time={closesAt}
            onDay={setClosesDay}
            onTime={(t) => t !== null && setClosesAt(t)}
          />
          <DayAndTime
            label="Pickup from"
            days={open}
            day={pick}
            time={pickAt}
            onDay={setPickDay}
            onTime={(t) => t !== null && setPickAt(t)}
            help="Only days on which you are open."
          />
          {once ? null : (
            <DayAndTime
              label="Boxes leave"
              days={daysAround(day, 1)}
              day={boxDay}
              time={boxAt}
              onDay={setBoxDay}
              onTime={setBoxAt}
              anyTime
            />
          )}
        </Grid>
        <fieldset className="plain-fieldset">
          <legend className="title title--small">What you roast on this day</legend>
          {days.coffees.length === 0 ? (
            <Muted as="p">
              No coffee yet. <Inline to={paths.shop(shop, "coffees/new")}>Add the first one</Inline>.
            </Muted>
          ) : (
            <div className="checks">
              {days.coffees.map((c) => (
                <Check
                  key={c.id}
                  checked={ids.includes(c.id)}
                  onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))}
                >
                  {c.name}
                </Check>
              ))}
            </div>
          )}
        </fieldset>
        <Grid cols={[1, 2]} gap={14}>
          <Field
            label="Most bags for Eight Blocks"
            optional
            inputMode="numeric"
            value={most}
            onChange={(e) => setMost(e.target.value)}
            help={helpWithBags}
          />
        </Grid>
        {warning}
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={save}>
            {once ? "Add this roast" : "Save"}
          </Button>
          {rhythm ? (
            <Button look="danger" full="phone" busy={busy} onClick={stop}>
              Stop roasting on {name}s
            </Button>
          ) : null}
        </Row>
      </Stack>
    </Split>
  );
}
