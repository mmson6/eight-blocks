import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { SaidAbove } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { useUnsent } from "../taps/leaves";
import { useTaps } from "../taps/queue";
import { lastRightAt, useTrouble } from "./pulse";
import { useShop } from "./shop";

/** "1:02 pm", or with its day when that was another one. */
function useSince(): string | null {
  const { work } = useShop();
  const at = lastRightAt();
  if (at === null) return null;
  return w.timeOrDay(new Date(at), work.timeZone, work.today);
}

/**
 * Nobody answers (10.1). It says from when the list is, and that everything goes on: what somebody taps is kept here. Stands above the lists,
 * and nothing stands there as long as all is well.
 */
export function NoSignalCard() {
  const { c } = useLook();
  const trouble = useTrouble();
  const since = useSince();
  const n = useTaps().filter((t) => !t.isDone).length + useUnsent();
  if (trouble === null) return null;
  const saved =
    n === 0
      ? "What you tap is saved here and gets"
      : `${w.count(n, "tap")} ${n === 1 ? "is" : "are"} saved here and ${n === 1 ? "gets" : "get"}`;
  return (
    <On field={{ field: c.now, ink: c.onNow, soft: c.softNow }}>
      <Press
        to={trouble === "down" ? paths.shopAt("help") : paths.helpWith("internet")}
        feel="card"
        round={CARD_ROUND}
        style={{ backgroundColor: c.now, padding: 16, flexDirection: "row", gap: 13 }}
      >
        <Icon name={trouble === "down" ? "warning" : "noSignal"} size={22} color={c.onNow} />
        <Box flex gap={2}>
          <T w={600} color={c.onNow} accessibilityLiveRegion="polite">
            {[
              trouble === "down" ? "It is us, not you." : "No signal.",
              since ? `Last updated at ${since}.` : "",
            ]
              .filter(Boolean)
              .join(" ")}
          </T>
          <T k="small" color={c.softNow}>
            {`Hand over as always. ${saved} sent by itself.`}
          </T>
          <T k="small" w={600} color={c.onNow} style={{ paddingTop: 5 }}>
            {trouble === "down" ? "Help" : "What can I do?"}
          </T>
        </Box>
      </Press>
    </On>
  );
}

/** Around the lists above which this card stands. Their own lines about it stay away then. */
export function SaysNoSignal({ children }: { readonly children: ReactNode }) {
  const trouble = useTrouble();
  return <SaidAbove value={trouble !== null}>{children}</SaidAbove>;
}
