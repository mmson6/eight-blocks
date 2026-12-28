import { pauseRegular } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { feel } from "../platform/feel";
import { lateSays, renewRegulars, useRegular } from "./use-regular";

const NAMES = { 4: "Four weeks", 8: "Eight weeks" } as const;

/** Nothing is charged while it waits (App 7.8). */
export function RegularPauseSheet() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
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
    router.back();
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
