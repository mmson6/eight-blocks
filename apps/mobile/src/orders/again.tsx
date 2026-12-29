import { buyItAgain, listNotes, type Order } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { OFFS, type Off } from "../problems/taste";
import { renewOrders, useOrder } from "./use-order";

/** "Would you buy it again?" (App 5.28), and after a "Not for me": what was off (5.43). */
export function AgainScreen() {
  const { number = "", item, not } = useLocalSearchParams<{ number: string; item?: string; not?: string }>();
  const page = useOrder(number);
  const back = useBack(paths.order(number));
  const [isNot, setIsNot] = useState(not === "1");
  const o = page.data;
  const about = o?.items.find((i) => i.id === (item ?? o.askAbout)) ?? o?.items[0];
  if (!o || !about)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return isNot ? (
    <WhatWasOff order={o} item={about} back={not === "1" ? back : () => setIsNot(false)} />
  ) : (
    <Ask order={o} item={about} onNot={() => setIsNot(true)} />
  );
}

interface About {
  readonly order: Order;
  readonly item: Order["items"][number];
}
/** The newest answer counts, so nobody can be too late for it. */
export function useTasteAnswer({ order: o, item }: About) {
  const press = usePress();
  const save = (answer: { again: boolean; because?: Off | null; note?: string | null }) =>
    press.run(async () => {
      await ask(buyItAgain, { params: { number: o.number }, body: { item: item.id, ...answer } });
      feel.done();
      await Promise.all([renewOrders(), renew(listNotes)]);
    });
  return { ...press, save };
}

function Ask({ order: o, item, onNot }: About & { readonly onNot: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.order(o.number));
  const { height, width } = useLook();
  const field = fieldOf(item.look.color);
  const { busy, wrong, save } = useTasteAnswer({ order: o, item });
  const yes = async () => {
    if (await save({ again: true })) router.replace(paths.kept(o.number, item.id));
  };
  return (
    <On field={field}>
      <View
        style={{
          flex: 1,
          backgroundColor: field.field,
          paddingTop: insets.top + 6,
          paddingBottom: Math.max(insets.bottom, 14) + 8,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Box row spread="end" px={16} style={{ alignSelf: "stretch" }}>
          <Round icon="close" label="Close" onPress={back} />
        </Box>
        <Box gap={6} px={24} style={{ maxWidth: 360 }}>
          <T k="hero" center>
            Would you buy it again?
          </T>
          <T tone="soft" k="row" center>
            {item.name}
          </T>
        </Box>
        <BagPicture look={item.look} height={Math.min(380, height * 0.44)} />
        <Box gap={10} px={20} style={{ width: Math.min(width, PAGE_WIDTH) }}>
          {wrong ? (
            <T center w={600}>
              {wrong}
            </T>
          ) : null}
          <Box row gap={12}>
            <Button flex kind="white" onPress={onNot}>
              Not for me
            </Button>
            <Button flex kind="dark" onPress={() => void yes()} busy={busy}>
              Yes
            </Button>
          </Box>
        </Box>
      </View>
    </On>
  );
}

function WhatWasOff({ order: o, item, back }: About & { readonly back: () => void }) {
  const router = useRouter();
  const [off, setOff] = useState<Off | null>(null);
  const { busy, wrong, save } = useTasteAnswer({ order: o, item });
  const send = async () => {
    if (!(await save({ again: false, because: off }))) return;
    if (router.canGoBack()) router.back();
    else router.replace(paths.order(o.number));
    say("Thank you. We keep it in mind");
  };
  return (
    <Page
      title="What was off?"
      sub="One tap. It helps the next roast"
      leave="close"
      onLeave={back}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void send()} busy={busy}>
            Send
          </Button>
        </>
      }
    >
      <Rows>
        {OFFS.map((value) => (
          <Row
            key={value}
            title={w.OFF_WORDS[value]}
            on={off === value}
            onPress={() => {
              feel.tick();
              setOff((now) => (now === value ? null : value));
            }}
          />
        ))}
      </Rows>
      <Rows>
        <Row
          icon="help"
          sign="red"
          title="Something is wrong with it"
          sub="Burnt, mold, or the wrong bag"
          to={paths.problem(o.number, item.id)}
        />
      </Rows>
      <T k="note" tone="soft">
        {`${w.shortShop(o.shop.name)} sees how many people said so, and only from five answers on. Never who.`}
      </T>
    </Page>
  );
}
