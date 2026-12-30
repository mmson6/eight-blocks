import { getShopOrder } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { REASONS, type Reason } from "../roast/reasons";
import { useShop } from "../shop/shop";
import { calls, useLeaves } from "../taps/leaves";

/** The shop cannot make an order, and the customer picks what happens (3.14). */
export function CannotMakeSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const { shop } = useShop();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 10 });
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote, wasSent] = useTyped(`cannot-make/${number}`, "");
  const [only, setOnly] = useState<readonly string[]>([]);
  const { wrong, run } = useLeaves();
  const back = useBack(paths.orders);
  const o = order.data;
  if (!o)
    return (
      <Sheet title="We cannot make it">
        <StillComing of={[order]} />
      </Sheet>
    );
  const first = w.firstName(o.called) || "The customer";
  // A bag that is there already needs nobody to make it.
  const isThere = (id: string) => o.items.find((i) => i.id === id)?.roastedOn != null;
  const some = o.lineItems.filter((i) => !isThere(i.item));
  const send = () => {
    if (!reason) return;
    const body = { reason, note: note.trim() || null, items: only.length > 0 ? [...only] : null };
    const says = `We ask ${first}`;
    if (
      run({
        shop,
        says,
        number,
        asks: true,
        calls: [calls("cannotMake", { params: { shop, number }, body })],
      })
    ) {
      wasSent();
      back();
    }
  };
  return (
    <Sheet
      title="We cannot make it"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large off={!reason} onPress={send}>
            {`Ask ${first}`}
          </Button>
        </>
      }
    >
      <T k="h2">{`Why? ${first} will read this.`}</T>
      {some.length > 1 ? (
        <Rows title="Only some of it? Tap which">
          {some.map((i) => {
            const on = only.includes(i.item);
            return (
              <Row
                key={i.item}
                title={`${w.shortCoffee(i.name)}, ${i.size}`}
                on={on}
                onPress={() => setOnly(on ? only.filter((x) => x !== i.item) : [...only, i.item])}
              />
            );
          })}
        </Rows>
      ) : null}
      <Rows>
        {REASONS.map((r) => (
          <Row key={r.key} title={r.says} on={r.key === reason} onPress={() => setReason(r.key)} />
        ))}
      </Rows>
      <Fields>
        <Field
          name="A few words of yours"
          value={note}
          onChange={setNote}
          placeholder="They read it below your reason"
          named
          tall={80}
          maxLength={280}
        />
      </Fields>
      <Hint>
        {`${first} chooses: ${o.next ? `your roast on ${w.monthDay(o.next.on)}` : "your next roast"}, another coffee, or the money. No answer means the money.`}
      </Hint>
      <T k="note" tone="soft">
        {`If ${first} takes the money, it counts as an order that you cancelled.`}
      </T>
    </Sheet>
  );
}
