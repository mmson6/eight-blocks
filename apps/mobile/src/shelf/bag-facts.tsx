import { addToShelf } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { DayPick } from "@eightblocks/phone/kit/month";
import { Choices, Segments } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { feel } from "@eightblocks/phone/platform/feel";
import { now } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { paths } from "../paths";
import { amountSays, asBag, type Draft, keepDraft, LEFTS, sizesWith } from "./draft";
import { renewShelf } from "./use-shelf";

/** The same year a year ago is the oldest that the server takes. */
const OLDEST_DAYS = 365;
const back = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** The day of this phone: a bag can stand in any time zone. */
export function todayHere(): string {
  const d = now();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** When it was roasted, and how much is in it. The choice opens below its line. */
export function BagFacts({
  draft: d,
  today,
  onChange,
}: {
  readonly draft: Draft;
  readonly today: string;
  readonly onChange: (change: Partial<Draft>) => void;
}) {
  const [open, setOpen] = useState<"roasted" | "amount" | null>(null);
  const toggle = (what: "roasted" | "amount") => () => setOpen(open === what ? null : what);
  return (
    <Rows>
      <View>
        <Row
          title="Roasted"
          end={d.roastedOn ? w.day(d.roastedOn, today) : "Choose"}
          onPress={toggle("roasted")}
        />
        {open === "roasted" ? (
          <Box px={10} pb={10}>
            <DayPick
              what="Roasted"
              today={today}
              value={d.roastedOn}
              from={back(today, OLDEST_DAYS)}
              until={today}
              onChange={(roastedOn) => {
                onChange({ roastedOn });
                setOpen(null);
              }}
            />
          </Box>
        ) : null}
      </View>
      <View>
        <Row title="How much" end={amountSays(d)} onPress={toggle("amount")} />
        {open === "amount" ? (
          <Box px={14} pb={14} gap={12}>
            <Choices
              label="How large the bag is"
              options={sizesWith(d.grams).map((g) => ({ key: String(g), name: w.weight(g) }))}
              value={String(sizesWith(d.grams).find((g) => w.weight(g) === w.weight(d.grams)) ?? "")}
              onChange={(g) => onChange({ grams: Number(g) })}
            />
            <Segments
              label="How much is left"
              options={LEFTS}
              value={d.left}
              onChange={(left) => onChange({ left })}
            />
          </Box>
        ) : null}
      </View>
    </Rows>
  );
}

const MISSING = {
  name: "Which coffee is it?",
  roaster: "Who roasted it?",
  roastedOn: "When was it roasted? It stands on the bag.",
} as const;

/** "Put it on my shelf" */
export function usePutOnShelf() {
  const router = useRouter();
  const { busy, wrong, run, say: tell, clear } = usePress();
  const put = async (d: Draft) => {
    const bag = asBag(d);
    if ("missing" in bag) {
      feel.no();
      return tell(MISSING[bag.missing]);
    }
    const isDone = await run(
      async (key) => {
        await ask(addToShelf, { body: bag.body }, { key });
        await renewShelf();
      },
      (error) =>
        error.details.field === "roastedOn"
          ? "This roast date cannot be right."
          : error.code === "too_often"
            ? "Your shelf is full. Take off what is finished first."
            : null,
    );
    if (!isDone) return;
    keepDraft(null);
    feel.done();
    router.dismissTo(paths.shelf);
    say({ text: "On your shelf", ...(d.look ? { look: d.look } : {}) });
  };
  return { busy, wrong, put, clear };
}
