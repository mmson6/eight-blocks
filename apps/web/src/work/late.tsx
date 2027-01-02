"use client";

import { askLater, sayNewTime } from "@eightblocks/contracts";
import { Button, Row, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

/** "Did you roast today?" Later tonight. We ask again then, and whoever says it twice is asked in the evening from then on (roasters 2.4). */
export function AskLater({
  shop,
  roastOn,
  timeZone,
}: {
  readonly shop: string;
  readonly roastOn: string;
  readonly timeZone: string;
}) {
  const [askAt, setAskAt] = useState<string | null>(null);
  const { busy, wrong, run } = useCall();
  return (
    <div className="note__act">
      {askAt ? (
        <Text role="status">We ask you again at {w.time(askAt, timeZone)}.</Text>
      ) : (
        <Button
          look="second"
          small
          busy={busy}
          onClick={() =>
            run(async () => setAskAt((await askApi(askLater, { params: { shop }, body: { roastOn } })).askAt))
          }
        >
          Later tonight
        </Button>
      )}
      <Wrong>{wrong}</Wrong>
    </div>
  );
}

/** "Not yet? Tell them when." They hear of the new time right away (roasters 2.12). */
export function NewTimes({
  shop,
  numbers,
  times,
  timeZone,
  today,
}: {
  readonly shop: string;
  readonly numbers: readonly string[];
  readonly times: readonly string[];
  readonly timeZone: string;
  readonly today: string;
}) {
  const router = useRouter();
  const [told, setTold] = useState("");
  const { busy, wrong, run } = useCall();
  const say = (at: string) =>
    run(async () => {
      const { orders } = await askApi(sayNewTime, {
        params: { shop },
        body: { roastOn: null, numbers: [...numbers], at },
      });
      setTold(
        `${w.sentence(w.count(orders, "customer"))} hear${orders === 1 ? "s" : ""} that it is ready ${w.dayAndTime(at, timeZone, today)}.`,
      );
      router.refresh();
    });
  return (
    <Stack gap={10}>
      <Text as="p">
        Not yet? Tell them when. {numbers.length === 1 ? "They hear" : `All ${numbers.length} hear`} it right
        away, and wait until then.
      </Text>
      <Row gap={10} wrap>
        {times.map((at) => (
          <Button key={at} look="second" small busy={busy} onClick={() => say(at)}>
            {w.deadline(at, timeZone, today)}
          </Button>
        ))}
      </Row>
      <Wrong>{wrong}</Wrong>
      <div role="status">{told}</div>
    </Stack>
  );
}
