import { listShopCoffees } from "@eightblocks/contracts";
import { isHeld } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { MOST_READY } from "../coffees/ready-bags";
import { useStaysOn } from "../counter/stays-on";
import { closeAll, useSpot } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Step } from "../kit/parts";
import { PersonCard } from "../kit/person-card";
import { useShape } from "../kit/shape";
import { TypedNum } from "../kit/typed-num";
import { colorsIn } from "../orders/cards";
import { byPerson, inOrder, type Person } from "../orders/people";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { isHanded } from "../taps/after";
import { type Tap, tap } from "../taps/queue";
import { useTap, whyNot } from "../taps/use-tap";
import { bagsIn } from "./matters";
import { useWork } from "./work";

const people = (n: number) => w.count(n, "person", "people");

/** Once before the door closes: a bag that is gone was handed over, and nobody pressed the button (2.9). */
export function ClosingPage() {
  const { day } = useWork();
  if (day.data) return <Count />;
  return (
    <Pane title="Before you close" home={paths.today}>
      <Loaded of={day} needs="The count">
        {() => null}
      </Loaded>
    </Pane>
  );
}
function Count() {
  const { shop } = useShop();
  const shape = useShape();
  const spot = useSpot();
  const back = useBack(paths.today);
  const { pickups, toSetAside } = useWork();
  const { busy, wrong, run, say: setWrong } = useTap();
  // A bag of a stopped roast is put away, and nobody has handed it over because of that.
  const onShelf = [...pickups, ...toSetAside.filter((l) => l.here?.what === "ready")].filter(
    (l) => !isHeld(l.state),
  );
  // Who was on the shelf when the count began stays on the page, also after a tap.
  const [all] = useState<readonly Person[]>(() =>
    byPerson(onShelf.filter((l) => !isHanded(l)).sort(inOrder)),
  );
  const [gone, setGone] = useState<readonly string[]>([]);
  const here = all.filter((p) => !gone.includes(p.key));
  const bags = bagsIn(here.flatMap((p) => p.lines));
  const leave = () => (spot ? closeAll("index") : back());
  useStaysOn({
    color: null,
    name: "On the shelf",
    big: String(bags),
    says: [{ title: w.count(here.length, "name"), sub: "to look for" }],
  });
  // One name comes right after the other here, so nobody waits for an answer in between.
  const send = async (what: Tap): Promise<boolean> => {
    const says = await tap(shop, what);
    if (says.is === "no") setWrong(whyNot(says.code));
    return says.is !== "no";
  };
  const turn = async (p: Person) => {
    const numbers = p.lines.map((l) => l.number);
    const without = (keys: readonly string[]) => keys.filter((k) => k !== p.key);
    if (gone.includes(p.key)) {
      setGone(without);
      for (const number of numbers) void send({ what: "undo_hand_over", number });
      return;
    }
    setGone((keys) => [...keys, p.key]);
    if (!(await send({ what: "hand_over", numbers, proof: "count", code: null, idSeen: false })))
      setGone(without);
  };
  const right = async () => {
    if (!(await run({ what: "shelf_right" }))) return;
    say("Thank you. Good night.");
    leave();
  };
  const first = all.filter((p) => gone.includes(p.key)).map((p) => w.firstName(p.called));
  const card = (p: Person) => {
    const isGone = gone.includes(p.key);
    const n = bagsIn(p.lines);
    return (
      <PersonCard
        key={p.key}
        name={p.name}
        size={shape === "phone" ? 23 : 27}
        lines={[
          isGone
            ? `${n === 1 ? "The bag is" : `${n} bags are`} gone. Handed over sometime today`
            : w.bagsLine(p.lines.flatMap((l) => w.thatGo(l.items))),
        ]}
        colors={colorsIn(p.lines)}
        ticked={isGone}
        quiet={isGone}
        onPress={() => void turn(p)}
      />
    );
  };
  return (
    <Pane
      title={
        all.length === 0
          ? "The shelf is empty."
          : `${w.sentence(w.count(bags, "bag"))} for ${people(here.length)}.`
      }
      sub={
        all.length === 0
          ? "Nobody has a bag here tonight."
          : "Count the shelf before you close. If one is missing, tap whose it is."
      }
      home={paths.today}
      wide
      footer={
        <>
          <Button large busy={busy} onPress={() => void right()}>
            That is right
          </Button>
          <Button kind={shape === "phone" ? "plain" : "soft"} large={shape !== "phone"} to={paths.find}>
            There is one too many
          </Button>
        </>
      }
      under={
        first.length > 0 ? (
          <T k="small" tone="soft" center={shape === "phone"}>
            {`${w.list(first)} ${first.length === 1 ? "gets" : "get"} a message that the coffee was picked up. If that is wrong, one tap tells us.`}
          </T>
        ) : undefined
      }
    >
      <Wrong>{wrong}</Wrong>
      {shape === "phone" ? (
        <Box gap={9}>{all.map(card)}</Box>
      ) : (
        <Box row wrap at="stretch" gap={12}>
          {all.map((p) => (
            <View key={p.key} style={{ width: 300, flexGrow: 1, maxWidth: "49.4%" }}>
              {card(p)}
            </View>
          ))}
        </Box>
      )}
      <ReadyBags />
    </Pane>
  );
}

interface Counted {
  readonly bags: number;
  /** What the shelf said before this count. */
  readonly was: number;
  readonly roastedOn: string;
}

/** Bags that anybody can buy: one of them may have been sold at the register. */
function ReadyBags() {
  const { shop } = useShop();
  const coffees = useAsk(listShopCoffees, { params: { shop } }, { keep: true, fresh: 15 });
  const [wrong, setWrong] = useState<string | null>(null);
  const [counted, setCounted] = useState<Readonly<Record<string, Counted>>>({});
  // A line stays while somebody counts, also when they have counted it down to none: the last tap may have been one too many.
  const all = (coffees.data?.coffees ?? []).flatMap((c) =>
    c.sizes.flatMap((s) => {
      const mine = counted[s.id];
      const bags = s.ready?.bags ?? 0;
      const roastedOn = mine?.roastedOn ?? s.ready?.roastedOn;
      return roastedOn && (mine || bags > 0)
        ? [{ c, s, n: mine?.bags ?? bags, was: mine?.was ?? bags, roastedOn }]
        : [];
    }),
  );
  if (all.length === 0) return null;
  return (
    <Box gap={9}>
      <T k="small" tone="soft" style={{ paddingHorizontal: 4 }}>
        Bags that anybody can buy on your page
      </T>
      {all.map(({ c, s, n, was, roastedOn }) => {
        const set = (bags: number) => {
          if (bags === n) return;
          setCounted((all) => ({ ...all, [s.id]: { bags, was, roastedOn } }));
          // Three times "one less" are three taps in one second, and each of them counts.
          void tap(shop, { what: "ready_bags", size: s.id, saw: n, bags, roastedOn }).then((says) =>
            setWrong(says.is === "no" ? whyNot(says.code) : null),
          );
        };
        return (
          <Card key={s.id} p={12}>
            <Box row wrap gap={12} style={{ rowGap: 6 }}>
              <Thumb look={c.look} />
              <Box flex style={{ minWidth: 170 }}>
                <T k="row" w={600}>{`${w.shortCoffee(c.name)}, ${s.label}`}</T>
                <T k="note" tone="soft">
                  {n === was ? "Did you sell one at the register?" : `${was} before the count`}
                </T>
              </Box>
              <Box row gap={10} style={{ marginLeft: "auto" }}>
                <Step
                  sign="minus"
                  label={`One bag less of ${c.name}`}
                  size={48}
                  off={n <= 0}
                  onPress={() => set(Math.max(0, n - 1))}
                />
                <TypedNum
                  value={String(n)}
                  label={`Bags of ${c.name}`}
                  size={34}
                  width={52}
                  isLate
                  onChange={(to) => set(Math.min(MOST_READY, Math.round(to)))}
                />
                <Step
                  sign="plus"
                  label={`One bag more of ${c.name}`}
                  size={48}
                  off={n >= MOST_READY}
                  onPress={() => set(Math.min(MOST_READY, n + 1))}
                />
              </Box>
            </Box>
          </Card>
        );
      })}
      <Wrong>{wrong}</Wrong>
    </Box>
  );
}
