import { getOrder, type Order } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { useAskAll } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Instead, useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { On, T } from "@eightblocks/phone/kit/text";
import { type Field, fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useAwake } from "@eightblocks/phone/platform/steady";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { atTheCounter } from "./counter-words";
import { mayRingFor, useAtCounter, useSayHere } from "./use-counter";
import { useOrderAtCounter } from "./use-order";
import { bagsThere, linesOfName, lookOf, paidLine } from "./words";

const WHITE = "rgba(255,255,255,0.45)";
const DARK = "#15171A";
const QUIET = "rgba(21,23,26,0.72)";

/**
 * At the counter (App C.3 to C.6, C.11, C.13): one sentence that is true right now, and the name, so large that it is read across it.
 * The order itself is on the phone already. `ring`: they have pressed "I am here".
 */
export function CounterScreen() {
  const { number = "", ring } = useLocalSearchParams<{ number: string; ring?: string }>();
  const router = useRouter();
  useAwake();
  const back = useBack(paths.order(number));
  const page = useOrderAtCounter(number, back);
  const o = page.data;
  const isThere = o !== undefined && mayRingFor(o);
  const press = useSayHere(number);
  const here = useAtCounter(number, isThere, true, press.unheard);
  const { say } = press;
  const rang = useRef(false);
  useEffect(() => {
    if (ring !== "1" || rang.current || !isThere) return;
    rang.current = true;
    // Opened again from the list of open apps, it must not ring once more.
    router.setParams({ ring: "" });
    void say("counter");
  }, [ring, isThere, router, say]);
  // Its roast was stopped, so there is nothing for them at the counter. The page of the order says what to do.
  if (o && placeOf(o.state).is === "stays_in_shop") return <Instead to={paths.order(number)} />;
  if (!o?.pickup)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => <T tone="soft">This order comes by mail.</T>}</Loaded>
      </Page>
    );
  return (
    <Counter
      order={o}
      others={here?.together ?? []}
      words={atTheCounter(o, isThere ? here : null, press.busy && rang.current)}
      press={press}
      back={back}
    />
  );
}

function Counter({
  order: o,
  others,
  words,
  press: { busy, wrong, say, take },
  back,
}: {
  readonly order: Order;
  readonly others: readonly string[];
  readonly words: w.CounterWords;
  readonly press: ReturnType<typeof useSayHere>;
  readonly back: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useLook();
  const together = useAskAll(
    getOrder,
    others.map((n) => ({ params: { number: n } })),
    { keep: true, fresh: 30 },
  );
  const orders = [o, ...together];
  const field = fieldOf(lookOf(o).color);
  const name = o.counterName?.says ?? o.pickup?.name ?? "";
  const own = o.counterName?.says ? o.pickup?.name : null;
  const lines = linesOfName(name);
  const longest = Math.max(...lines.map((x) => x.length), 3);
  // As large as the longest line lets it be, and all of them together no higher than what is left between the rest.
  const size = Math.min(
    byOs(112, 104),
    (Math.min(width, PAGE_WIDTH) - 48) / (longest * 0.6),
    (height * 0.36) / lines.length,
  );
  return (
    <On field={field}>
      <ScrollView
        style={{ flex: 1, backgroundColor: field.field }}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          flexGrow: 1,
          gap: 22,
          paddingTop: insets.top + 14,
          paddingBottom: Math.max(insets.bottom, 14) + 8,
          paddingHorizontal: Math.max(24, (width - PAGE_WIDTH) / 2),
          justifyContent: "space-between",
        }}
      >
        <Box row spread="between" at="start" gap={12}>
          <Box flex gap={2} accessibilityLiveRegion="polite">
            <Box row gap={10}>
              {words.sign === "seen" ? <Seen field={field} /> : null}
              <T k="heroSmall" style={{ flexShrink: 1 }}>
                {words.title}
              </T>
            </Box>
            <T k="body" tone="soft">
              {words.line}
            </T>
          </Box>
          <Press
            label="Close"
            onPress={back}
            round={24}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.35)",
            }}
          >
            <Icon name="close" size={24} color={field.ink} stroke={2} />
          </Press>
        </Box>
        <View>
          <T
            k="hero"
            maxFontSizeMultiplier={1}
            style={{ fontSize: size, lineHeight: size * 0.96, letterSpacing: -size * 0.05 }}
          >
            {lines.join("\n")}
          </T>
          {own ? (
            <T k="coffee" w={600} tone="soft" style={{ marginTop: 14 }}>
              {own}
            </T>
          ) : null}
        </View>
        <Box gap={22}>
          {orders.length > 1 ? <AllBags orders={orders} /> : <Bags order={o} />}
          <Box gap={6}>
            {wrong ? <Wrong>{wrong}</Wrong> : null}
            {words.mayRing ? (
              <Button kind="dark" busy={busy} onPress={() => void say("counter")}>
                I am here
              </Button>
            ) : null}
            {words.mayTake && !words.mayRing ? (
              <Button kind="dark" busy={busy} onPress={() => void take()}>
                I have my coffee
              </Button>
            ) : null}
            <Box row gap={4} wrap>
              <Button kind="plain" flex to={paths.code(o.number)}>
                They want a code
              </Button>
              {words.mayRingAgain ? (
                <Button kind="plain" flex busy={busy} onPress={() => void say("not_found")}>
                  They cannot find it
                </Button>
              ) : words.mayTakeBack ? (
                <Button
                  kind="plain"
                  flex
                  busy={busy}
                  onPress={() => void say("not_yet").then((done) => (done ? back() : undefined))}
                >
                  I am not there yet
                </Button>
              ) : words.mayTake && words.mayRing ? (
                <Button kind="plain" flex busy={busy} onPress={() => void take()}>
                  I have my coffee
                </Button>
              ) : null}
            </Box>
          </Box>
        </Box>
      </ScrollView>
    </On>
  );
}

/** Somebody behind the counter has tapped. */
const Seen = ({ field }: { readonly field: Field }) => (
  <Box at="center" spread="center" w={32} h={32} round={16} bg={field.ink}>
    <Icon name="check" size={19} color={field.field} stroke={2.8} />
  </Box>
);

function Bags({ order: o }: { readonly order: Order }) {
  const items = bagsThere(o);
  return (
    <Box gap={8}>
      {items.map((i) => (
        <Box key={i.id} row gap={16} p={14} round={byOs(30, 26)} bg={WHITE}>
          <BagPicture look={i.look} height={items.length > 1 ? 56 : 88} />
          <Box flex>
            <T k="card" color={DARK}>{`${i.quantity} ${w.shortCoffee(i.name)}`}</T>
            <T color={QUIET}>{`${i.size}, ${w.grind(i.grind)}`}</T>
            {items.length === 1 ? (
              <T w={600} color={DARK}>
                {paidLine(o)}
              </T>
            ) : null}
          </Box>
        </Box>
      ))}
      {items.length > 1 ? (
        <T w={600} color={DARK} style={{ paddingHorizontal: 14 }}>
          {paidLine(o)}
        </T>
      ) : null}
    </Box>
  );
}

/** Two orders on the same shelf: one page, and one ring (App C.11). */
function AllBags({ orders }: { readonly orders: readonly Order[] }) {
  const items = orders.flatMap(bagsThere);
  const bags = items.reduce((n, i) => n + i.quantity, 0);
  const many = `${w.sentence(w.numberWord(orders.length))} orders`;
  return (
    <Box px={20} py={16} round={byOs(30, 26)} bg={WHITE}>
      <T k="h2" w={700} color={DARK}>
        {w.count(bags, "bag")}
      </T>
      {items.map((i) => (
        <Box key={i.id} row gap={11} style={{ minHeight: 31 }}>
          <View
            style={{
              width: 10,
              height: 22,
              borderRadius: 5,
              backgroundColor: fieldOf(i.look.color).field,
              borderWidth: 1.5,
              borderColor: "rgba(255,255,255,0.7)",
            }}
          />
          <T k="row" w={600} color={DARK} flex>
            {`${i.quantity > 1 ? `${i.quantity} ` : ""}${w.shortCoffee(i.name)}, ${w.grind(i.grind)}`}
          </T>
        </Box>
      ))}
      <T color={DARK} style={{ marginTop: 4 }}>
        {`${many}. ${orders.length === 2 ? "Both" : "All"} are paid.`}
      </T>
    </Box>
  );
}
