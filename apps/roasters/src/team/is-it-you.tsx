import { answerItsMe } from "@eightblocks/contracts";
import { ITS_ME_MINUTES } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { Tile } from "../kit/parts";
import { askPulse, beat, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

/**
 * "Is it you, at the counter?" (8.15), on one's own phone. Most say it in the notice. Whoever has the app open, or a phone without our notices,
 * finds the question here. null: nobody asks.
 */
export function useIsItYou(): ReactNode {
  const { pulse } = beat.useNow();
  const tablet = useTablet();
  const [answered, setAnswered] = useState<string | null>(null);
  const asked = pulse?.itsMe ?? null;
  if (tablet || !asked || asked.id === answered || Date.parse(asked.until) <= serverNow()) return null;
  return (
    <Question key={asked.id} id={asked.id} device={asked.device} onAnswer={() => setAnswered(asked.id)} />
  );
}

function Question({
  id,
  device,
  onAnswer,
}: {
  readonly id: string;
  readonly device: string;
  readonly onAnswer: () => void;
}) {
  const { c } = useLook();
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const answer = (isMe: boolean) =>
    void run(
      async () => {
        await ask(answerItsMe, { params: { id }, body: { isMe } });
        onAnswer();
        say(
          isMe
            ? `“${device}” shows it now, for ${w.minutesLong(ITS_ME_MINUTES)}`
            : `“${device}” stays as it is`,
        );
        void askPulse(shop);
      },
      (error) =>
        error.code === "code_ended"
          ? `That was more than ${w.minutesLong(ITS_ME_MINUTES)} ago. Ask again there.`
          : null,
    );
  return (
    <View
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.42)",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <Box
        role="alertdialog"
        aria-label="Is it you, at the counter?"
        accessibilityViewIsModal
        gap={14}
        p={22}
        bg={c.sheet}
        round={byOs(34, 28)}
        style={{ width: "100%", maxWidth: 420 }}
      >
        <Tile icon="tablet" shade="blue" size={52} />
        <Box gap={5}>
          <T k="h2">Is it you, at the counter?</T>
          <T k="body" tone="soft">
            {`“${device}” will show what you can see, for ${w.minutesLong(ITS_ME_MINUTES)}.`}
          </T>
        </Box>
        <Wrong>{wrong}</Wrong>
        <Box gap={8}>
          <Button busy={busy} onPress={() => answer(true)}>
            Yes, it is me
          </Button>
          <Button kind="soft" busy={busy} onPress={() => answer(false)}>
            No
          </Button>
        </Box>
      </Box>
    </View>
  );
}
