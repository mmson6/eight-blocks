import { setThisDevice, type WhenHere, type WhenSold } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box, share } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DARK_AFTER_MS } from "../counter/touch";
import { Choice, Hint, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { registerPhone } from "../out/this-phone";
import { paths } from "../paths";
import { ring } from "../platform/ring-sound";
import { usePrinterByItself } from "../print/sold-by-itself";
import { useOffers } from "../shop/offers";
import { askPulse } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { type OfShop, useTablet } from "../shop/tablet";
import { canRing, useHowItIs } from "../shop/tablet-state";
import { WHEN_HERE } from "../team/this-tablet";
import { useGoOn } from "./go-in";

const WHEN_SOLD: readonly { readonly key: WhenSold; readonly name: string }[] = [
  { key: "once", name: "Ring once" },
  { key: "show", name: "Only show it" },
  { key: "nothing", name: "Not on this one" },
];

/** So that nobody leaves the app by mistake, and nothing private comes up at the counter. All of it is in the settings of the device. */
const stepsToKeep = (what: string): readonly string[] =>
  isIphone
    ? [
        `Accessibility › Guided Access: turn it on. Come back here, and press the button at the top or the side three times. Then the ${what} stays in this app.`,
        "General › Software Update: turn off automatic updates. After one it waits for its passcode, and in the morning nobody hears it. Install them now and then after you close.",
        "Is it signed in with your own Apple account? Then turn off Messages and FaceTime, or your private messages come up at the counter. An account of the shop is better.",
      ]
    : [
        "Security › App pinning: turn it on. Then open the list of your last apps, press our sign above this one, and choose “Pin”.",
        "System › Software update: let it ask before it starts again. After an update it waits for its code, and in the morning nobody hears it.",
        "Is it signed in with your own Google account? Then turn off the notices of your mail and your messages, or they come up at the counter. An account of the shop is better.",
      ];

/** Whether somebody hears it where they work, and what it does when somebody is here (12.4). */
export function RingPage() {
  const tablet = useTablet();
  if (!tablet) return null;
  return <Rings tablet={tablet} />;
}

function Rings({ tablet }: { readonly tablet: OfShop }) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const shape = useShape();
  const isWide = shape === "wide";
  const isPhone = shape === "phone";
  const scale = useScale();
  const goOn = useGoOn();
  const back = useBack(paths.today);
  const how = useHowItIs();
  const [rang, setRang] = useState(false);
  const [isQuiet, setIsQuiet] = useState(false);
  const press = usePress({ aloud: true });
  // Somebody opens the register on the same tablet. Then it rings with a notice, and the tablet asks once whether we may.
  const goOnFromHere = () =>
    void press.run(async () => {
      await registerPhone("ask").catch(() => undefined);
      goOn(paths.today);
    });
  const what = tablet.kind === "phone" ? "phone" : byOs("iPad", "tablet");
  const size = isPhone ? 190 : Math.min(280, 280 * scale);
  const why = !how
    ? null
    : how.goesTo
      ? `Its sound goes to “${how.goesTo}”. Turn that off, or stand it where you work.`
      : !canRing(how)
        ? "Its volume is almost at zero. Turn it up at its edge."
        : null;
  const left = (
    <Box gap={16} style={isWide ? { ...share(0.86), justifyContent: "space-between" } : {}}>
      <Box gap={6}>
        <T k="h1" style={isPhone ? {} : { fontSize: 46, lineHeight: 50, letterSpacing: -1.3 }}>
          Let it ring once.
        </T>
        <T k="body" tone="soft">
          {`Stand where you work when the grinder runs. The sound comes from this ${what}. Too quiet? Turn it up at its edge, or plug a small speaker in.`}
        </T>
      </Box>
      <Box at="center" py={8}>
        <Box w={size * 1.34} h={size * 1.34} round={size} bg={c.fill} at="center" spread="center">
          <Box w={size * 1.17} h={size * 1.17} round={size} bg={c.paleBlue} at="center" spread="center">
            <Press
              feel="card"
              round={size / 2}
              onPress={() => {
                feel.tick();
                ring("here");
                setRang(true);
                setIsQuiet(false);
              }}
              style={{
                width: size,
                height: size,
                backgroundColor: c.blue,
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Icon name="bell" size={size * 0.26} color={c.onBlue} stroke={1.8} />
              <T k="h2" color={c.onBlue}>
                Ring
              </T>
            </Press>
          </Box>
        </Box>
      </Box>
      {isQuiet || why ? (
        <Hint icon="bellOff" shade="amber">
          {why ??
            "Turn the volume up at its edge, and press “Ring” once more. A small speaker on its cable helps beside a grinder."}
        </Hint>
      ) : null}
      <Box row gap={10}>
        <Button large flex busy={press.busy} onPress={goOnFromHere}>
          {rang ? "I hear it" : "Go on"}
        </Button>
        {rang ? (
          <Button kind="soft" large flex onPress={() => setIsQuiet(true)}>
            Too quiet
          </Button>
        ) : null}
      </Box>
    </Box>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          flexDirection: isWide ? "row" : "column",
          gap: isWide ? 52 : 26,
          paddingTop: insets.top + (isPhone ? 64 : 54),
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: isPhone ? 18 : 56,
        }}
      >
        {left}
        <Box gap={14} style={isWide ? share() : {}}>
          <WhatItDoes tablet={tablet} />
        </Box>
      </ScrollView>
      <View style={{ position: "absolute", top: insets.top + 10, right: isPhone ? 14 : 36 }}>
        <Round icon="close" label="Close" onPress={back} ground="fill" />
      </View>
    </View>
  );
}

function WhatItDoes({ tablet: t }: { readonly tablet: OfShop }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const [open, setOpen] = useState<"sold" | "keep" | null>(null);
  const printer = usePrinterByItself();
  const { pickup } = useOffers();
  const set = (body: {
    readonly whenHere?: WhenHere;
    readonly whenSold?: WhenSold;
    readonly printsSold?: boolean;
    readonly staysOn?: boolean;
  }) => {
    feel.tick();
    void run(async () => {
      await ask(setThisDevice, { params: { shop }, body });
      await askPulse(shop);
    });
  };
  const what = t.kind === "phone" ? "phone" : byOs("iPad", "tablet");
  return (
    <>
      {pickup ? (
        <>
          <T k="h2">When somebody is here</T>
          <Rows>
            {(Object.keys(WHEN_HERE) as WhenHere[]).map((whenHere) => (
              <Row
                key={whenHere}
                title={WHEN_HERE[whenHere].name}
                sub={WHEN_HERE[whenHere].sub}
                on={t.whenHere === whenHere}
                busy={busy}
                onPress={() => set({ whenHere })}
              />
            ))}
          </Rows>
        </>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Rows inset={62}>
        <Row
          title="The screen stays on"
          sub={`After ${w.minutesLong(DARK_AFTER_MS / 60_000)} it turns dark and quiet`}
          picture={<Tile icon="sun" />}
          control={
            <Switch
              label="The screen stays on"
              on={t.staysOn}
              off={busy}
              onChange={(staysOn) => set({ staysOn })}
            />
          }
        />
        <Unfold
          title="A ready bag was sold"
          sub="It has to be set aside"
          end={WHEN_SOLD.find((x) => x.key === t.whenSold)?.name}
          picture={<Tile icon="bag" />}
          isOpen={open === "sold"}
          onPress={() => setOpen(open === "sold" ? null : "sold")}
          flush
        >
          {WHEN_SOLD.map((x) => (
            <Row
              key={x.key}
              title={x.name}
              unmarked
              picture={<Choice on={t.whenSold === x.key} />}
              on={t.whenSold === x.key}
              busy={busy}
              onPress={() => set({ whenSold: x.key })}
            />
          ))}
          {isIphone ? (
            <Row
              title="Print its sticker by itself"
              sub={printer ? `On ${printer.name}` : "First choose a printer for stickers, under “Printers”"}
              picture={<Tile icon="tag" />}
              control={
                <Switch
                  label="Print its sticker by itself"
                  on={t.printsSold && printer !== null}
                  off={busy || printer === null}
                  onChange={(printsSold) => set({ printsSold })}
                />
              }
            />
          ) : null}
        </Unfold>
      </Rows>
      <Rows inset={62}>
        <Row title="Printers" picture={<Tile icon="printer" />} to={paths.shopAt("printers")} />
        <Unfold
          title={`Keep the ${what} in this app`}
          sub="Three steps in its settings"
          picture={<Tile icon="lock" />}
          isOpen={open === "keep"}
          onPress={() => setOpen(open === "keep" ? null : "keep")}
        >
          <Box gap={10}>
            {stepsToKeep(what).map((step, i) => (
              <Box key={step} row gap={10}>
                <T k="small" w={600}>
                  {`${i + 1}.`}
                </T>
                <T k="small" tone="soft" style={{ flex: 1 }}>
                  {step}
                </T>
              </Box>
            ))}
            <T k="small" tone="soft">
              {isIphone
                ? "To leave this app again, press the same button three times."
                : "To leave this app again, swipe up from the bottom and hold."}
            </T>
          </Box>
        </Unfold>
      </Rows>
      <T k="small" tone="soft">
        {`${w.DEVICE_PLACES[t.place ?? "all"]}. Everybody on the shift can change this later, behind its name at the top.`}
      </T>
    </>
  );
}
