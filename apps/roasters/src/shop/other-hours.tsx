import { type AnswerOf, lookAtOtherDay, removeOtherDay, setOtherDay } from "@eightblocks/contracts";
import { localTime, plainDate } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { DayPick } from "@eightblocks/phone/kit/month";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ClockStep } from "../kit/clock-step";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { useRoast } from "../roast/day";
import { calls, useLeaves } from "../taps/leaves";
import { askPulse, serverNow } from "./pulse";
import { renewWork } from "./renew";
import { useShop } from "./shop";

type How = "closes" | "opens" | "closed" | "note";
type OtherDayNow = AnswerOf<typeof lookAtOtherDay>["now"];
/** What somebody has said about this day before. */
const howOf = (now: OtherDayNow): How =>
  !now
    ? "closes"
    : now.isClosed
      ? "closed"
      : now.opens !== null
        ? "opens"
        : now.closes !== null
          ? "closes"
          : "note";
/** The next full or half hour that is not over in a moment, in minutes after midnight. */
function nextHalfHour(timeZone: string): number {
  const { minutes } = localTime(new Date(serverNow()), timeZone);
  return Math.min(LAST - HALF_HOUR, Math.ceil((minutes + 5) / HALF_HOUR) * HALF_HOUR);
}
const HALF_HOUR = 30;
const LAST = 1440;
/** So many days ahead a shop can say it. */
const FURTHEST = 60;
const people = (n: number) => w.count(n, "person", "people");

/** One day that is not like the others: other hours, closed, or only a sentence for whoever comes (8.16). */
export function OtherHoursSheet() {
  const { day: asked, as } = useLocalSearchParams<{ day?: string; as?: string }>();
  const { shop, work, can } = useShop();
  const [day, setDay] = useState(asked ?? work.today);
  const [picks, setPicks] = useState(false);
  const [picked, setHow] = useState<How | null>(
    as === "closed" ? "closed" : as === "later" ? "opens" : as === "note" ? "note" : null,
  );
  const [at, setAt] = useState<{ readonly opens?: number; readonly closes?: number }>({});
  const [note, setNote, wasSent] = useTyped<string | null>(`other-hours/${asked ?? work.today}`, null);
  const { busy, wrong, run } = usePress();
  const leaves = useLeaves();
  const back = useBack(paths.today);
  const look = useAsk(lookAtOtherDay, { params: { shop, day: plainDate(day) } }, { fresh: 10 });
  const { plan } = useRoast("next");
  /** The door is closed, and still somebody wanted to roast on this day (rule 7). */
  const roast = plan?.days.find((d) => d.on === day && ["open", "closed"].includes(d.status)) ?? null;
  const isToday = day === work.today;
  const word = isToday ? "today" : w.when(day, work.today);
  const hours = look.data?.usual ?? [];
  /** From the first hour to the last one, also if they close for lunch. */
  const usual = hours[0] ? { opens: hours[0].opens, closes: hours.at(-1)?.closes ?? LAST } : null;
  const now = look.data?.now ?? null;
  /** What stands there already comes first. */
  const how = picked ?? howOf(now);
  /** On a day on which the shop is closed anyway, both hours have to be said. */
  const isExtra = look.data !== undefined && !usual;
  const asks = {
    opens: how === "opens" || (isExtra && how === "closes"),
    closes: how === "closes" || (isExtra && how === "opens"),
  };
  // At a quarter past eight nobody opens at eight anymore.
  const soonest = isToday ? nextHalfHour(work.timeZone) : 0;
  const closes = at.closes ?? now?.closes ?? usual?.closes ?? 900;
  const opens = at.opens ?? Math.max(asks.opens ? soonest : 0, now?.opens ?? usual?.opens ?? 480);
  const says = note ?? now?.note ?? "";
  /** "Close at 3:00 pm" on a day that ends at three anyway is no other hour. */
  const isAsAlways =
    !isExtra &&
    (how === "opens" || how === "closes") &&
    (how === "opens" ? opens === usual?.opens : closes === usual?.closes) &&
    !now &&
    !says.trim();
  const save = () => {
    const what = {
      params: { shop, day: plainDate(day) },
      body: {
        isClosed: how === "closed",
        opens: asks.opens ? opens : how === "closes" ? (now?.opens ?? null) : null,
        closes: asks.closes ? closes : how === "opens" ? (now?.closes ?? null) : null,
        note: says.trim() || null,
      },
    };
    const n = look.data?.people ?? 0;
    if (n > 0) {
      const hear = `${w.sentence(people(n))} ${n === 1 ? "hears" : "hear"} it`;
      if (leaves.run({ shop, says: hear, calls: [calls("setOtherDay", what)] })) {
        wasSent();
        back();
      }
      return;
    }
    void run(async () => {
      await ask(setOtherDay, what);
      wasSent();
      await Promise.all([renewWork(), askPulse(shop)]);
      say("It stands on your page.");
      back();
    });
  };
  const asUsual = () =>
    run(async () => {
      await ask(removeOtherDay, { params: { shop, day: plainDate(day) } });
      await Promise.all([renewWork(), askPulse(shop)]);
      back();
    });
  /** In the last half hour of a day nobody opens later anymore. */
  const isTooLate = asks.opens && opens >= closes;
  /** It closes after it has opened, and nothing of this day is over yet. */
  const within = {
    opens: [soonest, closes - HALF_HOUR],
    closes: [Math.max(soonest, opens + HALF_HOUR), LAST],
  } as const;
  const button =
    how === "closed"
      ? `Closed ${word}`
      : how === "note"
        ? "Show it to them"
        : isExtra
          ? `Open ${word} until ${w.clock(closes % LAST)}`
          : how === "opens"
            ? `Open at ${w.clock(opens)} ${word}`
            : `Close at ${w.clock(closes % LAST)} ${word}`;
  return (
    <Sheet
      title="Other hours"
      gap={16}
      footer={
        <>
          <Wrong>{wrong ?? leaves.wrong}</Wrong>
          <Button
            large
            off={!look.data || isAsAlways || isTooLate || (how === "note" && !says.trim())}
            busy={busy}
            onPress={save}
          >
            {button}
          </Button>
          {now ? (
            <Button kind="plain" busy={busy} onPress={asUsual}>
              As usual after all
            </Button>
          ) : null}
        </>
      }
    >
      <Rows>
        <Row
          title={w.sentence(w.longDayAndHint(day, work.today))}
          sub={
            usual
              ? `Usually open from ${w.clock(usual.opens)} to ${w.clock(usual.closes % LAST)}`
              : isExtra
                ? "Usually closed"
                : undefined
          }
          {...(can.manager ? { onPress: () => setPicks(!picks), end: picks ? "" : "Another day" } : {})}
        />
      </Rows>
      {picks ? (
        <DayPick
          today={work.today}
          value={day}
          from={work.today}
          until={w.plusDays(work.today, FURTHEST)}
          what="Other hours on"
          onChange={(on) => {
            setDay(on);
            setAt({});
            setNote(null);
            setPicks(false);
          }}
        />
      ) : null}
      <Segments<How>
        label="What is different"
        value={how}
        onChange={setHow}
        options={[
          { key: "closes", name: "Close at" },
          { key: "opens", name: "Open at" },
          // Nobody closes a door that is closed anyway.
          ...(isExtra && !now ? [] : [{ key: "closed" as const, name: "Closed" }]),
          { key: "note", name: "A note" },
        ]}
      />
      {how === "closes" || how === "opens" ? (
        <Card>
          <Box gap={18}>
            {(["opens", "closes"] as const).map((which) => {
              if (!asks[which]) return null;
              const hour = which === "opens" ? opens : closes;
              const usually = usual?.[which];
              const [first, last] = within[which];
              return (
                <ClockStep
                  key={which}
                  at={hour}
                  first={first}
                  last={last}
                  step={HALF_HOUR}
                  says={`${w.sentence(word)} you ${which === "opens" ? "open" : "close"} at`}
                  under={
                    usually === undefined
                      ? undefined
                      : which === "opens" && isTooLate
                        ? `You close at ${w.clock(closes % LAST)}`
                        : hour === usually
                          ? "As always"
                          : `Instead of ${w.clock(usually % LAST)}`
                  }
                  onChange={(to) => setAt({ ...at, [which]: to })}
                />
              );
            })}
          </Box>
        </Card>
      ) : null}
      {how === "closed" && roast ? (
        <Rows inset={62}>
          <Row
            strong
            title={`You wanted to roast ${isToday ? "today" : "on this day"}`}
            sub={
              can.manager
                ? "When is it instead? Leave it as it is if you roast behind the closed door"
                : "An owner or a manager moves the roast"
            }
            picture={<Tile icon="flame" shade="amber" />}
            {...(can.manager ? { to: paths.moveRoast(day) } : {})}
          />
        </Rows>
      ) : null}
      <Loaded of={look}>
        {(l) => (
          <Rows inset={62}>
            <Row
              title={
                l.people === 0
                  ? "Nobody has a bag here for this day"
                  : `${people(l.people)} could pick up on this day`
              }
              sub={l.people === 0 ? undefined : "They hear about it right away"}
              picture={<Tile icon="orders" />}
            />
            {l.boxes > 0 ? (
              <Row
                title={`${w.count(l.boxes, "box waits", "boxes wait")} for the mail${l.mailComesAt === null ? "" : ` at ${w.clock(l.mailComesAt)}`}`}
                sub="Take them to a post office, or they leave the day after"
                picture={<Tile icon="truck" />}
              />
            ) : null}
            <Row
              title={
                l.lastDayFor === 0
                  ? "It is nobody’s last day"
                  : `It is the last day for ${people(l.lastDayFor)}`
              }
              sub={l.lastDayFor === 0 ? undefined : "If you are closed, their bags wait longer"}
              picture={<Tile icon="calendar" />}
            />
          </Rows>
        )}
      </Loaded>
      <Fields>
        <Field
          name="Your customers see"
          value={says}
          onChange={setNote}
          placeholder="The power is out. See you tomorrow!"
          maxLength={200}
          named
          tall={76}
        />
      </Fields>
    </Sheet>
  );
}
