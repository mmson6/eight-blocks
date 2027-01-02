import { pauseRegular } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { lateSays, renewRegulars, useRegular } from "./use-regular";

const NAMES = { 4: "Four weeks", 8: "Eight weeks" } as const;

/** Nothing is charged while it waits (App 7.8). */
export function RegularPauseSheet() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const back = useBack(paths.regular(id));
  const page = useRegular(id);
  const [weeks, setWeeks] = useState<4 | 8 | null>(4);
  const { busy, wrong, run } = usePress();
  const pause = async () => {
    const isDone = await run(async () => {
      await ask(pauseRegular, { params: { id }, body: { weeks } });
      await renewRegulars();
    }, lateSays);
    if (!isDone) return;
    feel.done();
    back();
    say("Paused. Nothing is charged");
  };
  return (
    <Sheet
      title="Pause"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void pause()} busy={busy} off={!page.data}>
            Pause
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        Nothing is charged while it is paused. We write to you a few days before it goes on.
      </T>
      <Loaded of={page}>
        {(o) => (
          <Rows>
            {o.pauses.map((p) => (
              <Row
                key={p.weeks}
                title={NAMES[p.weeks]}
                sub={`Back on ${w.day(p.until, o.today)}`}
                on={weeks === p.weeks}
                onPress={() => {
                  feel.tick();
                  setWeeks(p.weeks);
                }}
              />
            ))}
            <Row
              title="Until I turn it on"
              on={weeks === null}
              onPress={() => {
                feel.tick();
                setWeeks(null);
              }}
            />
          </Rows>
        )}
      </Loaded>
    </Sheet>
  );
}
