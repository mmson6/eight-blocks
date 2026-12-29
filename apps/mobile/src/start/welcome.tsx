import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Logo } from "@eightblocks/phone/kit/logo";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OwnBag } from "../kit/own-bags";
import { paths } from "../paths";

/** The first thing somebody sees (App 1.3). */
export function WelcomeScreen() {
  const field = fieldOf("peach");
  const insets = useSafeAreaInsets();
  const { text } = useLook();
  const { height, width } = useWindowDimensions();
  // On a small phone the bags give way, never the words.
  const bag = Math.min(312, Math.max(180, height * 0.355));
  /** On a phone the outer bags leave the picture. On a wide screen they stay beside the one in the middle. */
  const beside = Math.max(-46, width / 2 - 330);
  return (
    <On field={field}>
      <View style={{ flex: 1, backgroundColor: field.field, overflow: "hidden" }}>
        <Box gap={22} px={24} style={{ paddingTop: insets.top + 20 }}>
          <Logo height={24} name={field.ink} />
          <T
            k="h1"
            style={{
              fontSize: byOs(42, 40) * Math.min(text, 1.2),
              lineHeight: byOs(46, 46) * Math.min(text, 1.2),
            }}
            maxFontSizeMultiplier={1.2}
          >
            {"Fresh coffee,\nwith a date on it."}
          </T>
        </Box>
        <Box flex spread="center" at="center">
          <OwnBag
            of="nyeri"
            height={bag * 0.81}
            style={{ position: "absolute", left: beside, transform: [{ rotate: "-9deg" }] }}
          />
          <OwnBag
            of="pink"
            height={bag * 0.81}
            style={{ position: "absolute", right: beside, transform: [{ rotate: "9deg" }] }}
          />
          <OwnBag of="guji" height={bag} />
        </Box>
        <Box
          gap={6}
          px={20}
          style={{
            alignSelf: "center",
            width: Math.min(width, 480),
            paddingBottom: Math.max(insets.bottom, 14) + 4,
          }}
        >
          <Button kind="dark" to={paths.where}>
            Get started
          </Button>
          <Button kind="plain" to={paths.signin("/")}>
            I have an account
          </Button>
        </Box>
      </View>
    </On>
  );
}
