import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BelowTheScan, PhoneSigns, ShopPill } from "../kit/bars";
import { ShownByItself } from "../kit/beside";
import { InTab, ListColumn } from "../kit/in-tab";
import { useRoom, useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { SaysNoSignal } from "../shop/no-signal";
import { renewWork } from "../shop/renew";
import { Letters } from "./letters";
import { Lists, useBoxes, useShelf } from "./lists";
import { lookFor, useWords } from "./looked-for";
import { OrderPage } from "./order";
import { BoxAboveTheList, Found } from "./search";
import { BothPage } from "./several";
import { PrintAll } from "./ship";
import { type Shown, show, useShown } from "./shown";

const LISTS: readonly string[] = ["shelf", "ship", "roast", "done"] satisfies readonly Shown[];
/** "/orders?show=ship" opens this list. */
function useAsked(): void {
  const { show: asked } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    if (asked && LISTS.includes(asked)) show(asked as Shown);
  }, [asked]);
}

/** The second tab: people by their names (roasters 3). */
export function OrdersTab() {
  useAsked();
  return <SaysNoSignal>{useShape() === "phone" ? <OnPhone /> : <OnTablet />}</SaysNoSignal>;
}

function OnPhone() {
  const { c, large } = useLook();
  const shown = useShown();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <>
      <Page
        isTab
        scroll={scroll}
        leave="none"
        left={<ShopPill />}
        right={<PhoneSigns />}
        title="Orders"
        gap={10}
        onRefresh={renewWork}
      >
        <Press
          to={paths.find}
          label="Find a name"
          round={byOs(22, 28)}
          style={{
            minHeight: byOs(44, 52),
            borderRadius: byOs(22, 28),
            backgroundColor: byOs(c.fill, c.card),
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
          }}
        >
          <Icon name="search" size={20} color={c.soft} stroke={2} />
          <T k="row" tone="soft">
            Find a name
          </T>
        </Press>
        {/* In very large letters the button and its line would lie over most of the list. */}
        {shown === "ship" && large ? <PrintAll /> : null}
        <Lists />
        {shown === "ship" ? <View style={{ height: large ? 0 : 76 }} /> : <BelowTheScan />}
      </Page>
      {shown === "ship" && !large ? <PrintAll floats /> : null}
      {/* Above the button of the camera, and below the bar. */}
      <Letters scroll={scroll} top={insets.top + 64} bottom={insets.bottom + 156} />
    </>
  );
}

function OnTablet() {
  const words = useWords();
  const shown = useShown();
  const room = useRoom();
  const isWide = useShape() === "wide";
  const scroll = useRef<ScrollViewInstance>(null);
  const list = (
    <View style={{ flex: 1 }}>
      <ListColumn scroll={scroll} foot={shown === "ship" && !words ? <PrintAll /> : undefined}>
        <BoxAboveTheList words={words} onChange={lookFor} />
        {words.trim() ? <Found words={words} /> : <Lists />}
      </ListColumn>
      {words.trim() ? null : <Letters scroll={scroll} top={isWide ? room.top : 12} bottom={room.bottom} />}
    </View>
  );
  return <InTab tab="orders" list={list} first={<First />} />;
}

/** Nobody has chosen a name yet. A wrong name must not stand here with a large button below it. */
function First() {
  const { here, all, sold, keep, roasted } = useShelf();
  const { waits, boxes } = useBoxes();
  const shown = useShown();
  const room = useRoom();
  const scale = useScale();
  const isUpright = useShape() === "upright";
  const [first] = here;
  useHoldsStill(first?.id ?? "nobody");
  const theirs = first?.orders.map((o) => o.number) ?? [];
  if (shown === "shelf" && theirs.length > 0)
    return (
      <ShownByItself value>
        {theirs.length > 1 ? <BothPage numbers={theirs.join("+")} /> : <OrderPage number={theirs[0] ?? ""} />}
      </ShownByItself>
    );
  const [title, sub] = {
    shelf:
      all.length > 0
        ? ["Who is it?", "Tap the name that they say, or scan the code on their phone."]
        : sold.length + keep.length > 0
          ? [
              "Somebody bought a ready bag.",
              "Tap the name, and take the bag away from those that anybody can buy.",
            ]
          : sold.length + roasted.length > 0
            ? [
                "Nothing is on the shelf yet.",
                "Tap a name once their bags stand there. Then they hear that they can come.",
              ]
            : ["Nobody waits for a bag.", null],
    ship:
      waits.length === 0
        ? (boxes.data?.boxes.length ?? 0) > 0
          ? ["Every label is printed.", "Now the boxes only wait for the carrier."]
          : ["No box to send.", "What goes out in a box stands in this list once it is roasted."]
        : [
            `${w.sentence(w.count(waits.length, "box", "boxes"))} to send.`,
            "Print all labels at once, or tap a box to see what goes in.",
          ],
    roast: ["Not roasted yet.", "Tap a name to see the order, or to write to them."],
    done: ["Gone.", "Tap a name to see when it left, and who gave it to them."],
  }[shown];
  const size = 60 * scale;
  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        paddingTop: room.top,
        paddingBottom: room.bottom,
        paddingLeft: 48 * scale + (isUpright ? room.left : 0),
        paddingRight: 48 * scale,
        gap: 14,
      }}
    >
      <T k="first" style={{ fontSize: size, lineHeight: size * 1.08, letterSpacing: -size * 0.035 }}>
        {title}
      </T>
      {sub ? (
        <T k="h3" w={400} tone="soft" style={{ maxWidth: 440 }}>
          {sub}
        </T>
      ) : null}
      {shown === "shelf" && all.length > 0 ? (
        <Box row gap={10} pt={10}>
          <Button to={paths.scan} icon="scan" large narrow>
            Scan a code
          </Button>
          <Button to={paths.code} kind="soft" large narrow>
            Type it
          </Button>
        </Box>
      ) : null}
    </View>
  );
}
