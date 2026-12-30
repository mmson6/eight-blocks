import { lookAtOtherDay, removeOtherDay, setOtherDay } from "@eightblocks/contracts";
import { localTime, plainDate } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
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
  const { shop, work, leads } = useShop();
  const [day, setDay] = useState(asked ?? work.today);
  const [picks, setPicks] = useState(false);
  const [how, setHow] = useState<How>(
    as === "closed" ? "closed" : as === "later" ? "opens" : as === "note" ? "note" : "closes",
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
  const usual = look.data?.usual[0] ?? null;
  const now = look.data?.now ?? null;
  // At a quarter past eight nobody opens at eight any more.
  const soonest = isToday && how === "opens" ? nextHalfHour(work.timeZone) : 0;
  const opens = at.opens ?? Math.max(soonest, now?.opens ?? usual?.opens ?? 480);
  const closes = at.closes ?? now?.closes ?? usual?.closes ?? 900;
  const says = note ?? now?.note ?? "";
  const hour = how === "opens" ? opens : closes;
  const usually = usual && (how === "opens" ? usual.opens : usual.closes);
  /** "Close at 3:00 pm" on a day that ends at three anyway is no other hour. */
  const isAsAlways = (how === "opens" || how === "closes") && hour === usually && !now && !says.trim();
  const save = () => {
    const what = {
      params: { shop, day: plainDate(day) },
      body: {
        isClosed: how === "closed",
        opens: how === "opens" ? opens : how === "note" ? null : (now?.opens ?? null),
        closes: how === "closes" ? closes : how === "note" ? null : (now?.closes ?? null),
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
  const step = (by: number) => {
    if (how === "opens") setAt({ ...at, opens: Math.min(LAST - HALF_HOUR, Math.max(soonest, opens + by)) });
    else setAt({ ...at, closes: Math.min(LAST, Math.max(HALF_HOUR, closes + by)) });
  };
  const button =
    how === "closed"
      ? `Closed ${word}`
      : how === "note"
        ? "Show it to them"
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
            off={!look.data || isAsAlways || (how === "note" && !says.trim())}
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
              : "Usually closed"
          }
          {...(leads ? { onPress: () => setPicks(!picks), end: picks ? "" : "Another day" } : {})}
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
          { key: "closed", name: "Closed" },
          { key: "note", name: "A note" },
        ]}
      />
      {how === "closes" || how === "opens" ? (
        <Card>
          <ClockStep
            at={hour}
            says={`${w.sentence(word)} you ${how === "opens" ? "open" : "close"} at`}
            under={
              usually == null
                ? undefined
                : hour === usually
                  ? "As always"
                  : `Instead of ${w.clock(usually % LAST)}`
            }
            onStep={(way) => step(way * HALF_HOUR)}
          />
        </Card>
      ) : null}
      {how === "closed" && roast ? (
        <Rows inset={62}>
          <Row
            strong
            title={`You wanted to roast ${isToday ? "today" : "on this day"}`}
            sub={
              leads
                ? "When is it instead? Leave it as it is if you roast behind the closed door"
                : "An owner or a manager moves the roast"
            }
            picture={<Tile icon="flame" shade="amber" />}
            {...(leads ? { to: paths.moveRoast(day) } : {})}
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
