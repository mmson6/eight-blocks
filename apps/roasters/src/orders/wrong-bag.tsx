import { getShopOrder } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGo, useGoInstead } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Tick } from "../kit/parts";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { calls, useLeaves } from "../taps/leaves";
import { useTap } from "../taps/use-tap";

const WHY = [
  ["torn", () => "It is open or torn"],
  ["wrong_grind", () => "The wrong grind"],
  ["wrong_coffee", () => "The wrong coffee"],
  ["wants_another", (first: string) => `${first} wants another one`],
] as const;
type Why = (typeof WHY)[number][0];

/** Something is wrong with a bag at the counter: they have another one now, or there is none (3.20). `is=none`: nobody can find it. */
export function WrongBagSheet() {
  const { number = "", is } = useLocalSearchParams<{ number: string; is?: string }>();
  const { shop } = useShop();
  const { c } = useLook();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 10 });
  const [why, setWhy] = useState<Why | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [fromReady, setFromReady] = useState(false);
  const back = useBack(paths.orders);
  const go = useGo();
  const instead = useGoInstead();
  const another = useTap();
  const none = useLeaves();
  const o = order.data;
  if (!o)
    return (
      <Sheet title="Something is wrong">
        <StillComing of={[order]} />
      </Sheet>
    );
  const first = w.firstName(o.called) || "The customer";
  const isNone = is === "none";
  // Nobody misses a bag that is not roasted yet.
  const isThere = (id: string) => o.items.find((i) => i.id === id)?.roastedOn != null;
  const some = o.lineItems.some((i) => isThere(i.item))
    ? o.lineItems.filter((i) => isThere(i.item))
    : o.lineItems;
  const chosen = item ?? some[0]?.item ?? null;
  const gave = async () => {
    if (!why) return;
    const done = await another.run(
      { what: "another_bag", number, item: chosen, because: why, fromReady },
      (code) =>
        code === "sold_out"
          ? "No ready bag of it is left on your page."
          : "Something did not work. Please try again.",
    );
    if (!done) return;
    say(`Now hand it over to ${first}.`);
    back();
  };
  const noOther = () => {
    const body = {
      what: "none_left",
      item: chosen,
      because: isNone || !why ? "not_found" : why,
    } as const;
    const one = calls("atCounter", { params: { shop, number }, body });
    if (!none.run({ shop, says: `We ask ${first}`, number, asks: true, calls: [one] })) return;
    back();
    go(paths.orders);
  };
  return (
    <Sheet title={isNone ? "There is none" : "Something is wrong"} gap={14}>
      <T k="h2">{isNone ? `There is no bag for ${first}?` : `What is wrong with ${first}’s bag?`}</T>
      {some.length > 1 ? (
        <Rows>
          {some.map((i) => (
            <Row
              key={i.item}
              title={`${w.shortCoffee(i.name)}, ${i.size}`}
              on={i.item === chosen}
              onPress={() => setItem(i.item)}
            />
          ))}
        </Rows>
      ) : null}
      {isNone ? null : (
        <>
          <Rows inset={54}>
            <Row
              icon="search"
              sign="ink"
              strong
              title="We cannot find it"
              onPress={() => instead(paths.lookFor(number))}
            />
          </Rows>
          <View
            role="radiogroup"
            aria-label="What is wrong"
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
          >
            {WHY.map(([key, says]) => {
              const on = why === key;
              return (
                <Press
                  key={key}
                  role="radio"
                  on={on}
                  feel="card"
                  round={byOs(20, 16)}
                  onPress={() => setWhy(key)}
                  style={{
                    width: "45%",
                    flexGrow: 1,
                    minHeight: 66,
                    justifyContent: "center",
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    backgroundColor: on ? c.ink : c.raised,
                  }}
                >
                  <T k="row" w={600} color={on ? c.page : c.ink}>
                    {says(first)}
                  </T>
                </Press>
              );
            })}
          </View>
          <Press
            role="checkbox"
            on={fromReady}
            onPress={() => setFromReady(!fromReady)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
          >
            <Tick on={fromReady} size={26} />
            <T flex>The other bag is one of those that anybody can buy</T>
          </Press>
          <Wrong>{another.wrong ?? none.wrong}</Wrong>
          <Button large off={!why} busy={another.busy} onPress={() => void gave()}>
            {`I gave ${first} another bag`}
          </Button>
        </>
      )}
      <Box gap={8}>
        <Wrong>{none.wrong}</Wrong>
        <Button large kind={isNone ? "main" : "soft"} off={!isNone && !why} onPress={noOther}>
          {isNone ? `Yes. Ask ${first}` : "There is no other bag"}
        </Button>
        <T k="small" tone="soft" center>
          {`Then ${first} chooses, here or on the phone: the next roast, another coffee, or the money.`}
        </T>
      </Box>
    </Sheet>
  );
}
