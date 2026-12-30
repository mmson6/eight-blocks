import { cannotMake, getShopOrder } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { REASONS, type Reason } from "../roast/reasons";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";

/** The shop cannot make an order, and the customer picks what happens (3.14). */
export function CannotMakeSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const { shop } = useShop();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 10 });
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState("");
  const [only, setOnly] = useState<readonly string[]>([]);
  const { busy, wrong, run } = usePress();
  const back = useBack(paths.orders);
  const o = order.data;
  if (!o)
    return (
      <Sheet title="We cannot make it" tall>
        <StillComing of={[order]} />
      </Sheet>
    );
  const first = w.firstName(o.called) || "The customer";
  const send = () =>
    run(async () => {
      if (!reason) return;
      await ask(cannotMake, {
        params: { shop, number },
        body: { reason, note: note.trim() || null, items: only.length > 0 ? [...only] : null },
      });
      await renewWork();
      say(`We ask ${first}.`);
      back();
    });
  return (
    <Sheet
      title="We cannot make it"
      tall
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large off={!reason} busy={busy} onPress={send}>
            {`Ask ${first}`}
          </Button>
        </>
      }
    >
      <T k="h2">{`Why? ${first} will read this.`}</T>
      {o.lineItems.length > 1 ? (
        <Rows title="Only some of it? Tap which">
          {o.lineItems.map((i) => {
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
