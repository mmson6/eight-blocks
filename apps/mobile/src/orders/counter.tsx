import * as w from "@eightblocks/words";
import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { BagPicture } from "../kit/coffee";
import { useBack } from "../kit/go";
import { Icon } from "../kit/icon";
import { Loaded } from "../kit/loaded";
import { Page } from "../kit/page";
import { Press } from "../kit/press";
import { On, T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { paths } from "../paths";
import { shortCoffee } from "../shop/words";
import { renewOrders, useOrder } from "./use-order";

/** At the counter (App 5.7): the name, so large that it is read across it. Everything on it is on the phone already. */
export function CounterScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  useKeepAwake();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.order(number));
  const { width } = useLook();
  const page = useOrder(number);
  const o = page.data;
  if (!o?.pickup)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => <T tone="soft">This order comes by mail.</T>}</Loaded>
      </Page>
    );
  const field = fieldOf(o.items[0]?.look.color);
  const words = o.pickup.name.trim().split(/\s+/);
  const longest = Math.max(...words.map((x) => x.length), 3);
  // As large as the longest word lets it be. Two lines at most stand below each other.
  const size = Math.min(byOs(112, 104), (Math.min(width, 640) - 48) / (longest * 0.6));
  return (
    <On field={field}>
      <View
        style={{
          flex: 1,
          backgroundColor: field.field,
          paddingTop: insets.top + 14,
          paddingBottom: Math.max(insets.bottom, 14) + 8,
          paddingHorizontal: 24,
          justifyContent: "space-between",
        }}
      >
        <Box row spread="between">
          <T k="h2" w={600} tone="soft">
            Pickup for
          </T>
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
          {words.join("\n")}
        </T>
        <Box gap={8}>
          {o.items.map((i) => (
            <Box key={i.id} row gap={16} p={14} round={byOs(30, 26)} bg="rgba(255,255,255,0.45)">
              <BagPicture look={i.look} height={o.items.length > 1 ? 56 : 96} />
              <Box flex>
                <T k="card" color="#15171A">{`${i.quantity} ${shortCoffee(i.name)}`}</T>
                <T color="rgba(21,23,26,0.72)">{`${i.size}, ${w.grind(i.grind)}`}</T>
                {o.items.length === 1 ? <T color="rgba(21,23,26,0.72)">{o.number}</T> : null}
              </Box>
            </Box>
          ))}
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
          <Button kind="plain" onPress={() => router.push(paths.code(number))}>
            They want a code
          </Button>
        </Box>
      </View>
    </On>
  );
}
