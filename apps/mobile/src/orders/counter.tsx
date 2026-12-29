import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useAwake } from "@eightblocks/phone/platform/steady";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { renewOrders, useOrderAtCounter } from "./use-order";
import { linesOfName, paidLine } from "./words";

/** At the counter (App 5.7): the name, so large that it is read across it. Everything on it is on the phone already. */
export function CounterScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  useAwake();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.order(number));
  const { width, height } = useLook();
  const page = useOrderAtCounter(number, back);
  const o = page.data;
  if (!o?.pickup)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => <T tone="soft">This order comes by mail.</T>}</Loaded>
      </Page>
    );
  const field = fieldOf(o.items[0]?.look.color);
  const lines = linesOfName(o.pickup.name);
  const longest = Math.max(...lines.map((x) => x.length), 3);
  // As large as the longest line lets it be, and all of them together no higher than what is left between the rest.
  const size = Math.min(
    byOs(112, 104),
    (Math.min(width, PAGE_WIDTH) - 48) / (longest * 0.6),
    (height * 0.42) / lines.length,
  );
  return (
    <On field={field}>
      <View
        style={{
          flex: 1,
          backgroundColor: field.field,
          paddingTop: insets.top + 14,
          paddingBottom: Math.max(insets.bottom, 14) + 8,
          paddingHorizontal: Math.max(24, (width - PAGE_WIDTH) / 2),
          justifyContent: "space-between",
        }}
      >
        <Box row spread="between" at="start" gap={12}>
          <Box flex>
            <T k="h2" w={600} tone="soft">
              Pickup for
            </T>
            {o.shop.pickupNote ? <T tone="soft">{o.shop.pickupNote}</T> : null}
          </Box>
          <Press
            label="Close"
            onPress={back}
            round={24}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.35)",
            }}
          >
            <Icon name="close" size={24} color={field.ink} stroke={2} />
          </Press>
        </Box>
        <T
          k="hero"
          accessibilityRole="header"
          maxFontSizeMultiplier={1}
          style={{ fontSize: size, lineHeight: size * 0.96, letterSpacing: -size * 0.05 }}
        >
          {lines.join("\n")}
        </T>
        <Box gap={8}>
          {o.items.map((i) => (
            <Box key={i.id} row gap={16} p={14} round={byOs(30, 26)} bg="rgba(255,255,255,0.45)">
              <BagPicture look={i.look} height={o.items.length > 1 ? 56 : 96} />
              <Box flex>
                <T k="card" color="#15171A">{`${i.quantity} ${w.shortCoffee(i.name)}`}</T>
                <T color="rgba(21,23,26,0.72)">{`${i.size}, ${w.grind(i.grind)}`}</T>
                {o.items.length === 1 ? (
                  <T w={600} color="#15171A">
                    {paidLine(o)}
                  </T>
                ) : null}
              </Box>
            </Box>
          ))}
          {o.items.length > 1 ? (
            <T w={600} color="#15171A" style={{ paddingHorizontal: 14 }}>
              {paidLine(o)}
            </T>
          ) : null}
        </Box>
        <Box gap={8}>
          <Button
            kind="dark"
            onPress={() => {
              void renewOrders();
              back();
            }}
          >
            Got it
          </Button>
          <Button kind="plain" to={paths.code(number)}>
            They want a code
          </Button>
        </Box>
      </View>
    </On>
  );
}
