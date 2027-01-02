import { paths as onTheWeb } from "@eightblocks/contracts/paths";
import { webPage } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Qr } from "@eightblocks/phone/kit/qr";
import { Signs } from "@eightblocks/phone/kit/signs";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useBright } from "@eightblocks/phone/platform/bright";
import { useAwake } from "@eightblocks/phone/platform/steady";
import { useLocalSearchParams } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { useOrderAtCounter } from "./use-order";

/** The code, if they ask (App 5.8). White at night, too: it is for the camera of the shop. */
export function CodeScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  useAwake();
  useBright();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.order(number));
  const { width, height } = useLook();
  const page = useOrderAtCounter(number, back);
  const o = page.data;
  if (!o?.pickup)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  const link = `${webPage(onTheWeb.shop(o.shop.slug, `orders/${o.number}`))}?code=${o.pickup.code}`;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#FFFFFF" }}
      contentInsetAdjustmentBehavior="never"
      alwaysBounceVertical={false}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: "center",
        justifyContent: "space-between",
        // In very large letters on a small phone it is longer than the screen.
        gap: 14,
        paddingTop: insets.top + 14,
        paddingBottom: Math.max(insets.bottom, 14) + 12,
        paddingHorizontal: 24,
      }}
    >
      <Signs white={false} />
      <Box row spread="end" style={{ alignSelf: "stretch" }}>
        <Press
          label="Close"
          onPress={back}
          round={24}
          style={{
            width: 48,
            height: 48,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#EFEDE8",
          }}
        >
          <Icon name="close" size={24} color="#15171A" stroke={2} />
        </Press>
      </Box>
      <Qr
        text={link}
        label="The same code for the shop’s camera"
        size={Math.min(300, width - 80, height * 0.38)}
      />
      <T
        k="dateLarge"
        color="#15171A"
        style={{ letterSpacing: 0 }}
        accessibilityRole="header"
        accessibilityLabel={`Pickup code ${o.pickup.code.split("").join(" ")}`}
      >
        {o.pickup.code}
      </T>
      <T color="#60656B" center style={{ maxWidth: 260 }}>
        Works without a signal. The screen is at full brightness.
      </T>
    </ScrollView>
  );
}
