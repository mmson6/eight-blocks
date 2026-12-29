import type { ShelfBag } from "@eightblocks/contracts";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded, StaleLine } from "@eightblocks/phone/kit/loaded";
import { BestBar } from "@eightblocks/phone/kit/marks";
import { type MenuItem, openMenu } from "@eightblocks/phone/kit/menu";
import { Page } from "@eightblocks/phone/kit/page";
import { Stepper } from "@eightblocks/phone/kit/pick";
import { Round } from "@eightblocks/phone/kit/round";
import { Row } from "@eightblocks/phone/kit/rows";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { guideFor } from "../brew/guides";
import { paths } from "../paths";
import { Gone } from "../screens/gone";
import { shareCoffee } from "../shop/share";
import { keepFinished } from "./finished-kept";
import { changeBagAtHome, renewShelf, useMoveBag, useShelf } from "./use-shelf";
import { ageSentence, barOf, type Shelf } from "./words";

/** One bag, day by day (App 6.3 and 6.4), on the color of its coffee. */
export function ShelfBagScreen() {
  const { bag: id } = useLocalSearchParams<{ bag: string }>();
  const page = useShelf();
  const bag = page.data?.bags.find((b) => b.id === id);
  if (page.data && !bag)
    return (
      <Gone
        title="This bag is not on your shelf."
        text="It is finished, or somebody took it off."
        home={paths.shelf}
        go="See my shelf"
      />
    );
  if (!page.data || !bag)
    return (
      <Page home={paths.shelf}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Bag page={page} shelf={page.data} bag={bag} />;
}

const BAG = 310;

function Bag({
  page,
  shelf,
  bag: b,
}: {
  readonly page: ReturnType<typeof useShelf>;
  readonly shelf: Shelf;
  readonly bag: ShelfBag;
}) {
  const { c, width, text, large } = useLook();
  const field = fieldOf(b.look.color);
  const menu = useBagMenu(b);
  const { today } = shelf;
  const name = w.shortCoffee(b.name);
  const guide = guideFor(b, shelf.usualBrew);
  const buy = b.coffee ? paths.buyAgain(b.coffee.shop.slug, b.coffee.slug, b.id) : null;
  return (
    <Page
      field={field}
      home={paths.shelf}
      onRefresh={renewShelf}
      right={
        <Round
          icon={isIphone ? "more" : "moreUpright"}
          label="More"
          onPress={() => openMenu({ items: menu.items, at: { x: width - 16, y: byOs(108, 120) } })}
        />
      }
    >
      <StaleLine of={page} />
      <View style={{ minHeight: 300 }}>
        <View style={{ position: "absolute", right: -6, top: -6, opacity: b.state === "frozen" ? 0.5 : 1 }}>
          <BagPicture look={b.look} height={BAG} alt={b.name} />
        </View>
        <Box gap={14} style={{ width: 170 * Math.min(text, 1.2) }}>
          <T k="heroSmall">{name}</T>
          <T k="dateHuge">{b.daysOld}</T>
          <T k="row" tone="soft" w={600}>
            {ageSentence(b, today)}
          </T>
        </Box>
      </View>
      <BestBar {...barOf(b, today)} thick words />
      <Wrong>{menu.wrong}</Wrong>
      <Box row={!large} gap={10}>
        <Button
          kind="dark"
          icon="cup"
          flex={!large}
          to={paths.brewing(guide.key, { bag: b.id })}
          label={`Brew, ${guide.name}`}
        >
          Brew
        </Button>
        {buy ? (
          <Button kind="white" flex={!large} to={buy}>
            Buy again
          </Button>
        ) : null}
      </Box>
      <On field={null}>
        <Box bg={c.page} round={byOs(28, 24)} py={6} style={{ overflow: "hidden" }}>
          <CupsLeft bag={b} />
          {b.runsOutOn ? <Row title="Runs out around" end={w.day(b.runsOutOn, today)} /> : null}
          <Row title="Your usual brew" end={guide.name} to={paths.brewBag(b.id)} />
          <Row title="My note" end={b.note ? w.shorten(b.note, 18) : "None yet"} to={paths.noteOnBag(b.id)} />
        </Box>
      </On>
    </Page>
  );
}

const QUIET_MS = 600;
/** Whoever counts knows better than we do. Several taps are one change. */
function CupsLeft({ bag: b }: { readonly bag: ShelfBag }) {
  const { wrong, save } = useAtOnce();
  const [mine, setMine] = useState<number | null>(null);
  const waits = useRef<{ readonly timer: ReturnType<typeof setTimeout>; readonly send: () => void } | null>(
    null,
  );
  useEffect(
    () => () => {
      if (!waits.current) return;
      clearTimeout(waits.current.timer);
      waits.current.send();
    },
    [],
  );
  const count = (cups: number) => {
    setMine(cups);
    if (waits.current) clearTimeout(waits.current.timer);
    const send = () => {
      waits.current = null;
      save(
        async () => {
          await changeBagAtHome(b.id, { cups });
          await renewShelf();
          if (!waits.current) setMine(null);
        },
        () => setMine(null),
      );
    };
    waits.current = { send, timer: setTimeout(send, QUIET_MS) };
  };
  const cups = mine ?? b.cups;
  return (
    <>
      <Row
        title="Cups left"
        control={<Stepper value={cups} least={0} most={b.full} onChange={count} what="cups left" />}
      />
      {wrong ? (
        <Box px={16} pb={8}>
          <Wrong>{wrong}</Wrong>
        </Box>
      ) : null}
    </>
  );
}

/** What can happen to a bag (App 6.5). Each of them can be taken back for a moment. */
function useBagMenu(b: ShelfBag) {
  const router = useRouter();
  const back = useBack(paths.shelf);
  const { move, wrong } = useMoveBag();
  const isFrozen = b.state === "frozen";
  const page = b.page;
  const items: readonly MenuItem[] = [
    {
      name: "Finished it",
      icon: "check",
      run: () =>
        void move(b, "finished").then((isDone) => {
          if (!isDone) return;
          // The bag leaves the shelf, so the sheet has to know by itself what was in it.
          keepFinished(b);
          router.replace(paths.finished(b.id));
        }),
    },
    {
      name: isFrozen ? "Out of the freezer" : "I froze it",
      icon: isFrozen ? "play" : "pause",
      run: () => void move(b, isFrozen ? "open" : "frozen"),
    },
    {
      name: "Gave it away",
      icon: "gift",
      run: () => void move(b, "given_away").then((isDone) => isDone && back()),
    },
    ...(page
      ? [
          {
            name: "Share",
            icon: isIphone ? ("share" as const) : ("shareAndroid" as const),
            run: () =>
              void shareCoffee({ shop: page.shop, coffee: page.coffee, name: b.name, by: b.roaster }),
          },
        ]
      : []),
    {
      name: "Take it off",
      icon: "trash",
      danger: true,
      apart: true,
      run: () => void move(b, "taken_off").then((isDone) => isDone && back()),
    },
  ];
  return { items, wrong };
}
