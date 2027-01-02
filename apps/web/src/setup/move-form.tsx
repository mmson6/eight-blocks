"use client";

import { type AnswerOf, cancelRoast, type lookAtMove, moveRoast } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Facts,
  Grid,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { SHOP_REASONS, type ShopReason } from "../work/line-words";

type Look = AnswerOf<typeof lookAtMove>;

/** A whole roast on another day, and what each of them hears (Web 8.19). */
export function MoveForm({
  shop,
  today,
  timeZone,
  look,
  me,
}: {
  readonly shop: string;
  readonly today: string;
  readonly timeZone: string;
  readonly look: Look;
  /** "Ana" signs what people read. */
  readonly me: string;
}) {
  const router = useRouter();
  const [reason, setReason] = useState<ShopReason>("repair");
  const [typed, setTyped] = useState<string | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const { to } = look;
  const from = w.weekdayName(look.from);
  if (!to) return null;
  const ready = w.dayAt(to.pickupFrom, timeZone);
  const why = {
    repair: "Our roaster needs a part.",
    green_late: "The green coffee did not arrive in time.",
    illness: "We are ill.",
    bad_batch: "This batch did not turn out well.",
    other: "",
  }[reason];
  const words =
    `${why} Your coffee roasts ${w.when(to.on, today)} instead of ${from} and is ready ${w.when(ready, today)}. Sorry! ${me}`.trim();
  const note = typed ?? words;
  const open = (on: string) =>
    router.replace(paths.shop(shop, `roasts/${look.from}/move`, { to: on }), { scroll: false });
  const move = () => {
    if (reason === "other" && typed === null) return setWrong("Write one line that says why.");
    void run(
      async () => {
        await askApi(moveRoast, {
          params: { shop, id: look.id },
          body: { on: to.on, reason, note: note.trim().slice(0, 280) || null },
        });
        router.push(paths.shop(shop, `roasts/${to.on}`));
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile"
          ? "This roast is done or moved already."
          : error.details.why === "roasted"
            ? "The roast of that day is done. Please pick another day."
            : null,
    );
  };
  const cancel = () =>
    run(async () => {
      await askApi(cancelRoast, {
        params: { shop, id: look.id },
        body: { reason, note: typed?.trim().slice(0, 280) || null },
      });
      router.push(paths.shop(shop, "roasts"));
      router.refresh();
    });
  const people = look.orders;
  const hear = look.hear;
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={14}>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">Each person can say no</SmallTitle>
              <Muted as="p" size={16}>
                They get one email. Whoever cannot wait takes a full refund with one tap. Who says nothing
                agrees, the first time.
              </Muted>
            </Stack>
          </Panel>
          {look.movedBefore > 0 ? (
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Twice is different</SmallTitle>
                <Muted as="p" size={16}>
                  {look.movedBefore === hear
                    ? hear === 1
                      ? "This order was"
                      : `All ${hear} were`
                    : `${w.sentence(w.numberWord(look.movedBefore))} of the ${hear} ${look.movedBefore === 1 ? "was" : "were"}`}{" "}
                  moved once before. Without a yes the money goes back. For orders by internet that is the
                  law.
                </Muted>
              </Stack>
            </Panel>
          ) : null}
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">It counts as late</SmallTitle>
              <Muted as="p" size={16}>
                Not as cancelled. One moved roast in a while hurts nobody.
              </Muted>
            </Stack>
          </Panel>
          {people > 0 ? (
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Cannot roast at all?</SmallTitle>
                <Muted as="p">
                  Then cancel this roast. {people === 1 ? "The customer" : `Each of the ${people}`} picks the
                  next roast, another coffee, or the money back. Who says nothing gets the money.
                </Muted>
                <Button look="danger" small full busy={busy} onClick={cancel}>
                  Cancel this roast
                </Button>
              </Stack>
            </Panel>
          ) : null}
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[1, 2]} gap={14}>
          <Select
            label="To"
            value={to.on}
            onChange={(e) => open(e.target.value)}
            options={[...new Set([...look.days, to.on])]
              .sort()
              .map((d) => ({ value: d, label: w.day(d, today) }))}
          />
          <Select
            label="Reason, for customers"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value as ShopReason);
              setTyped(null);
            }}
            options={SHOP_REASONS.filter((r) => r.value !== "bad_batch").map(({ value, label }) => ({
              value,
              label,
            }))}
          />
        </Grid>
        <Facts
          rows={[
            [
              "Orders in it",
              people === 0 ? "None" : `${w.count(people, "order")}, ${w.count(look.bags, "bag")}`,
            ],
            hear < people
              ? [
                  "Same day as before",
                  `${hear === 0 && people === 1 ? "It waits" : `${w.sentence(w.numberWord(people - hear))} of them ${people - hear === 1 ? "waits" : "wait"}`} for a later roast anyway`,
                ]
              : null,
            to.joins ? ["That day", "You roast then already. The two become one"] : null,
            ["Pickup moves to", w.dayAndTime(to.pickupFrom, timeZone, today)],
            look.boxes > 0 && to.boxesLater > 0
              ? [
                  look.boxes === 1
                    ? "One box arrives"
                    : `${w.sentence(w.numberWord(look.boxes))} boxes arrive`,
                  `${w.sentence(w.numberWord(to.boxesLater))} ${to.boxesLater === 1 ? "day" : "days"} later`,
                ]
              : null,
            look.movedBefore > 0
              ? [
                  "Moved once before",
                  `${look.movedBefore} of the ${hear}, and ${look.movedBefore === 1 ? "needs" : "need"} a yes`,
                ]
              : null,
          ]}
        />
        {hear > 0 ? (
          <TextArea
            label="What we write to them"
            rows={4}
            maxLength={280}
            value={note}
            onChange={(e) => setTyped(e.target.value)}
          />
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={move}>
            {hear > 0 ? `Move it and tell ${w.count(hear, "person", "people")}` : "Move it"}
          </Button>
          <ButtonLink look="second" full="phone" to={paths.shop(shop, `roasts/${look.from}`)}>
            Leave it on {from}
          </ButtonLink>
        </Row>
      </Stack>
    </Split>
  );
}
