import { getPlace, type OpenWindow, savePlace } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Num, Step } from "../kit/parts";
import { paths } from "../paths";
import { askPulse } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { type DayHours, hoursFrom, startOf } from "./hour-rules";

const HALF_HOUR = 30;

/** When the shop is open on these days. Each of them can be taken out, or another one in (8.4). */
export function HoursSheet() {
  const { days = "" } = useLocalSearchParams<{ days: string }>();
  const { shop } = useShop();
  const of = useAsk(getPlace, { params: { shop } }, { keep: true });
  if (!of.data)
    return (
      <Sheet title="Hours">
        <StillComing of={[of]} />
      </Sheet>
    );
  const first = days
    .split(",")
    .map(Number)
    .filter((d) => w.WEEK_DAYS.includes(d));
  return <Edit all={of.data.hours} first={first} />;
}

function Edit({ all, first }: { readonly all: readonly OpenWindow[]; readonly first: readonly number[] }) {
  const { shop } = useShop();
  const { c } = useLook();
  const back = useBack(paths.shopAt("pickup"));
  const { busy, wrong, run } = usePress();
  const [days, setDays] = useState<readonly number[]>(first);
  const [h, setH] = useState<DayHours>(() => startOf(all, first[0] ?? 1));
  const save = () =>
    run(
      async () => {
        await ask(savePlace, { params: { shop }, body: { hours: hoursFrom(all, days, h) } });
        await Promise.all([renew(getPlace), renewWork(), askPulse(shop)]);
        feel.done();
        say("Saved. Your page has it now.");
        back();
      },
      (error) =>
        error.details.why === "none" ? "Pickup needs at least one day on which you are open." : null,
    );
  const names = w.WEEK_DAYS.filter((d) => days.includes(d));
  const theseDays = names.length === 1 ? "Open on this day" : "Open on these days";
  const step = (name: string, at: number, set: (minutes: number) => void, least: number, most: number) => {
    const [time = "", half = ""] = w.clock(at % 1440).split(" ");
    const by = (n: number) => {
      feel.tick();
      set(Math.min(most, Math.max(least, at + n)));
    };
    return (
      <Box row at="end" gap={8}>
        <Box flex gap={0}>
          <T k="small" tone="soft">
            {name}
          </T>
          <Box row at="end" gap={6}>
            <Num size={44}>{time}</Num>
            <T w={500} style={{ paddingBottom: 6 }}>
              {half}
            </T>
          </Box>
        </Box>
        <Step
          sign="minus"
          label={`${name} half an hour earlier`}
          size={50}
          off={at <= least}
          onPress={() => by(-HALF_HOUR)}
        />
        <Step
          sign="plus"
          label={`${name} half an hour later`}
          size={50}
          off={at >= most}
          onPress={() => by(HALF_HOUR)}
        />
      </Box>
    );
  };
  return (
    <Sheet
      title="Hours"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={days.length === 0} onPress={() => void save()}>
            {names.length === 1
              ? `Save for ${w.weekdayLong(names[0] ?? 0)}`
              : `Save for ${w.numberWord(names.length)} days`}
          </Button>
        </>
      }
    >
      <Box row gap={6} role="group" aria-label="On these days">
        {w.WEEK_DAYS.map((d) => {
          const on = days.includes(d);
          return (
            <Press
              key={d}
              role="checkbox"
              on={on}
              label={w.weekdayLong(d)}
              feel="card"
              round={16}
              onPress={() => {
                feel.tick();
                setDays(on ? days.filter((x) => x !== d) : [...days, d]);
              }}
              style={{
                flex: 1,
                height: 46,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? c.ink : c.fill,
              }}
            >
              <T k="small" w={600} color={on ? c.page : c.ink} maxFontSizeMultiplier={1.1}>
                {w.weekdayShort(d).slice(0, 2)}
              </T>
            </Press>
          );
        })}
      </Box>
      <Rows>
        <Row
          title={theseDays}
          control={<Switch label={theseDays} on={h.isOpen} onChange={(isOpen) => setH({ ...h, isOpen })} />}
        />
      </Rows>
      {h.isOpen ? (
        <Card>
          <Box gap={14}>
            {step("Opens at", h.opens, (opens) => setH({ ...h, opens }), 0, latestOpening(h))}
            {step("Closes at", h.closes, (closes) => setH({ ...h, closes }), earliestClosing(h), 1440)}
          </Box>
        </Card>
      ) : null}
      {h.isOpen && (h.pause || h.closes - h.opens >= 3 * HALF_HOUR) ? (
        <Rows>
          <Row
            title="Closed for a while in between"
            control={
              <Switch
                label="Closed for a while in between"
                on={h.pause !== null}
                onChange={(yes) => setH({ ...h, pause: yes ? middleOf(h) : null })}
              />
            }
          />
        </Rows>
      ) : null}
      {h.isOpen && h.pause ? (
        <Card>
          <Box gap={14}>
            {step(
              "Closed from",
              h.pause[0],
              (from) => setH({ ...h, pause: [from, Math.max(from + HALF_HOUR, h.pause?.[1] ?? 0)] }),
              h.opens + HALF_HOUR,
              h.closes - 2 * HALF_HOUR,
            )}
            {step(
              "Open again from",
              h.pause[1],
              (until) => setH({ ...h, pause: [h.pause?.[0] ?? 0, until] }),
              h.pause[0] + HALF_HOUR,
              h.closes - HALF_HOUR,
            )}
          </Box>
        </Card>
      ) : null}
    </Sheet>
  );
}
/** The door is open for half an hour at least, before the break as well as after it. */
const latestOpening = (h: DayHours): number => (h.pause?.[0] ?? h.closes) - HALF_HOUR;
const earliestClosing = (h: DayHours): number => (h.pause?.[1] ?? h.opens) + HALF_HOUR;
/** An hour in the middle of the day, on the half hour. */
function middleOf({ opens, closes }: DayHours): readonly [number, number] {
  const middle = Math.round((opens + closes) / 2 / HALF_HOUR) * HALF_HOUR;
  return [Math.max(opens + HALF_HOUR, middle - HALF_HOUR), Math.min(closes - HALF_HOUR, middle + HALF_HOUR)];
}
