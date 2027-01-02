import { buyItAgain, type ShelfBag } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Card } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { STRONG } from "@eightblocks/phone/look/type";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { finishedBag } from "./finished-kept";
import { changeBagAtHome, renewShelf, useShelf } from "./use-shelf";
import { centsPerCup } from "./words";

/** "That was 18 cups" (App 6.15), what they think of it, and when it can be had again. */
export function FinishedSheet() {
  const { bag: id } = useLocalSearchParams<{ bag: string }>();
  const shelf = useShelf().data;
  // The bag has left the shelf, and this sheet still speaks about it.
  const [bag] = useState(() => finishedBag(id));
  const cents = bag ? centsPerCup(bag) : null;
  return (
    <Sheet title="Finished">
      {bag ? (
        <>
          <Box row gap={14}>
            <Thumb look={bag.look} size={64} />
            <Box flex gap={2}>
              <T k="card">{`That was ${w.count(bag.full, "cup")}`}</T>
              {cents ? <T tone="soft">{`About ${w.usd(cents)} a cup`}</T> : null}
            </Box>
          </Box>
          <Opinion bag={bag} />
          {bag.coffee && shelf ? (
            <NextOne coffee={bag.coffee} bag={bag} today={shelf.today} timeZone={shelf.timeZone} />
          ) : null}
        </>
      ) : (
        <T k="body" tone="soft">
          This bag is finished. What you think of it goes into your notes.
        </T>
      )}
    </Sheet>
  );
}

function Opinion({ bag: b }: { readonly bag: ShelfBag }) {
  const goInstead = useGoInstead();
  const { large } = useLook();
  const { busy, wrong, run } = usePress();
  const [again, setAgain] = useState(b.again);
  const order = b.order?.item ? { number: b.order.number, item: b.order.item } : null;
  // The coffees of a set have no answer of their own, and neither has one that they said something about already.
  if (b.again !== null || (b.order && !order)) return null;
  const answer = async (yes: boolean) => {
    // "Not for me" asks what was off, on a page of its own (App 5.43).
    if (!yes && order) return goInstead(paths.againNot(order.number, order.item));
    const isDone = await run(async () => {
      if (order)
        await ask(buyItAgain, {
          params: { number: order.number },
          body: { item: order.item, again: yes, note: b.note },
        });
      else await changeBagAtHome(b.id, { again: yes });
      await renewShelf();
    });
    if (!isDone) return;
    feel.done();
    setAgain(yes);
  };
  if (again !== null)
    return (
      <T k="body" tone="soft" accessibilityLiveRegion="polite">
        {again ? "You would buy it again. It stands in your notes." : "Not for you. It stands in your notes."}
      </T>
    );
  return (
    <Box gap={14}>
      <T k="body" tone="soft">
        Would you buy it again?
      </T>
      <Wrong>{wrong}</Wrong>
      <Box row={!large} gap={10}>
        <Button kind="soft" flex={!large} onPress={() => void answer(false)} off={busy}>
          Not for me
        </Button>
        <Button flex={!large} onPress={() => void answer(true)} busy={busy}>
          Yes
        </Button>
      </Box>
    </Box>
  );
}

function NextOne({
  coffee: c,
  bag: b,
  today,
  timeZone,
}: {
  readonly coffee: NonNullable<ShelfBag["coffee"]>;
  readonly bag: ShelfBag;
  readonly today: string;
  readonly timeZone: string;
}) {
  const { large } = useLook();
  const [title, sub] = c.ready
    ? ["A fresh bag is ready", `Roasted ${w.day(c.ready, today)}`]
    : c.roast
      ? [
          `It roasts ${w.onWhen(c.roast.on, today)}`,
          `Order by ${w.deadline(c.roast.orderBy, timeZone, today)}`,
        ]
      : [null, null];
  if (!title) return null;
  return (
    <Card p={14}>
      <Box row={!large} gap={14}>
        <Box row gap={14} flex={!large}>
          <Thumb look={c.look} />
          <Box flex gap={1}>
            <T k="row" w={STRONG}>
              {title}
            </T>
            <T k="small" tone="soft">
              {sub}
            </T>
          </Box>
        </Box>
        <Box>
          <Button small narrow={!large} to={paths.buyAgain(c.shop.slug, c.slug, b.id)}>
            {`Buy, ${w.price(c.priceCents)}`}
          </Button>
        </Box>
      </Box>
    </Card>
  );
}
