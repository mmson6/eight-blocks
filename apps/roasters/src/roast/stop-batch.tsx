import { lookAtBatch, stopBatch } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGoInstead } from "@eightblocks/phone/kit/go";
import { Loaded, StillComing } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { inPounds } from "./plan";

const dayOnly = (on: string) => w.longDay(on).replace(/^\w+, /, "");

/** One roast leaves the shelf, and everybody who bought it here hears of it (4.15). Without a coffee: which one? */
export function StopBatchSheet() {
  const { coffee, on } = useLocalSearchParams<{ coffee?: string; on?: string }>();
  const { shop, work } = useShop();
  const [chosen, setChosen] = useState<{ product: string; roasted: string } | null>(
    coffee && on ? { product: coffee, roasted: on } : null,
  );
  const [isBad, setIsBad] = useState(false);
  const [typed, setTyped, wasSent] = useTyped<string | null>(`stop/${coffee ?? ""}/${on ?? ""}`, null);
  const [isOpen, setIsOpen] = useState(false);
  const look = useAsk(lookAtBatch, { params: { shop }, query: chosen ?? {} }, { fresh: 10, keep: true });
  const { busy, wrong, run } = usePersonPress();
  const back = useBack(paths.roast);
  const instead = useGoInstead();
  if (!look.data)
    return (
      <Sheet title="Take a roast off sale">
        <StillComing of={[look]} />
      </Sheet>
    );
  const c = chosen ? look.data.chosen : null;
  if (!c)
    return (
      <Sheet title="Take a roast off sale">
        <T k="h2">Which one?</T>
        <Loaded of={look}>
          {({ roasts }) => (
            <Rows>
              {roasts.map((r) => (
                <Row
                  key={`${r.product} ${r.roastedOn}`}
                  strong
                  title={r.coffee}
                  sub={`Roasted ${w.when(r.roastedOn, work.today)}. ${w.sentence(w.count(r.bags, "bag"))} bought here`}
                  onPress={() => setChosen({ product: r.product, roasted: r.roastedOn })}
                />
              ))}
              {roasts.length === 0 ? <Row title="Nothing was roasted lately" /> : null}
            </Rows>
          )}
        </Loaded>
      </Sheet>
    );
  const kind = isBad ? "safety" : "quality";
  const message = typed ?? w.stopText(kind, c.coffee, dayOnly(c.roastedOn));
  const tells = w.list([
    ...(c.people > 0 ? [w.count(c.people, "person", "people")] : []),
    ...(c.businesses.length > 0 ? [w.count(c.businesses.length, "café")] : []),
  ]);
  const cafes = c.businesses.length > 0 ? w.cafesBefore({ has: c.cafesHave, all: c.businesses }) : null;
  const stop = () =>
    run(async (key) => {
      const { stopId } = await ask(
        stopBatch,
        {
          params: { shop },
          body: { product: c.product, roastedOn: c.roastedOn, kind, message: message.trim() },
        },
        { key },
      );
      wasSent();
      await renewWork();
      instead(paths.stopped(stopId));
    });
  return (
    <Sheet
      title="Take it off sale"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large kind="dangerSoft" busy={busy} off={message.trim().length < 3} onPress={stop}>
            {tells ? `Stop it, and tell ${tells}` : "Stop it"}
          </Button>
          <Button kind="plain" onPress={back}>
            Not now
          </Button>
        </>
      }
    >
      <T k="h1">{`Take the ${dayOnly(c.roastedOn)} ${w.shortCoffee(c.coffee)} off sale?`}</T>
      <T tone="soft">
        Everybody who bought it here hears from us in your words, and chooses a new bag or the money. You pay
        for it.
      </T>
      <Rows inset={62}>
        <Row
          strong
          title={
            cafes?.title ?? (c.wholesale > 0 ? `${inPounds(c.wholesale)} went to cafés` : "No café has it")
          }
          sub={
            cafes?.text ??
            (c.wholesale > 0
              ? "Call them first: they pour it all day"
              : "They would come first: they pour it all day")
          }
          picture={<Tile icon="cup" shade={c.businesses.length + c.wholesale > 0 ? "amber" : "gray"} />}
        />
        <Row
          strong
          title={`${w.sentence(w.count(c.people, "person", "people"))} here`}
          sub={
            c.shelf > 0
              ? `${w.sentence(w.count(c.shelf, "bag"))} ${c.shelf === 1 ? "is" : "are"} still on your shelf`
              : "None is left on your shelf"
          }
          picture={<Tile icon="people" />}
        />
        {c.website > 0 ? (
          <Row
            strong
            title={`${inPounds(c.website)} from your own website`}
            sub="You write to them. The text is ready on the next page"
            picture={<Tile icon="globe" />}
          />
        ) : null}
        {c.counter > 0 ? (
          <Row
            strong
            title={`${inPounds(c.counter)} at the counter`}
            sub="Nobody knows who. A sign for the door is ready on the next page"
            picture={<Tile icon="store" />}
          />
        ) : null}
      </Rows>
      <Rows inset={62}>
        <Unfold
          title="What they read"
          sub={message}
          picture={<Tile icon="talk" />}
          isOpen={isOpen}
          onPress={() => setIsOpen(!isOpen)}
        >
          <Fields>
            <Field name="Your words" value={message} onChange={setTyped} named tall={130} maxLength={1000} />
          </Fields>
        </Unfold>
        <Row
          title="It could make somebody ill"
          sub="Then it is public, and our phone rings"
          picture={<Tile icon="warning" shade="red" />}
          control={
            <Switch
              label="It could make somebody ill"
              on={isBad}
              onChange={(next) => {
                setIsBad(next);
                setTyped(null);
              }}
            />
          }
        />
      </Rows>
    </Sheet>
  );
}
