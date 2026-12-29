import type { CoffeeLook } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Ring } from "@eightblocks/phone/kit/marks";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";

/** While the bank thinks (App 4.17). There is nothing to press, so nobody pays twice. */
export function PayingNow({
  cents,
  look,
}: {
  readonly cents: number;
  readonly look: CoffeeLook | undefined;
}) {
  const { c } = useLook();
  return (
    <View style={{ flex: 1, backgroundColor: c.page }} accessibilityLiveRegion="assertive">
      <Box flex at="center" spread="center" gap={26}>
        <Turning look={look} />
        <Box gap={10} at="center">
          <T k="h2">{`Paying ${w.usd(cents)}`}</T>
          <T tone="soft">Do not close the app</T>
        </Box>
      </Box>
    </View>
  );
}

/** The bag in a ring that turns: something is on its way. */
export function Turning({ look }: { readonly look: CoffeeLook | undefined }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);
  return (
    <Box w={96} h={96} at="center" spread="center">
      <Animated.View
        style={{
          position: "absolute",
          transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
        }}
      >
        <Ring part={0.7} size={96} />
      </Animated.View>
      {look ? <Thumb look={look} size={60} circle /> : null}
    </Box>
  );
}
