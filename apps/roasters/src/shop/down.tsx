import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAtRest } from "../counter/at-rest";
import { useAsleep } from "../counter/touch";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { askPulse, lastRightAt, useTrouble } from "./pulse";
import { useShop } from "./shop";

/**
 * There is internet, and our server has been silent for half a minute (10.5). It lies over Today, and never over somebody who is in the middle of
 * something: there the card above the list says it. null: we are there, or they have read it.
 */
export function useDownPage(): ReactNode {
  const isDown = useTrouble() === "down";
  const [isRead, setIsRead] = useState(false);
  const isAtRest = useAtRest();
  const isDark = useAsleep();
  useEffect(() => {
    if (!isDown) setIsRead(false);
  }, [isDown]);
  if (!isDown || isRead || isDark || !isAtRest) return null;
  return <Down onClose={() => setIsRead(true)} />;
}

function Down({ onClose }: { readonly onClose: () => void }) {
  const { c } = useLook();
  const { shop, work, worksThere } = useShop();
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  const go = useGo();
  const [isAsking, setIsAsking] = useState(false);
  const at = lastRightAt();
  const since = at === null ? undefined : `As of ${w.time(new Date(at).toISOString(), work.timeZone)}`;
  const open = (to: typeof paths.orders) => () => {
    onClose();
    go(to);
  };
  const again = async () => {
    setIsAsking(true);
    await askPulse(shop);
    setIsAsking(false);
  };
  return (
    <View
      role="alertdialog"
      aria-label="It is us, not you."
      accessibilityViewIsModal
      style={{ position: "absolute", inset: 0, backgroundColor: c.page }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: isPhone ? "flex-start" : "center",
          alignItems: "center",
          paddingTop: insets.top + (isPhone ? 64 : 40),
          paddingBottom: Math.max(insets.bottom, 14) + 14,
          paddingHorizontal: isPhone ? 18 : 48,
        }}
      >
        <Box gap={16} style={{ width: "100%", maxWidth: 640, flexGrow: isPhone ? 1 : 0 }}>
          <Tile icon="warning" shade="amber" size={isPhone ? 60 : 100} />
          <T k="h1" style={isPhone ? {} : { fontSize: 60, lineHeight: 66, letterSpacing: -1.8 }}>
            It is us, not you.
          </T>
          <T k="body" tone="soft">
            Eight Blocks is down right now, and our alarm has gone off. Your orders are safe.
            {worksThere ? " Hand bags over by name and tap as always: this device keeps it." : ""}
          </T>
          {worksThere ? (
            <Rows inset={62}>
              <Row
                title="Who can pick up today"
                sub={since}
                picture={<Tile icon="people" />}
                onPress={open(paths.orders)}
              />
              <Row
                title="Today’s roast plan"
                sub={since}
                picture={<Tile icon="flame" />}
                onPress={open(paths.roast)}
              />
            </Rows>
          ) : null}
          <T k="small" tone="soft">
            It tries again by itself, and this page goes as soon as we are back.
          </T>
          {isPhone ? <View style={{ flexGrow: 1 }} /> : null}
          <Box row gap={10}>
            <Button kind="soft" large flex busy={isAsking} onPress={() => void again()}>
              Try again
            </Button>
            <Button kind="soft" large flex onPress={onClose}>
              Close
            </Button>
          </Box>
        </Box>
      </ScrollView>
    </View>
  );
}
