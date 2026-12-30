import { Box } from "@eightblocks/phone/kit/box";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { Num, Step } from "./parts";

const DAY = 1440;
/** 870: ["2:30", "pm"], so that the numbers can be large. */
const partsOf = (minutes: number): readonly [string, string] => {
  const [n = "", half = ""] = w.clock(minutes % DAY).split(" ");
  return [n, half];
};

/** An hour as large as it matters, and a step earlier or later. */
export function ClockStep({
  at,
  says,
  under,
  onStep,
}: {
  /** Minutes after midnight. */
  readonly at: number;
  readonly says: string;
  readonly under?: string | undefined;
  readonly onStep: (way: -1 | 1) => void;
}) {
  const { large } = useLook();
  const [n, half] = partsOf(at);
  return (
    <Box gap={2}>
      <T k="small" tone="soft">
        {says}
      </T>
      <Box row gap={8} at="end">
        <Num size={large ? 52 : 66}>{n}</Num>
        <T
          w={500}
          flex
          maxFontSizeMultiplier={1.2}
          style={{ fontSize: 22, lineHeight: 28, paddingBottom: large ? 4 : 8 }}
        >
          {half}
        </T>
        <Step sign="minus" label="Earlier" onPress={() => onStep(-1)} />
        <Step sign="plus" label="Later" onPress={() => onStep(1)} />
      </Box>
      {under ? (
        <T k="note" tone="soft">
          {under}
        </T>
      ) : null}
    </Box>
  );
}
