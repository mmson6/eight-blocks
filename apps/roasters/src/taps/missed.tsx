import { getShopOrder } from "@eightblocks/contracts";
import { OLDEST_TAP_HOURS } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAtRest } from "../counter/at-rest";
import { useAsleep } from "../counter/touch";
import { Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { byServer } from "../shop/server-clock";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { lookedAt, type Missed, tap, useMissed } from "./queue";
import { whyNot } from "./use-tap";
import { orderOf, tapSays } from "./words";

/**
 * Something has waited for a signal, and when it arrived somebody had to look at it (10.2): two people have handed over the same bag, or it did not
 * fit anymore, or it was more than three days old. It lies over Today and the lists, when nobody is in the middle of something. null: all is
 * well.
 */
export function useMissedTap(): ReactNode {
  const [first] = useMissed();
  const isAtRest = useAtRest();
  const isDark = useAsleep();
  if (!first || isDark || !isAtRest) return null;
  return <Look key={first.id} at={first} />;
}

function Look({ at: m }: { readonly at: Missed }) {
  const { c } = useLook();
  const { shop, work } = useShop();
  const insets = useSafeAreaInsets();
  const isPhone = useShape() === "phone";
  const go = useGo();
  const tablet = useTablet();
  const [isBusy, setIsBusy] = useState(false);
  const number = m.is === "tap" ? orderOf(m.tap) : m.number;
  const isLate = m.is === "tap" && m.isLate;
  const order = useAsk(
    getShopOrder,
    { params: { shop, number: number ?? "" } },
    { when: number !== null },
  ).data;
  const name = order ? w.shortName(order.name) : null;
  const first = name ? w.firstName(name) : null;
  const isTwice = m.code === "twice";
  const before = order?.history.findLast((h) => h.what === "handed_over");
  const when = (at: string | number) => w.timeOrDay(new Date(at), work.timeZone, work.today);
  const who = tablet ? (tablet.kind === "phone" ? "This phone" : byOs("This iPad", "This tablet")) : "You";
  const close = () => lookedAt(m.id);
  const again = async () => {
    if (m.is !== "tap") return;
    setIsBusy(true);
    const says = await tap(shop, m.tap);
    close();
    say(says.is === "no" ? whyNot(says.code) : "Saved.");
  };
  const title = isTwice
    ? `Two of you handed over ${first ? `${first}’s` : "the same"} bag.`
    : isLate
      ? "Did this happen?"
      : m.is === "words"
        ? "This did not go out."
        : "One tap does not fit anymore.";
  const buttons = isTwice ? (
    <>
      <Button large onPress={close}>
        It was the same bag
      </Button>
      <Button
        kind="soft"
        large
        onPress={() => {
          close();
          go(paths.closing);
          say("Look whose bag is not on the shelf anymore.");
        }}
      >
        {`I gave ${first ?? "them"} another bag`}
      </Button>
    </>
  ) : isLate ? (
    <>
      <Button large busy={isBusy} onPress={() => void again()}>
        Yes, it happened
      </Button>
      <Button kind="soft" large onPress={close}>
        No, leave it
      </Button>
    </>
  ) : (
    <>
      {number ? (
        <Button
          large
          onPress={() => {
            close();
            go(paths.order(number));
          }}
        >
          Look at the order
        </Button>
      ) : null}
      <Button kind={number ? "soft" : "main"} large onPress={close}>
        I have seen it
      </Button>
    </>
  );
  const page = (
    <Box gap={16} style={isPhone ? { flexGrow: 1 } : {}}>
      <T k="h1">{title}</T>
      <T k="body" tone="soft">
        {isLate
          ? `It was tapped more than ${w.daysLong(OLDEST_TAP_HOURS / 24)} ago, and it has arrived only now. So we ask once.`
          : m.is === "words"
            ? "It waited on this device, and by then it did not fit anymore:"
            : "You are online again. Everything is sent, and one thing needs a look:"}
      </T>
      <Box row gap={14} p={16} bg={c.card} round={CARD_ROUND}>
        <Tile icon={number ? "bag" : "info"} shade={isTwice ? "blue" : "amber"} size={52} />
        <Box flex gap={1}>
          <T k="card">{m.is === "words" ? m.says : (name ?? tapSays(m.tap, null))}</T>
          {isTwice && before ? (
            <T k="small" tone="soft">
              {`${before.by && before.by !== "customer" ? w.whoTapped(before.by) : "Somebody"} at ${when(before.at)}`}
            </T>
          ) : null}
          {!isTwice && name && m.is === "tap" ? (
            <T k="small" tone="soft">
              {tapSays(m.tap, first)}
            </T>
          ) : null}
          <T k="small" tone="soft">
            {`${who} at ${when(byServer(m.at))}${m.is === "tap" ? ", without a signal" : ""}`}
          </T>
        </Box>
      </Box>
      <Hint icon="info">
        {isTwice
          ? `It counts once. If you gave ${first ?? "them"} a bag that belongs to somebody else, we find out whose it was.`
          : isLate
            ? "“Yes” saves it with the hour that it is now."
            : whyNot(m.code)}
      </Hint>
      {isPhone ? <View style={{ flexGrow: 1 }} /> : null}
      <Box gap={9}>{buttons}</Box>
    </Box>
  );
  if (isPhone)
    return (
      <View
        role="alertdialog"
        aria-label={title}
        accessibilityViewIsModal
        style={{ position: "absolute", inset: 0, backgroundColor: c.page }}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 44,
            paddingBottom: Math.max(insets.bottom, 14) + 14,
            paddingHorizontal: 18,
          }}
        >
          {page}
        </ScrollView>
      </View>
    );
  return (
    <View
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.42)",
        alignItems: "center",
        justifyContent: "center",
        padding: 40,
      }}
    >
      <Box
        role="alertdialog"
        aria-label={title}
        accessibilityViewIsModal
        p={30}
        bg={c.sheet}
        round={byOs(40, 32)}
        style={{ width: "100%", maxWidth: 640 }}
      >
        {page}
      </Box>
    </View>
  );
}
