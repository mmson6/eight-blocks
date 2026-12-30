import { tooOld } from "@eightblocks/phone/api/too-old";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Cup } from "@eightblocks/phone/kit/logo";
import { On, T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { STORE_NAME, STORE_PAGE } from "@eightblocks/phone/platform/store-page";
import type { ReactNode } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAsleep } from "../counter/touch";
import { useShape } from "../kit/shape";
import { useWork } from "../today/work";
import { serverNow } from "./pulse";
import { useMaybeShop } from "./shop";

const HOUR = 3_600_000;
const LATER = 4 * HOUR;
const openTheStore = () => void Linking.openURL(STORE_PAGE).catch(() => undefined);
const CAN = "You can still hand over, roast, pack and stop a coffee.";

/**
 * Our server does not take everything from this version any more (10.4). What somebody needs at the counter still works, so nobody has to do it
 * now. null: it is new enough, or they have said "Later".
 */
export function useOldVersion(): ReactNode {
  const { is } = tooOld.useNow();
  const [later, setLater] = useKept<number>("update_later", 0);
  const isHere = useMaybeShop() !== null;
  const isDark = useAsleep();
  if (!is || isDark || later > serverNow()) return null;
  return isHere ? <Says onLater={setLater} /> : null;
}

function Says({ onLater }: { readonly onLater: (until: number) => void }) {
  const isPhone = useShape() === "phone";
  const closes = useWork().day.data?.closing?.at;
  const now = serverNow();
  // After closing nobody stands at the counter, and the minute that it takes disturbs nobody.
  const until = closes && Date.parse(closes) > now ? Date.parse(closes) : now + LATER;
  return isPhone ? (
    <OnPhone onLater={() => onLater(now + LATER)} />
  ) : (
    <OnTablet onLater={() => onLater(until)} />
  );
}

function OnPhone({ onLater }: { readonly onLater: () => void }) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <View
      role="alertdialog"
      aria-label="This version is old."
      accessibilityViewIsModal
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: c.page,
        paddingTop: insets.top + 64,
        paddingBottom: Math.max(insets.bottom, 14) + 14,
        paddingHorizontal: 18,
        gap: 16,
      }}
    >
      <Box w={76} h={76} round={byOs(20, 38)} bg="#FFFFFF" at="center" spread="center">
        <Cup width={46} />
      </Box>
      <T k="h1">This version is old.</T>
      <T k="body" tone="soft">
        {`${CAN} The rest needs the new one. It takes a minute.`}
      </T>
      <View style={{ flexGrow: 1 }} />
      <Button large onPress={openTheStore}>
        {`Open ${STORE_NAME}`}
      </Button>
      <Button kind="soft" onPress={onLater}>
        Later. There are customers here
      </Button>
    </View>
  );
}

/** A tablet stands in the middle of the work. So it is a line above the page, and the page below it can be used. */
function OnTablet({ onLater }: { readonly onLater: () => void }) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <On field={{ field: c.now, ink: c.onNow, soft: c.softNow }}>
      <Box
        row
        gap={14}
        role="alert"
        bg={c.now}
        round={34}
        style={{
          position: "absolute",
          top: insets.top + 12,
          left: 24,
          right: 24,
          paddingLeft: 26,
          paddingRight: 12,
          paddingVertical: 11,
          boxShadow: "0px 14px 40px rgba(0,0,0,0.3)",
        }}
      >
        <Box flex gap={1}>
          <T w={700} color={c.onNow}>
            This version is old.
          </T>
          <T k="small" color={c.softNow}>
            {CAN}
          </T>
        </Box>
        <Button kind="pale" small narrow onPress={onLater}>
          After we close
        </Button>
        <Button kind="white" small narrow onPress={openTheStore}>
          {`Open ${STORE_NAME}`}
        </Button>
      </Box>
    </On>
  );
}
