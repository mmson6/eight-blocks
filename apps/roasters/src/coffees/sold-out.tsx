import { backForRoast, type CoffeeSheet, setCoffeeState, soldOutOnce } from "@eightblocks/contracts";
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
import { useShop } from "../shop/shop";
import { isForSale, renewCoffees, useCoffee, useCoffees } from "./coffees";

type Next = "once" | "sold_out" | "season_over" | "draft" | "on_sale";
interface Way {
  readonly next: Next;
  readonly title: string;
  readonly sub: string;
}
/** What can be said about it now. Staff says "sold out" and "on sale", and whoever leads the shop the rest. */
export function waysOf(
  c: Pick<CoffeeSheet, "saleState" | "next" | "after" | "without">,
  o: { readonly leads: boolean; readonly today: string },
): readonly Way[] {
  const isOff = c.saleState !== "on_sale";
  const ways: Way[] = [];
  if (isOff)
    ways.push({
      next: "on_sale",
      title: "On sale again",
      sub: "Whoever asked for it hears it at 8:00 am",
    });
  if (!isOff && c.next && c.without === null)
    ways.push({
      next: "once",
      title: `Only for the roast ${w.onDay(c.next.on, o.today)}`,
      sub: c.after
        ? `On sale again for ${w.onDay(c.after, o.today)}`
        : "For the roast after that it is there again by itself",
    });
  if (c.saleState !== "sold_out")
    ways.push({
      next: "sold_out",
      title: "Until I turn it on again",
      sub: "People can say “Tell me when it is back”",
    });
  if (o.leads && c.saleState !== "season_over")
    ways.push({
      next: "season_over",
      title: "Over for the season",
      sub: "At the end of your page. People can still ask for it",
    });
  if (o.leads) ways.push({ next: "draft", title: "Take it off my page", sub: "Past orders keep it" });
  return ways;
}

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
    <Sheet title="Sold out" tall={all.length > 6}>
      <T k="h2">{all.length === 0 ? "Nothing is for sale now." : "Which one is sold out?"}</T>
      <Rows>
        {all.map((c) => (
          <Row
            key={c.id}
            title={w.shortCoffee(c.name)}
            sub={c.saleState === "sold_out" ? "Sold out already" : undefined}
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
  const { shop, work, leads } = useShop();
  const back = useBack(paths.coffees);
  const { busy, wrong, run } = usePress();
  const ways = waysOf(c, { leads, today: work.today });
  const [next, setNext] = useState<Next>(ways[0]?.next ?? "sold_out");
  const params = { shop, id: c.id };
  const name = w.shortCoffee(c.name);
  const isBack = next === "on_sale";
  const save = () =>
    run(async () => {
      if (next === "once") await ask(soldOutOnce, { params });
      else await ask(setCoffeeState, { params, body: { state: next } });
      await renewCoffees();
      feel.done();
      say(
        {
          once: `${name} is sold out for this roast.`,
          sold_out: `${name} is sold out.`,
          season_over: `${name} is over for the season.`,
          draft: `${name} is off your page.`,
          on_sale: `${name} is on sale again.`,
        }[next],
      );
      back();
    });
  const thereIsSome = () =>
    run(async () => {
      await ask(backForRoast, { params });
      await renewCoffees();
      feel.done();
      say(`${name} is on sale again.`);
      back();
    });
  const isOff = c.saleState !== "on_sale";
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
      {c.without ? (
        <Hint
          icon="clock"
          shade="amber"
          end={
            <Button kind="soft" small narrow busy={busy} onPress={() => void thereIsSome()}>
              There is some
            </Button>
          }
        >
          {`Nobody can order it for ${w.onDay(c.without, work.today)} any more. For the roast after that it is there again by itself.`}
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
