"use client";

import { type AnswerOf, lookAtOtherDay, removeOtherDay, setOtherDay } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Muted,
  Note,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Look = AnswerOf<typeof lookAtOtherDay>;
type What = "closes" | "opens" | "closed" | "note";
interface Chosen {
  readonly what?: What;
  readonly opens?: number | null;
  readonly closes?: number | null;
  readonly note?: string;
}

const DAY_MINUTES = 24 * 60;
/** So many days ahead the server takes it. Further away are the days off. */
const FURTHEST = 120;
const everyQuarter = (from: number, until: number) =>
  Array.from({ length: Math.floor((until - from) / 15) + 1 }, (_, i) => from + i * 15).map((at) => ({
    value: String(at),
    label: w.clock(at),
  }));

const hourIn = (text: string): number | null => (text === "" ? null : Number(text));
const whatOf = (now: Look["now"]): What =>
  !now
    ? "closes"
    : now.isClosed
      ? "closed"
      : now.opens !== null
        ? "opens"
        : now.closes !== null
          ? "closes"
          : "note";

/**
 * One day that is not like the others (roasters 8.16): it closes earlier, opens later, stays closed, or only has a sentence for whoever comes.
 * Staff can do it for today. Whoever could pick up on that day hears of it.
 */
export function OtherDayForm({
  shop,
  today,
  day: first,
  mayPlan,
  back,
}: {
  readonly shop: string;
  readonly today: string;
  readonly day: string;
  /** Days that are still to come belong to the owner and the manager. */
  readonly mayPlan: boolean;
  readonly back: string;
}) {
  const router = useRouter();
  const [day, setDay] = useState(first);
  const [answer, setAnswer] = useState<(Look & { readonly day: string }) | null>(null);
  /** What somebody has chosen for this day. The rest is as it stands there already, and the answer that says so may come later. */
  const [chosen, setChosen] = useState<Chosen>({});
  const { busy, wrong, setWrong, run } = useCall();
  const known = /^\d{4}-\d\d-\d\d$/.test(day);
  useEffect(() => {
    if (!known) return;
    let over = false;
    askApi(lookAtOtherDay, { params: { shop, day } })
      .then((a) => !over && setAnswer({ ...a, day }))
      .catch(() => undefined);
    return () => {
      over = true;
    };
  }, [known, day, shop]);

  const look = answer?.day === day ? answer : null;
  const now = look?.now ?? null;
  const { what = whatOf(now), opens = now?.opens ?? null, closes = now?.closes ?? null } = chosen;
  const note = chosen.note ?? now?.note ?? "";
  const choose = (more: Chosen) => {
    setChosen((was) => ({ what, ...was, ...more }));
    setWrong("");
  };
  const usualOpens = look?.usual[0]?.opens ?? null;
  const usualCloses = look?.usual.at(-1)?.closes ?? null;
  const isUsuallyClosed = look !== null && look.usual.length === 0;
  const usually = (at: number | null): string =>
    look === null ? "" : at === null ? "Usually closed on this day" : `Usually at ${w.clock(at)}`;
  // On a day on which the shop is closed anyway, both hours have to be said.
  const asksOpens = what === "opens" || (isUsuallyClosed && what === "closes");
  const asksCloses = what === "closes" || (isUsuallyClosed && what === "opens");
  const word = known ? w.when(day, today) : "";
  const on = word === "" ? "on this day" : ["today", "tomorrow"].includes(word) ? word : `on ${word}`;

  const save = () => {
    if (!known) return setWrong("Choose a day.");
    if (what === "note" && !note.trim()) return setWrong("Write the sentence that people should read.");
    if ((asksOpens && opens === null) || (asksCloses && closes === null)) return setWrong("Choose the hour.");
    void run(
      async () => {
        await askApi(setOtherDay, {
          params: { shop, day },
          body: {
            isClosed: what === "closed",
            opens: asksOpens ? opens : null,
            closes: asksCloses ? closes : null,
            note: note.trim() || null,
          },
        });
        router.push(back);
        router.refresh();
      },
      (error) =>
        error.code === "invalid_request" && error.details.field === "closes"
          ? "It has to close after it opens."
          : null,
    );
  };
  const remove = () =>
    run(async () => {
      await askApi(removeOtherDay, { params: { shop, day } });
      router.push(back);
      router.refresh();
    });

  return (
    <Split
      width={320}
      gap={[28, 64]}
      side={
        look && what !== "note" ? (
          <Panel>
            <Stack gap={14}>
              <SmallTitle as="h2">What it touches</SmallTitle>
              <Muted as="p" size={16}>
                {look.people === 0
                  ? "Nobody has a bag here for this day."
                  : look.people === 1
                    ? "One person has a bag here, and we tell them."
                    : `${w.sentence(w.numberWord(look.people))} people have a bag here, and we tell each of them.`}
              </Muted>
              {look.boxes > 0 ? (
                <Muted as="p" size={16}>
                  {look.boxes === 1 ? "One box waits" : `${w.sentence(w.numberWord(look.boxes))} boxes wait`}{" "}
                  for the mail{look.mailComesAt === null ? "" : ` at ${w.clock(look.mailComesAt)}`}. Take{" "}
                  {look.boxes === 1 ? "it" : "them"} to a post office if you are gone by then.
                </Muted>
              ) : null}
              <Muted as="p" size={16}>
                {look.lastDayFor === 0
                  ? "It is nobody’s last day."
                  : `It is the last day for ${w.numberWord(look.lastDayFor)} of them, so ${look.lastDayFor === 1 ? "that bag waits" : "those bags wait"} two more days.`}
              </Muted>
            </Stack>
          </Panel>
        ) : (
          <div />
        )
      }
    >
      <Stack gap={24}>
        {mayPlan ? (
          <Field
            label="Which day?"
            type="date"
            min={today}
            max={w.plusDays(today, FURTHEST)}
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setChosen({});
              setWrong("");
            }}
          />
        ) : null}
        <Choices<What>
          name="what"
          legend={`What is different ${on}?`}
          value={what}
          onChange={(v) => choose({ what: v })}
          options={[
            {
              value: "closes",
              title: "It closes at another hour",
              detail: usually(usualCloses),
            },
            {
              value: "opens",
              title: "It opens at another hour",
              detail: usually(usualOpens),
            },
            // Nobody closes a door that is closed anyway.
            ...(isUsuallyClosed && !now ? [] : [{ value: "closed" as const, title: "Closed all day" }]),
            { value: "note", title: "The same hours, with a sentence", detail: "“Please use the side door”" },
          ]}
        />
        {asksOpens ? (
          <Select
            label="It opens at"
            value={opens === null ? "" : String(opens)}
            onChange={(e) => choose({ opens: hourIn(e.target.value) })}
            options={[{ value: "", label: "Choose" }, ...everyQuarter(5 * 60, DAY_MINUTES - 60)]}
          />
        ) : null}
        {asksCloses ? (
          <Select
            label="It closes at"
            value={closes === null ? "" : String(closes)}
            onChange={(e) => choose({ closes: hourIn(e.target.value) })}
            options={[{ value: "", label: "Choose" }, ...everyQuarter(6 * 60, DAY_MINUTES - 15)]}
          />
        ) : null}
        <Field
          label="Your customers see"
          optional={what !== "note"}
          maxLength={200}
          placeholder="The power is out. See you tomorrow!"
          value={note}
          onChange={(e) => choose({ note: e.target.value })}
        />
        {now ? (
          <Note live={false} title={`Something is set for ${on.replace(/^on /, "")} already`}>
            <div className="note__act">
              <Button look="second" small busy={busy} onClick={remove}>
                As usual after all
              </Button>
            </div>
          </Note>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button busy={busy} onClick={save}>
            {what === "closed"
              ? `Close ${on}`
              : what === "closes" && closes !== null
                ? `Close at ${w.clock(closes)} ${on}`
                : "Save"}
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
        </Row>
      </Stack>
    </Split>
  );
}
