import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNow } from "../kit/clock";
import { useShape } from "../kit/shape";
import { takeBack, useClock } from "./leaves";

/** The line of a ring at the top of a tablet. This one stands below it, because its seconds run. */
const RING = 76;
/** On a phone the tabs stay below it, and the large round button for the code of a customer as well: who comes in the meantime waits for nobody. */
const TABS = byOs(72, 88);
const SCAN = 80;

/**
 * "We ask Dan in 8 seconds." It stands above every page, so whoever sees the mistake on the next page still can take it back (10.6). null:
 * nothing waits.
 */
export function useLeavesBar(isBelowRing: boolean): ReactNode {
  const one = useClock();
  useNow(one ? 250 : null);
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  if (!one) return null;
  const left = Math.max(1, Math.ceil((one.goesAt - Date.now()) / 1000));
  return (
    <View
      key={one.id}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        ...(isPhone
          ? { left: 14, right: 14, bottom: Math.max(insets.bottom, 14) + TABS + SCAN }
          : { left: 24, right: 24, top: insets.top + 12 + (isBelowRing ? RING : 0) }),
      }}
    >
      <On field={{ field: c.now, ink: c.onNow, soft: c.softNow }}>
        <Box
          row
          gap={12}
          role="status"
          // It was said once when it began. Nobody wants to hear every second.
          aria-live="off"
          bg={c.now}
          round={34}
          style={{
            paddingLeft: isPhone ? 22 : 26,
            paddingRight: isPhone ? 8 : 12,
            paddingVertical: isPhone ? 8 : 11,
            boxShadow: "0px 14px 40px rgba(0,0,0,0.3)",
          }}
        >
          <Box flex gap={1}>
            <T w={700} color={c.onNow} sums>
              {`${one.says} in ${w.count(left, "second")}.`}
            </T>
            <T k="small" color={c.softNow}>
              After that it cannot be taken back.
            </T>
          </Box>
          <Button kind="white" small={!isPhone} narrow onPress={takeBack}>
            Undo
          </Button>
        </Box>
      </On>
    </View>
  );
}
