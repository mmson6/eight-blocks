import { getShopOrder, type LineItem } from "@eightblocks/contracts";
import { isHeld } from "@eightblocks/core/live";
import { useAsk, useAskAll } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Hint } from "../kit/parts";
import { PersonCard } from "../kit/person-card";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { handOver, useTap } from "../taps/use-tap";
import { useWork } from "../today/work";
import { colorsIn } from "./cards";
import { Handed, letterOf, Stopped, useHereOf, useLoose, useSeen, WITH_THE_READY } from "./hand";
import { OrderPage } from "./order";
import { outSince, theirsOf } from "./theirs";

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

/**
 * One person with two orders: all bags at once (3.18). `code`: they have shown the one of the first bag. `id`: the shop wants a code each time, and
 * somebody has seen a photo ID instead.
 */
export function BothPage({
  numbers = "",
  code,
  proof,
  id,
}: {
  readonly numbers?: string;
  readonly code?: string;
  readonly proof?: string;
  readonly id?: string;
}) {
  const { shop, work } = useShop();
  const all = numbers.split(/[+ ]/).filter(Boolean);
  const ask = (number: string) => ({ params: { shop, number } });
  const { day, taps, toSetAside, pickups } = useWork();
  const isLoose = useLoose();
  const known: Parameters<typeof handOver>[1] | null = code
    ? { proof: proof === "qr" ? "qr" : "code", code }
    : id
      ? { proof: "name", idSeen: true }
      : null;
  const needsCode = (day.data?.needsCode ?? false) && !known;
  const [without, setWithout] = useState<readonly string[]>([]);
  const { busy, wrong, run } = useTap();
  const here = useHereOf(all);
  useSeen(here);
  const lines = [...pickups, ...toSetAside].filter((l) => all.includes(l.number));
  const [first] = lines;
  // Lists forget a bag as soon as it is out of the shop. The orders know it for as long as it can be taken back.
  const orders = useAskAll(getShopOrder, all.map(ask), { fresh: 10 });
  const one = useAsk(getShopOrder, ask(all[0] ?? ""), { fresh: 10, when: all.length > 0 });
  /** What they gave them here. null: this page came after that, from the screen that rang or from a notice. */
  const [given, setGiven] = useState<readonly string[] | null>(null);
  const gave = given ?? all;
  const gone = gave.flatMap((number) => {
    const o = orders.find((x) => x.number === number);
    const out = outSince(number, taps, o);
    const theirs = theirsOf(
      o,
      lines.find((l) => l.number === number),
    );
    return out && theirs ? [{ out, theirs }] : [];
  });
  if (gone.length > 0 && gone.length === gave.length)
    return (
      <Handed
        theirs={gone.map((g) => g.theirs)}
        out={{
          at: Math.max(...gone.map((g) => g.out.at)),
          until: Math.min(...gone.map((g) => g.out.until)),
          waits: gone.some((g) => g.out.waits),
        }}
      />
    );
  if (!first && one.data === undefined)
    return (
      <Pane title="" home={paths.orders}>
        <Loaded of={one} needs="These bags">
          {() => null}
        </Loaded>
      </Pane>
    );
  if (!first)
    return (
      <Pane title="These bags are gone." home={paths.orders}>
        <T tone="soft">Somebody has handed them over, or the orders were cancelled.</T>
      </Pane>
    );
  // Somebody else was faster with the others, or they were cancelled.
  if (lines.length === 1)
    return (
      <OrderPage
        number={first.number}
        {...(code ? { code } : {})}
        {...(proof ? { proof } : {})}
        {...(id ? { id } : {})}
      />
    );
  const name = w.firstName(first.called);
  const stopped = lines.find((l) => isHeld(l.state));
  if (stopped && lines.every((l) => isHeld(l.state))) {
    const t = theirsOf(undefined, stopped);
    if (t) return <Stopped theirs={t} />;
  }
  const chosen = lines.filter((l) => !without.includes(l.number) && !isHeld(l.state));
  const bagsOf = (some: readonly LineHere[]) => some.reduce((n, l) => n + bagsIn(w.thatGo(l.items)), 0);
  const [loose, named] = [lines.filter((l) => isLoose(l.number)), lines.filter((l) => !isLoose(l.number))];
  const areThere = (n: number) => `${w.count(n, "bag")} ${n === 1 ? "is" : "are"}`;
  const where = [
    named.length > 0 ? `${areThere(bagsOf(named))} under ${letterOf(first.called)}` : "",
    loose.length > 0 ? `${areThere(bagsOf(loose))} ${WITH_THE_READY}` : "",
  ].filter(Boolean);
  const give = async () => {
    if (
      await run(
        handOver(
          chosen.map((l) => l.number),
          known ?? undefined,
        ),
      )
    )
      setGiven(chosen.map((l) => l.number));
  };
  return (
    <Pane
      title={`${name} has ${w.numberWord(lines.length)} orders.`}
      sub={`${w.sentence(where.join(", and "))}.`}
      home={paths.orders}
      footer={
        needsCode ? (
          <Button large to={paths.codeFor(...lines.map((l) => l.number))}>
            Ask for the code
          </Button>
        ) : (
          <Button large busy={busy} off={chosen.length === 0} onPress={() => void give()}>
            {chosen.length === lines.length
              ? `Hand over ${lines.length === 2 ? "both" : `all ${lines.length}`}`
              : chosen.length === 0
                ? "Hand over"
                : `Hand over ${w.numberWord(chosen.length)} of ${w.numberWord(lines.length)}`}
          </Button>
        )
      }
    >
      {needsCode ? (
        <Hint icon="qr">You want a code each time. The code of one order is enough.</Hint>
      ) : known ? (
        <Hint icon="check">
          {known.code ? "Their code is right." : `Does the photo ID say “${first.called}”?`}
        </Hint>
      ) : null}
      <Box gap={10}>
        {lines.map((l) => {
          const on = chosen.includes(l);
          return (
            <PersonCard
              key={l.number}
              name={w.list(w.eachCoffee(w.thatGo(l.items)).map((i) => w.shortCoffee(i.name)))}
              size={21}
              lines={[
                // Two coffees in the same size and grind say it once.
                w.list([
                  ...new Set(
                    w
                      .thatGo(l.items)
                      .map(
                        (i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.size}, ${w.grind(i.grind)}`,
                      ),
                  ),
                ]),
                w.staysHere(l.items) ? `${w.staysHere(l.items)}. ${w.whyItStays(l.items)}` : "",
                whence(l, work.today),
              ].filter(Boolean)}
              colors={colorsIn([l])}
              badge={isHeld(l.state) ? { says: "Stopped. It stays here", shade: "red" } : null}
              {...(isHeld(l.state) ? { end: null } : { ticked: on })}
              quiet={isHeld(l.state)}
              {...(isHeld(l.state)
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
        <T
          w={600}
          style={{ flexShrink: 1 }}
        >{`${lines.length === 2 ? "Both" : "All"} are paid. Nothing to collect.`}</T>
      </Box>
      <Wrong>{wrong}</Wrong>
    </Pane>
  );
}
