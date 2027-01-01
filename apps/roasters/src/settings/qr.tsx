import { getShopCode } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Qr } from "@eightblocks/phone/kit/qr";
import { Signs } from "@eightblocks/phone/kit/signs";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useBright } from "@eightblocks/phone/platform/bright";
import * as w from "@eightblocks/words";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Hint } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

const INK = "#15171A";
const SOFT = "#5C6066";
/** So wide are the words beside the code on a tablet that lies. */
const BESIDE = 420;
/** "eightblocks.market/bluedoor" */
const shortOf = (url: string): string => url.replace(/^https?:\/\//, "").replace(/\?.*$/, "");

/** Whoever comes through this code is a customer of the shop for good (8.12). It is white by night, too, because a camera has to read it. */
export function QrPage() {
  const { shop, can } = useShop();
  const insets = useSafeAreaInsets();
  const { width, height } = useLook();
  const back = useBack(paths.shop);
  const shape = useShape();
  const [isWide, isPhone] = [shape === "wide", shape === "phone"];
  const of = useAsk(getShopCode, { params: { shop } }, { keep: true, fresh: 300 });
  useBright();
  const { url = null, scans = null } = of.data ?? {};
  const size = isWide ? Math.min(height * 0.72, width * 0.44) : Math.min(width - 72, height * 0.44, 420);
  const title = (
    <T
      k="hero"
      color={INK}
      center={!isWide}
      style={{ fontSize: isPhone ? 34 : 52, lineHeight: isPhone ? 39 : 57 }}
    >
      {isWide ? "Scan it once.\nOrder from\nanywhere." : "Scan it once.\nOrder from anywhere."}
    </T>
  );
  // It stays in one line, whatever the name of the shop is: people type it.
  const line = shortOf(url ?? "");
  const most = (isWide ? BESIDE : width - 48) / (line.length * 0.58);
  const letter = Math.min(isPhone ? 20 : 26, most);
  const address = url ? (
    <T
      k="h3"
      color={INK}
      center={!isWide}
      maxFontSizeMultiplier={Math.min(1.6, most / letter)}
      style={{ fontSize: letter, lineHeight: Math.round(letter * 1.3) }}
    >
      {line}
    </T>
  ) : null;
  // On a tablet of the shop customers read this page. This line is for whoever leads the shop.
  const note = can.manager ? (
    <Hint icon="check">
      {[
        "Whoever comes through this code is your customer for good. You pay us nothing for them.",
        scans ? `${w.sentence(w.count(scans, "time"))} in the last thirty days.` : "",
      ].join(" ")}
    </Hint>
  ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <Signs white={false} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: "center",
          justifyContent: isWide ? "center" : "flex-start",
          flexDirection: isWide ? "row" : "column",
          gap: isWide ? 64 : 22,
          paddingTop: insets.top + (isWide ? 70 : 84),
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: 24,
        }}
      >
        {url ? (
          isWide ? (
            <>
              <Qr text={url} label="Code of this shop" size={size} signed />
              <Box gap={20} style={{ width: BESIDE }}>
                {title}
                {address}
                {note}
              </Box>
            </>
          ) : (
            <>
              {title}
              <Qr text={url} label="Code of this shop" size={size} signed />
              {address}
              <View style={{ flexGrow: 1 }} />
              <View style={{ width: "100%", maxWidth: 520 }}>{note}</View>
            </>
          )
        ) : of.data ? (
          <Box gap={14} at="center" style={{ maxWidth: 380 }}>
            <T k="h1" color={INK} center>
              Your short address is not chosen yet.
            </T>
            <T k="body" color={SOFT} center>
              {can.manager
                ? "It is printed on cards and bags, so you choose it once and for good."
                : "The owner chooses it once. Then the code stands here."}
            </T>
            {can.manager ? <Button to={paths.web("/links")}>Choose it</Button> : null}
          </Box>
        ) : (
          <StillComing of={[of]} />
        )}
      </ScrollView>
      <Press
        label="Close"
        onPress={back}
        round={24}
        style={{
          position: "absolute",
          top: insets.top + 12,
          left: 18,
          width: 48,
          height: 48,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#ECEBE7",
        }}
      >
        <Icon name="close" size={22} color={INK} stroke={2.2} />
      </Press>
    </View>
  );
}
