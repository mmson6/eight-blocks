import { SITE } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { useBack } from "@eightblocks/phone/kit/go";
import { TroubleCard, Waiting } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Qr } from "@eightblocks/phone/kit/qr";
import { Round } from "@eightblocks/phone/kit/round";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { mayNotify } from "@eightblocks/phone/platform/notices";
import { zoneHere } from "@eightblocks/phone/platform/now";
import { useAwake } from "@eightblocks/phone/platform/steady";
import * as w from "@eightblocks/words";
import { useCallback } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Hint } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useGoOn } from "./go-in";
import { inTwo, type KindOfDevice, usePairing } from "./pairing";

/** Whoever leads the shop holds their own phone in front of this code, and it belongs to the shop (12.2, 1.7). */
export function PairPage() {
  const goOn = useGoOn();
  // A phone is carried around, so nobody has to say where it stands. It rings with its notices, like the phones of the team.
  const onIn = useCallback(
    async (kind: KindOfDevice) => {
      if (kind === "tablet") return goOn(paths.place);
      goOn((await mayNotify().catch(() => "no")) === "not_asked" ? paths.tellTheShift : paths.today);
    },
    [goOn],
  );
  const { asked, isLost, again } = usePairing(onIn);
  // It lies there until somebody has found the phone of the owner.
  useAwake(true);
  const isPhone = useShape() === "phone";
  const site = (SITE || "https://eightblocks.market").replace(/^https?:\/\//, "");
  const code = isLost ? (
    <TroubleCard
      trouble="no_signal"
      text="A new device needs the internet once, to find its shop."
      again={again}
    />
  ) : asked ? (
    <Code url={asked.url} until={asked.until} />
  ) : (
    <Waiting />
  );
  const steps = (
    <Steps
      all={[
        [
          isPhone
            ? "Open this app there, as an owner or a manager."
            : "Open Eight Blocks for Roasters on your phone.",
        ],
        ["Tap your picture, then “Add a tablet for the shop”."],
        [
          "Hold it in front of this code, and say yes.",
          `The ${isPhone ? "phone" : byOs("iPad", "tablet")} is in right away. It works as staff.`,
        ],
      ]}
    />
  );
  const orElse = asked ? (
    <T k="small" tone="soft">
      {`No ${isPhone ? "second " : ""}phone here? Open ${site}/tablet and type ${inTwo(asked.code)}.`}
    </T>
  ) : null;
  if (isPhone)
    return (
      <Page
        title="Scan it with your own phone."
        sub="Then this one works as staff. It shows no amounts of money, and it stays when somebody leaves."
        home={paths.start}
        gap={16}
      >
        {code}
        {steps}
        {orElse}
      </Page>
    );
  return (
    <OnTablet code={code}>
      <T k="hero" style={{ fontSize: 50, lineHeight: 54, letterSpacing: -1.5 }}>
        Scan it with your phone.
      </T>
      {steps}
      <Hint icon="lock">
        Nobody types a password on a device that everybody touches. Owners and managers can add it, and sign
        it out from anywhere.
      </Hint>
      {orElse}
    </OnTablet>
  );
}

function Code({ url, until }: { readonly url: string; readonly until: string }) {
  const isPhone = useShape() === "phone";
  const { height, width } = useLook();
  const size = isPhone ? Math.min(230, width - 130) : Math.min(380, height * 0.42);
  return (
    <Box
      at="center"
      gap={14}
      p={isPhone ? 20 : 32}
      bg="#FFFFFF"
      round={CARD_ROUND * (isPhone ? 1 : 1.4)}
      style={{ alignSelf: "center" }}
    >
      <Qr text={url} label="Code of this device" size={size} />
      <T k="small" color="#5C6066">
        {`Works until ${w.time(until, zoneHere())}`}
      </T>
    </Box>
  );
}

function Steps({ all }: { readonly all: readonly (readonly [title: string, sub?: string])[] }) {
  const { c } = useLook();
  return (
    <Box gap={14}>
      {all.map(([title, sub], i) => (
        <Box key={title} row at="start" gap={14}>
          <Box w={32} h={32} round={16} bg={c.ink} at="center" spread="center">
            <T k="small" w={700} color={c.page} maxFontSizeMultiplier={1}>
              {String(i + 1)}
            </T>
          </Box>
          <Box flex gap={2} pt={3}>
            <T k="body" w={600}>
              {title}
            </T>
            {sub ? (
              <T k="small" tone="soft">
                {sub}
              </T>
            ) : null}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function OnTablet({
  code,
  children,
}: {
  readonly code: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const isWide = useShape() === "wide";
  const leave = useBack(paths.start);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          flexDirection: isWide ? "row" : "column",
          alignItems: "center",
          justifyContent: "center",
          gap: isWide ? 72 : 36,
          paddingTop: insets.top + 76,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 48,
        }}
      >
        {code}
        <Box gap={22} style={{ width: isWide ? 480 : "100%", maxWidth: 560 }}>
          {children}
        </Box>
      </ScrollView>
      <View style={{ position: "absolute", top: insets.top + 20, left: 36 }}>
        <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={leave} ground="fill" />
      </View>
    </View>
  );
}
