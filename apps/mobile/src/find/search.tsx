import { type AnswerOf, joinWaitlist, search } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import { Loaded, Waiting } from "@eightblocks/phone/kit/loaded";
import { GUTTER } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { SearchBox } from "@eightblocks/phone/kit/search-box";
import { Section } from "@eightblocks/phone/kit/section";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { byOs, isBrowser, isIphone } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { useSlow } from "@eightblocks/phone/platform/slow";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type TextInputInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OwnBag, type OwnBagName } from "../kit/own-bags";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { RoasterRow } from "../roaster/line";
import { CoffeeGrid } from "../shop/coffee-grid";
import { stateOf } from "../shop/words";

type Found = AnswerOf<typeof search>;
const TILES: readonly {
  readonly title: string;
  readonly color: "raspberry" | "hazelnut" | "chocolate" | "sage";
  readonly bag: OwnBagName;
  readonly to: Parameters<typeof paths.coffees>[0];
}[] = [
  { title: "Fruity and bright", color: "raspberry", bag: "pink", to: { taste: "fruity_bright" } },
  { title: "Chocolate and nutty", color: "hazelnut", bag: "brazil", to: { taste: "chocolate_nutty" } },
  { title: "Bold and dark", color: "chocolate", bag: "house", to: { taste: "bold_dark" } },
  { title: "Decaf", color: "sage", bag: "decaf", to: { decaf: "1" } },
];
const REMEMBERED = 6;

/** Search (App 3.26 to 3.29). On an iPhone it is a tab, and the box stands at the bottom, where the thumb is. */
export function SearchScreen() {
  const { c, width } = useLook();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const back = useBack(paths.shop);
  const here = useHere();
  const [recent, setRecent] = useKept<readonly string[]>("searches", []);
  const [typed, setTyped] = useState("");
  /** They pressed "Search": the whole answer, and not only the first few. */
  const [sent, setSent] = useState(false);
  const box = useRef<TextInputInstance>(null);
  const words = useSlow(typed.trim(), 180);
  const page = useAsk(
    search,
    { query: { market: here?.market ?? "", ...(here?.near ? { near: here.near } : {}), q: words } },
    { when: here !== null && words.length > 1, last: true, fresh: 60 },
  );
  const remember = (q: string) =>
    setRecent([q, ...recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, REMEMBERED));
  const look = (q: string) => {
    setTyped(q);
    setSent(true);
    remember(q);
    Keyboard.dismiss();
  };
  const lowest = Math.max(insets.bottom, 12) + 58;
  const isLooking = words.length > 1 && typed.trim().length > 1;
  const side = Math.max(GUTTER, (width - PAGE_WIDTH) / 2);
  const bar = (
    <Box row gap={byOs(10, 4)}>
      {isIphone ? null : <Round icon="backArrow" label="Back" onPress={back} />}
      <Box flex>
        <SearchBox
          box={box}
          autoFocus={!isIphone}
          value={typed}
          onChange={(text) => {
            setTyped(text);
            setSent(false);
          }}
          onSubmit={() => typed.trim() && look(typed.trim())}
          says="Coffee, roaster, taste"
          most={80}
          floats={isIphone}
        />
      </Box>
      {isIphone ? (
        <Round
          icon="close"
          label="Close search"
          onPress={() => {
            setTyped("");
            setSent(false);
            router.navigate(paths.shop);
          }}
        />
      ) : null}
    </Box>
  );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.page }}
      behavior={Platform.OS === "web" ? undefined : "padding"}
      // The room for the tabs lies behind the keyboard, and the box stands right above it.
      keyboardVerticalOffset={isIphone ? 8 - lowest : 0}
    >
      {isIphone ? null : (
        <Box
          style={{ paddingTop: insets.top + 8, paddingLeft: side - 12, paddingRight: side, paddingBottom: 8 }}
        >
          {bar}
        </Box>
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        // A browser would take each move of the page for a finger, also its own.
        keyboardDismissMode={isBrowser ? "none" : "on-drag"}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: isIphone ? insets.top + 14 : 8,
          paddingBottom: byOs(20, insets.bottom + 24),
          paddingHorizontal: side,
          gap: 22,
        }}
      >
        {isIphone ? <T k="tab">Search</T> : null}
        {isLooking ? (
          <Loaded of={page} shape={<Waiting />}>
            {(found) =>
              sent ? (
                <Results found={found} words={words} isOld={page.isPlaceholderData} />
              ) : (
                <Quick found={found} words={words} onAll={() => look(words)} />
              )
            }
          </Loaded>
        ) : (
          <Start recent={recent} onPick={look} />
        )}
      </ScrollView>
      {isIphone ? (
        <Box
          style={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: lowest,
          }}
        >
          {bar}
        </Box>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Start({
  recent,
  onPick,
}: {
  readonly recent: readonly string[];
  readonly onPick: (q: string) => void;
}) {
  const go = useGo();
  const { text, large } = useLook();
  // Two beside each other are too narrow for "Chocolate" in large letters.
  const rows = large ? TILES.map((tile) => [tile]) : [TILES.slice(0, 2), TILES.slice(2)];
  return (
    <>
      <Box gap={10}>
        {rows.map((row) => (
          <Box key={row[0]?.title} row gap={10}>
            {row.map(({ title, color, bag, to }) => {
              const field = fieldOf(color);
              return (
                <On key={title} field={field}>
                  <Press
                    feel="card"
                    round={byOs(26, 22)}
                    onPress={() => go(paths.coffees(to))}
                    style={{
                      flex: 1,
                      height: large ? 104 : 128 * Math.min(text, 1.3),
                      backgroundColor: field.field,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        position: "absolute",
                        right: -8,
                        bottom: -26,
                        transform: [{ rotate: "10deg" }],
                      }}
                    >
                      <OwnBag of={bag} height={104} />
                    </View>
                    <Box p={16}>
                      <T w={700} {...(large ? {} : { style: { maxWidth: 110 } })}>
                        {title}
                      </T>
                    </Box>
                  </Press>
                </On>
              );
            })}
          </Box>
        ))}
      </Box>
      <Rows title="Recent">
        {recent.map((q) => (
          <Row key={q} icon="clock" sign="gray" title={q} onPress={() => onPick(q)} />
        ))}
      </Rows>
    </>
  );
}

/** While somebody types (App 3.27): the first few, and a way to all. */
function Quick({
  found,
  words,
  onAll,
}: {
  readonly found: Found;
  readonly words: string;
  readonly onAll: () => void;
}) {
  const { today } = found.market;
  return (
    <Rows inset={80}>
      {found.coffees.slice(0, 5).map((c) => (
        <Row
          key={c.id}
          strong
          picture={<Thumb look={c.look} />}
          title={c.name}
          sub={`${w.shortShop(c.shop.name)}, ${lower(stateOf(c, today))}`}
          to={paths.coffee(c.shop.slug, c.slug)}
        />
      ))}
      {found.roasters.slice(0, 3).map((r) => (
        <RoasterRow key={r.slug} roaster={r} today={today} withArea />
      ))}
      <Row icon="search" sign="gray" title={`“${words}”`} onPress={onAll} />
    </Rows>
  );
}
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** App 3.28 and 3.29. */
function Results({
  found,
  words,
  isOld,
}: {
  readonly found: Found;
  readonly words: string;
  /** The answer to the last words. The next one is on its way. */
  readonly isOld: boolean;
}) {
  const { today } = found.market;
  const roasters = [
    ...found.roasters,
    ...found.sellers.filter((s) => !found.roasters.some((r) => r.slug === s.slug)),
  ];
  if (found.coffees.length === 0 && roasters.length === 0)
    return isOld ? null : (
      <>
        <Box gap={6}>
          <T k="h2">{`No “${words}” this week.`}</T>
          <T tone="soft">
            {found.close.length > 0
              ? "No roaster near you sells one right now. Close in taste:"
              : "No roaster near you sells one right now."}
          </T>
        </Box>
        <CoffeeGrid coffees={found.close.slice(0, 4)} today={today} />
        <TellMeIfOneAppears words={words} market={found.market.slug} />
      </>
    );
  return (
    <>
      <Rows title={w.count(found.coffees.length, "coffee")} inset={80}>
        {found.coffees.map((c) => (
          <Row
            key={c.id}
            strong
            picture={<Thumb look={c.look} />}
            title={c.name}
            sub={`${w.shortShop(c.shop.name)}, ${lower(stateOf(c, today))}`}
            end={w.price(c.priceCents)}
            to={paths.coffee(c.shop.slug, c.slug)}
          />
        ))}
      </Rows>
      <Rows title={w.count(roasters.length, "roaster")} inset={80}>
        {roasters.map((r) => (
          <RoasterRow key={r.slug} roaster={r} today={today} withArea />
        ))}
      </Rows>
      {found.close.length > 0 ? (
        <Section title="Close in taste">
          <CoffeeGrid coffees={found.close.slice(0, 4)} today={today} />
        </Section>
      ) : null}
    </>
  );
}

function TellMeIfOneAppears({ words, market }: { readonly words: string; readonly market: string }) {
  const me = useMe();
  const go = useGo();
  const { busy, run } = usePress({ aloud: true });
  const [told, setTold] = useState(false);
  return (
    <Button
      kind="soft"
      icon={told ? "check" : "bell"}
      off={told}
      busy={busy}
      onPress={() =>
        me
          ? void run(async () => {
              await ask(joinWaitlist, { body: { about: "search_match", words, market } });
              feel.done();
              setTold(true);
              say("We will tell you once");
            })
          : go(paths.signin(String(paths.search)))
      }
    >
      {told ? "You are on the list" : "Tell me if one appears"}
    </Button>
  );
}
