import { type CoffeeCard, type CoffeePage, getCoffee } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { StaleLine, TroubleCard, troubleOf } from "@eightblocks/phone/kit/loaded";
import { GUTTER, topGround } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { say } from "@eightblocks/phone/kit/say";
import { Signs } from "@eightblocks/phone/kit/signs";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { Glass } from "@eightblocks/phone/platform/glass";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, ScrollView, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePick } from "../bag/pick";
import { BagSign } from "../kit/tops";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { CoffeeFacts } from "./coffee-facts";
import { shareCoffee } from "./share";
import { TellMe } from "./tell-me";

/** What one page needs before its own answer is there: a card has it already. */
interface Known {
  readonly shop: string;
  readonly slug: string;
  readonly name: string;
  readonly notes: readonly string[];
  readonly look: CoffeeCard["look"];
}
const MOST_DOTS = 6;
/** Where the name begins, below the signs. */
const TOP = byOs(58, 64);

/** One coffee, as large as the phone (App 3.15). To the side are the others of the same roaster. */
export function CoffeeScreen() {
  const said = useLocalSearchParams<{ shop: string; coffee: string }>();
  const here = useHere();
  const { width, height } = useLook();
  /** What the phone leaves for it: on Android the window can be a little higher or lower. */
  const [room, setRoom] = useState(height);
  const query = { near: here?.near };
  const main = useAsk(getCoffee, { params: { shop: said.shop, coffee: said.coffee }, query }, { keep: true });
  const [at, setAt] = useState(0);

  const all: readonly Known[] = main.data
    ? [
        {
          shop: said.shop,
          slug: main.data.slug,
          name: main.data.name,
          notes: main.data.notes,
          look: main.data.look,
        },
        ...main.data.more
          .slice(0, MOST_DOTS - 1)
          .map((c) => ({ shop: c.shop.slug, slug: c.slug, name: c.name, notes: c.notes, look: c.look })),
      ]
    : [];
  const now = all[at] ?? all[0];
  const field = fieldOf(now?.look.color);

  if (!main.data) return <NotYet of={main} />;
  return (
    <On field={field}>
      <View
        style={{ flex: 1, backgroundColor: field.field }}
        onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
      >
        <Signs white={field.ink === "#FFFFFF"} />
        <FlatList
          horizontal
          pagingEnabled
          data={all}
          keyExtractor={(c) => c.slug}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={1}
          windowSize={3}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))}
          scrollEventThrottle={32}
          renderItem={({ item, index }) => (
            <OneCoffee
              known={item}
              width={width}
              room={room}
              dots={all.length}
              at={index}
              isNear={Math.abs(index - at) < 2}
              isShown={index === at}
            />
          )}
        />
        {now ? <Tops known={now} /> : null}
        {now ? <BuyBar known={now} /> : null}
      </View>
    </On>
  );
}

function NotYet({ of }: { readonly of: ReturnType<typeof useAsk<typeof getCoffee>> }) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.shop);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Box px={GUTTER} gap={22} style={{ paddingTop: insets.top + 4 }}>
        <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={back} />
        {of.isError ? (
          <TroubleCard trouble={troubleOf(of.error)} again={() => void of.refetch()} busy={of.isFetching} />
        ) : null}
      </Box>
    </View>
  );
}

function Tops({ known }: { readonly known: Known }) {
  const insets = useSafeAreaInsets();
  const back = useBack(paths.shop);
  const { data } = useCoffee(known, true);
  return (
    <Box
      row
      spread="between"
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: insets.top,
        left: 0,
        right: 0,
        paddingHorizontal: byOs(16, 4),
        height: byOs(52, 64),
      }}
    >
      <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={back} />
      <Box row gap={byOs(10, 0)}>
        <Round
          icon={isIphone ? "share" : "shareAndroid"}
          label="Share"
          onPress={() =>
            void shareCoffee({
              shop: known.shop,
              coffee: known.slug,
              name: known.name,
              by: data?.shop.name ?? "",
            })
          }
        />
        <BagSign />
      </Box>
    </Box>
  );
}

const useCoffee = (known: Pick<Known, "shop" | "slug">, when: boolean) => {
  const here = useHere();
  return useAsk(
    getCoffee,
    { params: { shop: known.shop, coffee: known.slug }, query: { near: here?.near } },
    { keep: true, when },
  );
};

function OneCoffee({
  known: k,
  width,
  room,
  dots,
  at,
  isNear,
  isShown,
}: {
  readonly known: Known;
  readonly width: number;
  readonly room: number;
  readonly dots: number;
  readonly at: number;
  readonly isNear: boolean;
  /** The ones beside it are there already, so that a swipe shows them at once. A screen reader finds only this one. */
  readonly isShown: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { large, height, wide } = useLook();
  const page = useCoffee(k, isNear);
  const { data } = page;
  const field = fieldOf(k.look.color);
  // The bag, the name and the date fit on one screen, also on a small phone.
  const bag = Math.max(220, Math.min(wide ? 460 : 350, height - 524));
  return (
    <On field={field}>
      {/* Without its own height it would be as high as what stands in it, and nothing would move. */}
      <View aria-hidden={!isShown} style={{ width, height: room, backgroundColor: field.field }}>
        <ScrollView
          style={{ flex: 1 }}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: insets.top + TOP, paddingBottom: insets.bottom + 116 }}
        >
          <Box px={24} gap={2} at="center">
            <T k="coffee" center>
              {k.name}
            </T>
            <T tone="soft" center>
              {(data && notToday(data)) ?? w.sentence(k.notes.join(", "))}
            </T>
          </Box>
          <Box at="center" pt={large ? 20 : 28} pb={24}>
            <BagPicture look={k.look} height={bag} alt={`Bag of ${k.name}`} />
          </Box>
          {dots > 1 ? (
            <Box row spread="center" gap={7} pb={20} aria-hidden>
              {Array.from({ length: dots }, (_, i) => i).map((i) => (
                <View
                  key={i}
                  style={{
                    width: i === at ? 20 : 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: field.ink,
                    opacity: i === at ? 1 : 0.3,
                  }}
                />
              ))}
            </Box>
          ) : null}
          {data ? (
            <Box px={GUTTER} gap={26} style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}>
              <StaleLine of={page} />
              <When coffee={data} />
              <CoffeeFacts coffee={data} />
            </Box>
          ) : null}
        </ScrollView>
        <View
          pointerEvents="none"
          style={[
            { position: "absolute", top: 0, left: 0, right: 0 },
            topGround(field.field, insets.top + TOP),
          ]}
        />
      </View>
    </On>
  );
}

/** Why nobody can buy it today. null: somebody can. */
const NOT_TODAY: w.Says<CoffeePage["state"], [CoffeePage], string | null> = {
  for_sale: () => null,
  season_over: () => "Sold out until the next harvest",
  sold_out: () => "Sold out for now",
  shop_away: ({ backOn }, { shop, market }) =>
    `${w.shortShop(shop.name)} ${backOn ? `is back ${w.when(backOn, market.today)}` : "takes a break"}`,
  gone: () => "Not made anymore",
};
const notToday = (c: CoffeePage): string | null => w.say(NOT_TODAY, c.state, c);

/** The day, and what it means: until when to order, and when it can be had. */
function When({ coffee: c }: { readonly coffee: CoffeePage }) {
  const { from, size } = usePick(c);
  const { large } = useLook();
  if (c.state.is !== "for_sale") return null;
  const zone = c.shop.timeZone;
  const { today } = c.market;
  const upTo = (at: string) => w.deadline(at, zone, today);
  const on = from === "shelf" ? (size?.ready ?? c.ready?.roastedOn) : c.roast?.on;
  if (!on) return null;
  const lines =
    from === "shelf" && c.ready
      ? [
          c.shop.pickup && c.ready.pickupUntil
            ? `Pick up today until ${w.time(c.ready.pickupUntil, zone)}`
            : c.shop.pickup && c.ready.pickupFrom
              ? `Pick up from ${upTo(c.ready.pickupFrom)}`
              : c.ready.ships
                ? `Arrives ${w.days(c.ready.ships.arrives.from, c.ready.ships.arrives.until)}`
                : null,
          c.roast ? `Or from the next roast, ${w.monthDay(c.roast.on)}` : null,
        ]
      : c.roast
        ? [
            c.roast.insteadOf ? `${w.monthDay(c.roast.insteadOf)} is full. This is the next one` : null,
            `Order by ${upTo(c.roast.orderBy)}`,
            c.shop.pickup && !c.roast.insteadOf
              ? `Pick up from ${w.dayAndTime(c.roast.pickupFrom, zone, today).replace(/^(\w{3}), \w+ \d+/, "$1")}`
              : null,
          ]
        : [];
  const title =
    from === "shelf"
      ? `Roasted ${w.when(on, today) === "today" ? "today" : w.nearDay(on, today)}`
      : c.roast?.insteadOf
        ? w.longDay(on)
        : `Roasts ${w.when(on, today)}`;
  return (
    <Box row={!large} gap={large ? 8 : 18} at={large ? "start" : "center"}>
      <T k="dateLarge" aria-hidden>
        {w.dayNumber(on)}
      </T>
      <Box flex={!large}>
        <T k="h3">{title}</T>
        {lines.map((line) =>
          line ? (
            <T key={line} tone="soft">
              {line}
            </T>
          ) : null,
        )}
      </Box>
    </Box>
  );
}

/** The size and the grind that go into the bag, and the button that does it. */
function BuyBar({ known }: { readonly known: Known }) {
  const insets = useSafeAreaInsets();
  const go = useGo();
  const { c: page, wide } = useLook();
  const { data } = useCoffee(known, true);
  const pick = usePick(data);
  const [added, setAdded] = useState<string | null>(null);
  const isIn = added === known.slug;
  const add = () => {
    pick.putInBag();
    feel.done();
    setAdded(known.slug);
    say({ text: "Added to your bag", look: known.look });
  };
  if (!data) return null;
  const place: ViewStyle = {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    ...(wide ? { alignItems: "center" } : {}),
  };
  if (data.state.is !== "for_sale")
    return (
      <Box style={place} px={GUTTER} pb={insets.bottom + 12}>
        {/* Its answer is about this coffee, and not about the next one that somebody swipes to. */}
        {data.state.is === "gone" ? null : <TellMe key={data.id} coffee={data} />}
      </Box>
    );
  const name = [
    pick.size?.label,
    pick.size && pick.size.grinds.length > 0 ? w.grind(pick.grind).toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(", ");
  const inside = (
    <>
      <Press
        to={paths.options(known.shop, known.slug)}
        hint="Size, grind, how many"
        style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
      >
        <T w={600} color={page.ink} lines={2}>
          {pick.quantity > 1 ? `${pick.quantity} × ${name}` : name}
        </T>
        <Box row gap={4}>
          <T k="note" color={page.ink}>
            Change
          </T>
          <Icon name="down" size={14} color={page.ink} stroke={2.2} />
        </Box>
      </Press>
      <On field={null}>
        <Box {...(isIphone ? {} : { style: { flex: 1.2 } })}>
          {isIn ? (
            <Button onPress={() => go(paths.bag)} testID="to-bag">
              Go to bag
            </Button>
          ) : (
            <Button onPress={add} testID="add">
              {`Add, ${w.price(pick.totalCents)}`}
            </Button>
          )}
        </Box>
      </On>
    </>
  );
  const row = { flexDirection: "row", alignItems: "center", gap: 12 } as const;
  return isIphone ? (
    <Box style={place} px={16} pb={Math.max(insets.bottom - 8, 16)}>
      <Glass
        style={{ ...row, borderRadius: 36, padding: 10, paddingLeft: 20, ...(wide ? { width: 460 } : {}) }}
      >
        {inside}
      </Glass>
    </Box>
  ) : (
    <Box
      style={[place, row, { backgroundColor: page.page, borderTopLeftRadius: 28, borderTopRightRadius: 28 }]}
      px={16}
      pt={12}
      pb={insets.bottom + 12}
    >
      {inside}
    </Box>
  );
}
