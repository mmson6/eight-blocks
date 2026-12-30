import { type DevicePlace, setThisDevice } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useOffers } from "../shop/offers";
import { askPulse } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

const ALL: readonly { readonly place: DevicePlace; readonly icon: IconName; readonly says: string }[] = [
  {
    place: "counter",
    icon: "people",
    says: "Who is here, and what is on the shelf. It rings when somebody comes.",
  },
  {
    place: "roaster",
    icon: "flame",
    says: "The next batch, as large as the screen. When somebody comes, a line says so, without a sound.",
  },
  {
    place: "packing",
    icon: "orders",
    says: "The bags in the order in which you grind. It prints stickers and labels.",
  },
  { place: "all", icon: "today", says: "It opens with Today, and rings when somebody comes." },
];

/** It opens with what is needed there, and rings or stays quiet (12.3). */
export function PlacePage() {
  const { c } = useLook();
  const { shop } = useShop();
  const tablet = useTablet();
  const insets = useSafeAreaInsets();
  const shape = useShape();
  const router = useRouter();
  const back = useBack(paths.today);
  const { wrong, run } = usePress();
  const [chosen, setChosen] = useState<DevicePlace | null>(null);
  const { pickup } = useOffers();
  const isPhone = shape === "phone";
  const isFirst = tablet !== null && tablet.place === null;
  const on = chosen ?? tablet?.place ?? (pickup ? "counter" : "packing");
  const choose = (place: DevicePlace) => {
    feel.tick();
    setChosen(place);
    void run(async () => {
      await ask(setThisDevice, { params: { shop }, body: { place } });
      await askPulse(shop);
      // The first time it asks next whether somebody hears it. Later only its place has changed.
      if (isFirst) router.replace(paths.ring);
      else back();
    });
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          gap: isPhone ? 14 : 26,
          paddingTop: insets.top + (isPhone ? 64 : 58),
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: isPhone ? 18 : 56,
        }}
      >
        <Box gap={6} style={{ paddingRight: isPhone ? 0 : 80 }}>
          <T k="h1" style={isPhone ? {} : { fontSize: 46, lineHeight: 50, letterSpacing: -1.3 }}>
            Where will it be?
          </T>
          <T k="body" tone="soft">
            {isPhone
              ? "It opens with what is needed there. You can change it later."
              : "It opens with what is needed there. You can change it later: tap its place at the top right."}
          </T>
        </Box>
        <Wrong>{wrong}</Wrong>
        <View
          role="radiogroup"
          aria-label="Where will it be?"
          style={{
            flexGrow: 1,
            flexDirection: isPhone ? "column" : "row",
            flexWrap: "wrap",
            gap: isPhone ? 10 : 16,
          }}
        >
          {ALL.filter((x) => pickup || x.place !== "counter").map((x) => {
            const is = on === x.place;
            const [ground, ink, soft] = is ? [c.now, c.onNow, c.softNow] : [c.card, c.ink, c.soft];
            return (
              <Press
                key={x.place}
                role="radio"
                on={is}
                feel="card"
                round={CARD_ROUND * 1.2}
                busy={chosen === x.place}
                onPress={() => choose(x.place)}
                style={{
                  backgroundColor: ground,
                  padding: isPhone ? 18 : 28,
                  gap: isPhone ? 10 : 18,
                  justifyContent: "space-between",
                  ...(isPhone ? {} : { flexBasis: "46%", flexGrow: 1, minHeight: 210 }),
                }}
              >
                <Icon name={x.icon} size={isPhone ? 28 : 42} color={ink} stroke={1.9} />
                <Box gap={4}>
                  <T k={isPhone ? "card" : "h2"} color={ink}>
                    {w.DEVICE_PLACES[x.place]}
                  </T>
                  <T k={isPhone ? "small" : "body"} color={soft}>
                    {x.says}
                  </T>
                </Box>
              </Press>
            );
          })}
        </View>
      </ScrollView>
      {isFirst ? null : (
        <View style={{ position: "absolute", top: insets.top + 10, right: isPhone ? 14 : 40 }}>
          <Round icon="close" label="Close" onPress={back} ground="fill" />
        </View>
      )}
    </View>
  );
}
