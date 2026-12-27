"use client";

import { type AnswerOf, askToOpen, type getSetup } from "@eightblocks/contracts";
import { Button, ButtonLink, Note, Select, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Setup = AnswerOf<typeof getSetup>;

/** The day it opens, and what customers can order first (Web 6.9). */
export function OpenForm({
  shop,
  days,
  roasts,
  asked,
  timeZone,
  today,
}: {
  readonly shop: string;
  readonly days: Setup["daysToChoose"];
  readonly roasts: Setup["roasts"];
  readonly asked: number;
  readonly timeZone: string;
  readonly today: string;
}) {
  const router = useRouter();
  // Monday is the usual one: everybody is there, and the week lies ahead.
  const [on, setOn] = useState(
    days.find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1) ?? days[0] ?? "",
  );
  const { busy, wrong, run } = useCall();
  const first = roasts.find((r) => w.dayAt(r.orderBy, timeZone) >= on);
  const send = () =>
    run(
      async () => {
        await askApi(askToOpen, { params: { shop }, body: { on } });
        router.push(paths.shop(shop, "open/wait"));
        router.refresh();
      },
      (error) =>
        error.details.why === "missing"
          ? "Something is still missing. Look at the list of steps once more."
          : null,
    );
  const told =
    asked > 0
      ? ` ${w.sentence(w.numberWord(asked))} ${asked === 1 ? "person" : "people"} asked to be told when you open. We email them the moment you do.`
      : "";
  return (
    <Stack gap={24}>
      <div className="narrow-tool">
        <Select
          label="When do you want to open?"
          value={on}
          onChange={(e) => setOn(e.target.value)}
          options={days.map((d) => ({ value: d, label: w.day(d, today) }))}
          help="At 8:00 in the morning. Before that we look at everything once."
        />
      </div>
      {first ? (
        <Note title={`Your first roast here would be ${w.day(first.on, today)}`}>
          <span>
            Orders for it close {w.dayAndTime(first.orderBy, timeZone, today)}.{told}
          </span>
        </Note>
      ) : told ? (
        <Note title={told.trim()} />
      ) : null}
      <Wrong>{wrong}</Wrong>
      <div className="row row--wrap" style={{ gap: 10 }}>
        <Button full="phone" busy={busy} onClick={() => void send()}>
          Send it to us and open
        </Button>
        <ButtonLink look="second" full="phone" to={paths.shop(shop, "open")}>
          Keep editing
        </ButtonLink>
      </div>
    </Stack>
  );
}
