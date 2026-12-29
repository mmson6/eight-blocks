import { endItsMe } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { askPulse, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";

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

/** "Ana, 9:41 left": for ten minutes this tablet shows what this person may see (roasters 12.17). */
export function Acting({ name, until }: { readonly name: string; readonly until: string }) {
  const { c } = useLook();
  const { shop } = useShop();
  const left = useLeft(until);
  const end = () =>
    void ask(endItsMe, { params: { shop } })
      .catch(() => undefined)
      .then(() => askPulse(shop));
  return (
    <Box row gap={10} h={48} round={24} bg={c.ink} style={{ paddingLeft: 16, paddingRight: 6 }}>
      <T w={600} sums color={c.page} maxFontSizeMultiplier={1.2}>
        {left ? `${w.firstName(name)}, ${left} left` : w.firstName(name)}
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
