import { type Today, takeOffShelf } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { letterOf, useToTheShelf } from "./hand";
import { bagsOf, type Theirs } from "./theirs";

/** The money went back, or nobody came: the bag still stands there, and belongs to nobody anymore (3.16). */
export function TakeOff({
  theirs: t,
  off,
}: {
  readonly theirs: Theirs;
  readonly off: Today["offShelf"][number];
}) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const toTheShelf = useToTheShelf();
  // Of an order that was cancelled early only the ready bag stands there. The rest was never made.
  const there = t.items.filter((i) => off.items.some((x) => x.item === i.item));
  const isOne = bagsOf(there) === 1;
  const stopped = there.filter((i) => i.stopped);
  const names = [...new Set(stopped.map((i) => w.shortCoffee(i.name)))];
  const notForAnybody =
    stopped.length === 0
      ? ""
      : stopped.length < there.length
        ? ` The ${w.list(names)} ${names.length === 1 ? "was stopped, so nobody else gets that one" : "were stopped, so nobody else gets those"}.`
        : ` Its roast was stopped, so nobody else gets ${isOne ? "it" : "them"}.`;
  const take = (sellAgain: boolean) =>
    run(async () => {
      const { bags } = await ask(takeOffShelf, { params: { shop, number: t.number }, body: { sellAgain } });
      await renewWork();
      say(
        sellAgain
          ? `${w.sentence(w.count(bags, "bag"))} can be bought on your page again.`
          : "It is off the shelf.",
      );
      toTheShelf();
    });
  const why = {
    // Of a gift it went back to whoever gave it, and the name here is of whoever drinks it.
    money_back: `The money went back${off.isGift ? "" : ` to ${t.first}`}. ${isOne ? "It belongs" : "They belong"} to you.`,
    new_bag: `${t.first} gets another one instead. ${isOne ? "This one belongs" : "These belong"} to you.`,
    nobody_came: `Nobody came for ${isOne ? "it" : "them"}${off.isNewBag ? "" : ", and you are paid"}. ${isOne ? "It is" : "They are"} yours.`,
  }[off.because];
  return (
    <Pane
      title={`Take ${t.first}’s ${isOne ? "bag" : "bags"} off the shelf.`}
      sub={`${why}${notForAnybody}`}
      home={paths.orders}
      footer={
        <>
          <Button large busy={busy} onPress={() => take(false)}>
            {isOne ? "It is off the shelf" : "They are off the shelf"}
          </Button>
          {off.sellable > 0 ? (
            <Button kind="soft" large busy={busy} onPress={() => take(true)}>
              {off.sellable === 1 ? "Sell it again" : `Sell ${off.sellable} again`}
            </Button>
          ) : null}
        </>
      }
    >
      <Rows inset={84}>
        {there.map((i) => (
          <Row
            key={i.item}
            strong
            title={`${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.name}`}
            sub={`${i.size}, ${w.grind(i.grind)}. Under ${letterOf(t.called)}`}
            picture={<Thumb look={i.look} />}
          />
        ))}
      </Rows>
      {off.sellable > 0 ? (
        <>
          <T tone="soft">
            It is fresh enough. Take the sticker with the name off, and it stands on your page as a ready bag.
          </T>
          <Rows inset={62}>
            <Row
              title="Print a sticker without a name"
              sub="The coffee, and the day of its roast"
              picture={<Tile icon="printer" />}
              to={paths.stickers({
                order: t.number,
                // Ground coffee is sold to nobody else.
                items: there
                  .filter((i) => i.grind === "whole_bean")
                  .map((i) => i.item)
                  .join(","),
                plain: "1",
              })}
            />
          </Rows>
        </>
      ) : null}
      <Wrong>{wrong}</Wrong>
    </Pane>
  );
}
