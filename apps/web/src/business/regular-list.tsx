"use client";

import { cancelBusinessOrder, type RegularBusiness, setBusinessRegular } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Lined,
  Muted,
  Row,
  Sheet,
  SmallTitle,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** One regular order (Web 13.12), with what somebody can do about the next one. */
export function RegularOfBusiness({
  company,
  regular: r,
  today,
}: {
  readonly company: string;
  readonly regular: RegularBusiness;
  readonly today: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [open, setOpen] = useState<"pause" | "skip" | null>(null);
  const [how, setHow] = useState<"until" | "open">("until");
  const [until, setUntil] = useState("");
  const { next } = r;
  const params = { company, id: r.id };
  const what = w.poundsList(r.lines);
  const named = (state: "sold_out" | "over") => r.lines.filter((l) => l.state === state).map((l) => l.name);
  const isOver = r.lines.every((l) => l.state === "over");
  const missing = w.missingNow({ soldOut: named("sold_out"), over: named("over") });
  const about = `${w.rhythmOn(r.everyWeeks, r.weekday)}, ${r.shop.name}`;
  const done = () => {
    setOpen(null);
    router.refresh();
  };
  const goOn = () =>
    void run(async () => {
      await askApi(setBusinessRegular, { params, body: { to: "go_on" } });
      done();
    });
  const pause = () => {
    if (how === "until" && (until === "" || until <= today)) return setWrong("Pick a day after today.");
    void run(async () => {
      await askApi(setBusinessRegular, {
        params,
        body: { to: "pause", until: how === "until" ? until : null },
      });
      done();
    });
  };
  const skip = () => {
    if (!next) return;
    void run(
      async () => {
        await askApi(cancelBusinessOrder, { params: { company, number: next.number } });
        done();
      },
      (error) => {
        if (error.code !== "too_late") return null;
        router.refresh();
        return "Orders for this roast have closed, so it still comes.";
      },
    );
  };
  return (
    <Lined as="section" aria-label={about}>
      <div className="regular-card">
        <Stack gap={4}>
          <SmallTitle as="h2">{w.rhythmOn(r.everyWeeks, r.weekday)}</SmallTitle>
          <Muted>
            {what}, {r.shop.name}
          </Muted>
          {isOver && r.paused ? (
            <Text strong size={15}>
              {r.shop.name} does not sell this coffee anymore. Pick another one, and it goes on.
            </Text>
          ) : r.paused ? (
            <Text strong size={15}>
              {r.paused.until ? `Paused until ${w.day(r.paused.until, today)}` : "Paused"}
            </Text>
          ) : next?.roastOn && next.goesOutOn ? (
            <>
              <Text strong size={15}>
                Next: roasts {w.day(next.roastOn, today)},{" "}
                {w.leavesSays(next.getsThere, next.goesOutOn, today)}
              </Text>
              <Muted size={14}>
                {r.mayChangeNext && next.openUntil
                  ? `Change until ${w.dayAndTime(next.openUntil, next.timeZone, today)}`
                  : "Orders for this roast have closed. Changes count from the one after it."}
              </Muted>
            </>
          ) : r.sellsUntil ? null : (
            <Muted size={14}>The next one is planned as soon as its roast is known.</Muted>
          )}
          {r.sellsUntil ? (
            <Text strong size={15}>
              {r.shop.name} sells here until {w.day(r.sellsUntil, today)}. After that this stops by itself.
            </Text>
          ) : null}
          {missing && !isOver ? <Muted size={14}>{missing}</Muted> : null}
        </Stack>
        <Row gap={8} wrap>
          {isOver && r.paused ? (
            <ButtonLink
              look="second"
              small
              to={paths.business(company, `regular/${r.id}`)}
              label={`Pick another coffee: ${about}`}
            >
              Pick another coffee
            </ButtonLink>
          ) : r.paused ? (
            <Button look="second" small busy={busy} onClick={goOn} aria-label={`Go on: ${about}`}>
              Go on
            </Button>
          ) : (
            <>
              {next && r.mayChangeNext ? (
                <Button
                  look="second"
                  small
                  onClick={() => setOpen("skip")}
                  aria-label={`Skip next: ${about}`}
                >
                  Skip next
                </Button>
              ) : null}
              <ButtonLink
                look="second"
                small
                to={paths.business(company, `regular/${r.id}`)}
                label={`Change: ${about}`}
              >
                Change
              </ButtonLink>
              <Button look="second" small onClick={() => setOpen("pause")} aria-label={`Pause: ${about}`}>
                Pause
              </Button>
            </>
          )}
        </Row>
      </div>
      {open === null ? <Wrong>{wrong}</Wrong> : null}
      {open === "skip" && next?.roastOn ? (
        <Sheet title="Skip the next one?" onClose={() => setOpen(null)} width={460}>
          <Stack gap={16}>
            <Text as="p">
              Nothing comes from the roast of {w.day(next.roastOn, today)}. The one after it comes as always.
            </Text>
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={skip}>
                Skip it
              </Button>
              <Button look="second" onClick={() => setOpen(null)}>
                Keep it
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
      {open === "pause" ? (
        <Sheet title="Pause it" onClose={() => setOpen(null)} width={480}>
          <Stack gap={16}>
            <Choices
              name="how-long"
              legend="How long?"
              value={how}
              onChange={(v) => {
                setHow(v);
                setWrong("");
              }}
              options={[
                {
                  value: "until",
                  title: "Until a day",
                  detail: "A holiday, a renovation. It goes on by itself",
                },
                { value: "open", title: "Until we say so", detail: "You press “Go on” here" },
              ]}
            />
            {how === "until" ? (
              <Field
                label="First day with coffee again"
                type="date"
                min={today}
                value={until}
                onChange={(e) => {
                  setUntil(e.target.value);
                  setWrong("");
                }}
              />
            ) : null}
            {next && !r.mayChangeNext && next.roastOn ? (
              <Muted as="p" size={15}>
                The bags of {w.day(next.roastOn, today)} still come. Orders for that roast have closed.
              </Muted>
            ) : null}
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={pause}>
                Pause
              </Button>
              <Button look="second" onClick={() => setOpen(null)}>
                Not now
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </Lined>
  );
}
