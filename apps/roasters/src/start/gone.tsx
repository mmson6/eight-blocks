import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Instead } from "@eightblocks/phone/kit/go";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { keep } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useWasAt } from "../shop/was-at";
import { useGoOn } from "./go-in";

/**
 * This device worked for a shop a moment ago, and does not anymore (10.3): somebody is off the team, somebody has signed the tablet out from far
 * away, or the sign-in has ended. What it knew of the shop is gone already.
 */
export function GonePage() {
  const { c } = useLook();
  const me = useMe();
  const was = useWasAt();
  const goOn = useGoOn();
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  if (!was) return <Instead to={me?.shops.length ? paths.today : me ? paths.none : paths.start} />;
  // Somebody has taken it back in the meantime.
  if (me?.shops.some((s) => s.slug === was.slug)) return <Instead to={paths.today} />;
  const shop = w.shortShop(was.name);
  const what = was.device === "phone" ? "phone" : byOs("iPad", "tablet");
  const on = (to: typeof paths.start) => () => {
    keep("was_at", null);
    goOn(to);
  };
  const [title, text, button, next] = was.device
    ? ([
        `Somebody signed this ${what} out.`,
        `${shop}’s orders and names are gone from it. If that is a mistake, add it again with the phone of an owner or a manager.`,
        "Add it again",
        paths.pair,
      ] as const)
    : me
      ? ([
          `You are no longer on the team of ${shop}.`,
          "Its orders and customers are gone from this phone. If that is a mistake, ask its owner.",
          me.shops.length > 0 ? "Go on" : "Use another email",
          me.shops.length > 0 ? paths.today : paths.none,
        ] as const)
      : ([
          `You are signed out of ${shop}.`,
          "Its orders and customers are gone from this phone. Sign in, and they are here again.",
          "Sign in again",
          paths.start,
        ] as const);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: "center",
          justifyContent: isPhone ? "flex-start" : "center",
          paddingTop: insets.top + (isPhone ? 90 : 40),
          paddingBottom: Math.max(insets.bottom, 14) + 14,
          paddingHorizontal: isPhone ? 18 : 48,
        }}
      >
        <Box gap={16} style={{ width: "100%", maxWidth: 660, flexGrow: isPhone ? 1 : 0 }}>
          <Tile
            icon={was.device === "phone" ? "phone" : was.device ? "tablet" : "person"}
            size={isPhone ? 60 : 100}
          />
          <T k="h1" style={isPhone ? {} : { fontSize: 60, lineHeight: 66, letterSpacing: -1.8 }}>
            {title}
          </T>
          <T k="body" tone="soft">
            {text}
          </T>
          {isPhone ? <View style={{ flexGrow: 1 }} /> : null}
          <Button large narrow={!isPhone} onPress={on(next)}>
            {button}
          </Button>
        </Box>
      </ScrollView>
    </View>
  );
}
