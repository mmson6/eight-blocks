import type { LineItem } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { PersonCard } from "../kit/person-card";
import { paths } from "../paths";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { useTaps } from "../taps/queue";
import { handOver, useTap } from "../taps/use-tap";
import { useWork } from "../today/work";
import { colorsIn } from "./cards";
import { Handed, letterOf, Stopped, useHereOf, useSeen } from "./hand";
import { Empty, useShelf } from "./lists";
import { byPerson } from "./people";
import { theirsOf, UNDO_MS } from "./theirs";

const bagsIn = (items: readonly LineItem[]) => items.reduce((n, i) => n + i.quantity, 0);
/** "Tuesday’s roast", or that it was bought from the ready bags. */
const whence = (l: LineHere, today: string): string =>
  l.fromReady
    ? "From the bags that were ready"
    : l.roastedOn
      ? `Roasted ${w.when(l.roastedOn, today)}`
      : l.roastOn
        ? `Roasts ${w.when(l.roastOn, today)}`
        : "";

/** One person with two orders: all bags at once (3.18). */
export function BothPage({ numbers = "" }: { readonly numbers?: string }) {
  const { shop, work } = useShop();
  const all = numbers.split(/[+ ]/).filter(Boolean);
  const { toSetAside, pickups } = useWork();
  const [without, setWithout] = useState<readonly string[]>([]);
  const { busy, wrong, run } = useTap();
  const here = useHereOf(all);
  useSeen(here);
  const taps = useTaps().filter((t) => t.shop === shop);
  const lines = [...pickups, ...toSetAside].filter((l) => all.includes(l.number));
  const handed = taps.findLast(
    (t) => t.tap.what === "hand_over" && t.tap.numbers.some((n) => all.includes(n)),
  );
  const [first] = lines;
  const [given, setGiven] = useState<{ readonly at: number; readonly lines: readonly LineHere[] } | null>(
    null,
  );
  if (given) {
    const passed = Date.now() - given.at;
    const theirs = given.lines.map((l) => theirsOf(undefined, l)).filter((t) => t !== null);
    const isBack = taps.some((t) => t.tap.what === "undo_hand_over" && all.includes(t.tap.number));
    if (!isBack && passed < UNDO_MS)
      return (
        <Handed
          theirs={theirs}
          at={new Date(serverNow() - passed).toISOString()}
          until={serverNow() - passed + UNDO_MS}
          waits={handed ? !handed.isDone : false}
        />
      );
  }
  if (!first)
    return (
      <Pane title="These bags are gone." home={paths.orders}>
        <T tone="soft">Somebody has handed them over, or the orders were cancelled.</T>
      </Pane>
    );
  const name = w.firstName(first.called);
  const stopped = lines.find((l) => l.stopped);
  if (stopped && lines.every((l) => l.stopped)) {
    const t = theirsOf(undefined, stopped);
    if (t) return <Stopped theirs={t} />;
  }
  const chosen = lines.filter((l) => !without.includes(l.number) && !l.stopped);
  const bags = lines.reduce((n, l) => n + bagsIn(l.items), 0);
  const give = async () => {
    if (await run(handOver(chosen.map((l) => l.number)))) setGiven({ at: Date.now(), lines: chosen });
  };
  return (
    <Pane
      title={`${name} has ${w.numberWord(lines.length)} orders.`}
      sub={`${w.count(bags, "bag")} ${bags === 1 ? "is" : "are"} under ${letterOf(first.called)}.`}
      home={paths.orders}
      footer={
        <Button large busy={busy} off={chosen.length === 0} onPress={() => void give()}>
          {chosen.length === lines.length
            ? `Hand over ${lines.length === 2 ? "both" : `all ${lines.length}`}`
            : chosen.length === 0
              ? "Hand over"
              : `Hand over ${w.numberWord(chosen.length)} of ${w.numberWord(lines.length)}`}
        </Button>
      }
    >
      <Box gap={10}>
        {lines.map((l) => {
          const on = chosen.includes(l);
          return (
            <PersonCard
              key={l.number}
              name={w.list(l.items.map((i) => w.shortCoffee(i.name)))}
              size={21}
              lines={[
                w.list(
                  l.items.map(
                    (i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.size}, ${w.grind(i.grind)}`,
                  ),
                ),
                whence(l, work.today),
              ].filter(Boolean)}
              colors={colorsIn([l])}
              badge={l.stopped ? { says: "Stopped. It stays here", shade: "red" } : null}
              {...(l.stopped ? { end: null } : { ticked: on })}
              quiet={l.stopped}
              {...(l.stopped
                ? {}
                : {
                    onPress: () =>
                      setWithout(on ? [...without, l.number] : without.filter((n) => n !== l.number)),
                  })}
            />
          );
        })}
      </Box>
      <Box row gap={8} px={4}>
        <Icon name="check" size={22} stroke={2.6} />
        <T w={600}>{`${lines.length === 2 ? "Both" : "All"} are paid. Nothing to collect.`}</T>
      </Box>
      <Wrong>{wrong}</Wrong>
    </Pane>
  );
}

/** Two with the same first name: whoever stands there says the last one (3.6). */
export function WhichOnePage({ first = "" }: { readonly first?: string }) {
  const { work } = useShop();
  const { all, here } = useShelf();
  const people = byPerson(all.filter((l) => w.firstName(l.called).toLowerCase() === first.toLowerCase()));
  const isHere = (number: string) => here.find((h) => h.orders.some((o) => o.number === number));
  return (
    <Pane
      title={`Which ${first}?`}
      sub={`${w.sentence(w.numberWord(people.length))} people named ${first} have a bag here. Ask for the last name.`}
      home={paths.orders}
    >
      <Box gap={12}>
        {people.map((p) => {
          const [line] = p.lines;
          if (!line) return null;
          const since = isHere(line.number)?.since;
          const at = since ?? line.readyAt;
          return (
            <PersonCard
              key={p.key}
              name={p.called}
              size={32}
              lines={[
                w.bagsLine(p.lines.flatMap((l) => l.items)),
                at
                  ? `${since ? "Here since" : "On the shelf since"} ${w.deadline(at, work.timeZone, work.today).replace(" today", "")}`
                  : "Not on the shelf yet",
              ]}
              colors={colorsIn(p.lines)}
              to={
                p.lines.length > 1 ? paths.both(p.lines.map((l) => l.number)) : paths.orderFound(line.number)
              }
            />
          );
        })}
        {people.length === 0 ? (
          <Empty title={`Nobody here is called ${first}.`}>
            Their bags are gone, or nobody has set them aside.
          </Empty>
        ) : null}
      </Box>
    </Pane>
  );
}
