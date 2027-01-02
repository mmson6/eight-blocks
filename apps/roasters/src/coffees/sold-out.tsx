import { backForRoast, type CoffeeSheet, setCoffeeState } from "@eightblocks/contracts";
import type { CoffeeStep } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Choice, Hint } from "../kit/parts";
import { paths } from "../paths";
import { useTrouble } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTap } from "../taps/use-tap";
import { isForSale, renewCoffees, useCoffee, useCoffees } from "./coffees";
import { waysOf } from "./ways";

/** Sold out for one roast, or longer (5.3). It is two taps, because it is said while somebody waits at the counter. */
export function SoldOutSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <OfOne id={id} /> : <Which />;
}

/** From the menu of our icon, or from Siri: nobody has said yet which one. */
function Which() {
  const of = useCoffees();
  const instead = useGoInstead();
  const all = of.data?.coffees.filter(isForSale) ?? [];
  if (!of.data)
    return (
      <Sheet title="Sold out">
        <StillComing of={[of]} />
      </Sheet>
    );
  return (
    <Sheet title="Sold out">
      <T k="h2">{all.length === 0 ? "Nothing is for sale now." : "Which one is sold out?"}</T>
      <Rows>
        {all.map((c) => (
          <Row
            key={c.id}
            title={w.shortCoffee(c.name)}
            sub={c.state.is === "sold_out" ? "Sold out already" : undefined}
            picture={<Thumb look={c.look} size={44} />}
            onPress={() => instead(paths.soldOut(c.id))}
          />
        ))}
      </Rows>
    </Sheet>
  );
}

function OfOne({ id }: { readonly id: string }) {
  const of = useCoffee(id);
  if (!of.data)
    return (
      <Sheet title="Sold out">
        <StillComing of={[of]} />
      </Sheet>
    );
  return <Ask coffee={of.data} />;
}

function Ask({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop, work, can } = useShop();
  const back = useBack(paths.coffees);
  const press = usePress();
  const { run } = press;
  const out = useTap();
  const hasNoSignal = useTrouble() !== null;
  const ways = waysOf(c, can.manager, work.today);
  const [next, setNext] = useState<CoffeeStep>(ways[0]?.next ?? "sold_out");
  const params = { shop, id: c.id };
  const name = w.shortCoffee(c.name);
  const isBack = next === "on_sale";
  const [busy, wrong] = [press.busy || out.busy, press.wrong ?? out.wrong];
  /** There is no more of it, whether there is a signal or not. So this one is kept, and goes out by itself (rule 22). */
  const isOut = next === "out_once" || next === "sold_out";
  const save = async () => {
    if (isOut) {
      const on = next === "out_once" ? (c.next?.on ?? null) : null;
      if (!(await out.run({ what: "sold_out", coffee: c.id, on }))) return;
      say(
        hasNoSignal
          ? `${name} is sold out as soon as there is a signal.`
          : `${name} is sold out${on ? " for this roast" : ""}.`,
      );
      return back();
    }
    await run(async () => {
      await ask(setCoffeeState, { params, body: { state: next } });
      await renewCoffees();
      feel.done();
      say(
        {
          season_over: `${name} is over for the season.`,
          draft: `${name} is off your page.`,
          on_sale: `${name} is on sale again.`,
        }[next],
      );
      back();
    });
  };
  const thereIsSome = () =>
    run(async () => {
      await ask(backForRoast, { params });
      await renewCoffees();
      feel.done();
      say(`${name} is on sale again.`);
      back();
    });
  const isOff = ways[0]?.next === "on_sale";
  return (
    <Sheet
      title={isOff ? "Sell it again" : "Sold out"}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void save()}>
            {isBack
              ? "Put it on sale"
              : next === "draft"
                ? "Take it off"
                : next === "season_over"
                  ? "Over for the season"
                  : "Mark it sold out"}
          </Button>
        </>
      }
    >
      <T k="h2">{isOff ? `${name} again?` : `No more ${name}?`}</T>
      {c.state.is === "out_once" ? (
        <Hint
          icon="clock"
          shade="amber"
          end={
            c.state.part ? undefined : (
              <Button kind="soft" small narrow busy={busy} onPress={() => void thereIsSome()}>
                There is some
              </Button>
            )
          }
        >
          {`Nobody can order it for ${w.onDay(c.state.on, work.today)} anymore. For the roast after that it is there again by itself.`}
        </Hint>
      ) : null}
      <Rows inset={56}>
        {ways.map((way) => (
          <Row
            key={way.next}
            title={way.title}
            sub={way.sub}
            on={next === way.next}
            unmarked
            picture={<Choice on={next === way.next} />}
            onPress={() => {
              feel.tick();
              setNext(way.next);
            }}
          />
        ))}
      </Rows>
      {hasNoSignal && isOut ? (
        <Hint icon="warning" shade="amber">
          There is no signal. It goes out by itself later, and until then people can still buy it.
        </Hint>
      ) : null}
      {c.ordered > 0 && !isBack ? (
        <T k="small" tone="soft">
          {`${w.sentence(w.count(c.ordered, "bag"))} that ${c.ordered === 1 ? "is" : "are"} already ordered ${c.ordered === 1 ? "stays" : "stay"} in the roast. Regular orders skip a turn, and we tell them why.`}
        </T>
      ) : null}
      {c.asked > 0 && isBack ? (
        <T k="small" tone="soft">
          {`${w.sentence(w.count(c.asked, "person", "people"))} asked for it.`}
        </T>
      ) : null}
    </Sheet>
  );
}
