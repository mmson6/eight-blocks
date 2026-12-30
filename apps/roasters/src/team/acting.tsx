import { endItsMe } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAsleep } from "../counter/touch";
import { askPulse, beat, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { sendNow } from "../taps/leaves";

/** So long until then, as a clock: "9:41". */
export function useLeft(until: string | null): string | null {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (!until) return null;
  const seconds = Math.floor((Date.parse(until) - now) / 1000);
  return seconds > 0 ? w.minutesAndSeconds(seconds) : null;
}

/** The tablet works as staff again. What this person has just sent to a customer goes out before that. */
export async function endTheirTime(shop: string): Promise<void> {
  await sendNow()
    .then(() => ask(endItsMe, { params: { shop } }))
    .catch(() => undefined);
  await askPulse(shop);
}

/**
 * Stands once in the app. "It is me" also ends when the tablet turns dark, when somebody opens another app on it, and after ten minutes. Nobody
 * waits for the next turn of the pulse then.
 */
export function useTheirTimeEnds(shop: string): void {
  const until = beat.useNow().pulse?.device?.acts?.until ?? null;
  const isDark = useAsleep();
  useEffect(() => {
    if (!until) return;
    if (isDark) {
      void endTheirTime(shop);
      return;
    }
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") void endTheirTime(shop);
    });
    const timer = setTimeout(() => void askPulse(shop), Math.max(0, Date.parse(until) - serverNow()) + 500);
    return () => {
      listener.remove();
      clearTimeout(timer);
    };
  }, [until, isDark, shop]);
}

/** "Ana, 9:41 left": for ten minutes this tablet shows what this person may see (roasters 12.17). `says`: as much as there is room for. */
export function Acting({
  name,
  until,
  says = "all",
}: {
  readonly name: string;
  readonly until: string;
  readonly says?: "all" | "name and clock" | "clock";
}) {
  const { c } = useLook();
  const { shop } = useShop();
  const left = useLeft(until);
  const end = () => void endTheirTime(shop);
  const first = w.firstName(name);
  const text = { all: `${first}, ${left} left`, "name and clock": `${first}, ${left}`, clock: left ?? "" };
  return (
    <Box row gap={10} h={48} round={24} bg={c.ink} style={{ paddingLeft: 16, paddingRight: 6 }}>
      <T
        w={600}
        sums
        color={c.page}
        maxFontSizeMultiplier={1.2}
        accessibilityRole="timer"
        accessibilityLabel={left ? text.all : first}
      >
        {left ? text[says] : first}
      </T>
      <Press
        onPress={end}
        label={`End. The tablet works as staff again`}
        round={18}
        style={{
          height: 36,
          paddingHorizontal: 14,
          justifyContent: "center",
          backgroundColor: "rgba(128,128,128,0.35)",
        }}
      >
        <T w={600} color={c.page} maxFontSizeMultiplier={1.2}>
          End
        </T>
      </Press>
    </Box>
  );
}
