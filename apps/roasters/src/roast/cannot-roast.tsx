import { cancelRoast, setExtra } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Hint } from "../kit/parts";
import { heads } from "../orders/people";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { calls, useLeaves } from "../taps/leaves";
import { names, personCount } from "../today/matters";
import { useRoast } from "./day";
import { REASONS, type Reason } from "./reasons";
import { peopleFor } from "./who-hears";

/** One coffee of a roast does not work out, and the others do: whoever ordered it chooses what they want instead. */
export function CannotRoastSheet() {
  const { on = "next", coffee: id = "" } = useLocalSearchParams<{ on: string; coffee: string }>();
  const { shop } = useShop();
  const { of, plan } = useRoast(on);
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote, wasSent] = useTyped(`cannot-roast/${on}/${id}`, "");
  const { busy, wrong, run } = usePersonPress();
  const leaves = useLeaves();
  const back = useBack(paths.roast);
  const c = plan?.coffees.find((x) => x.id === id);
  if (!plan || !c)
    return (
      <Sheet title="We cannot roast it">
        <StillComing of={[of]} />
      </Sheet>
    );
  const people = peopleFor(plan, [c]);
  const n = heads(people);
  const cafes = plan.businesses.filter((b) => b.lines.some((l) => l.name === c.name)).map((b) => b.company);
  const send = () => {
    if (!reason) return;
    const params = { shop, id: plan.id };
    const without = { params, body: { reason, note: note.trim() || null, products: [id] } };
    // Nothing of it comes out, so there is none for their own bags either.
    const none =
      c.extra.website + c.extra.wholesale + c.extra.shelf > 0
        ? { params, body: { product: id, website: 0, wholesale: 0, shelf: 0 } }
        : null;
    if (people.length === 0)
      return void run(async () => {
        await ask(cancelRoast, without);
        if (none) await ask(setExtra, none);
        wasSent();
        await renewWork();
        say("Nobody had ordered it.");
        back();
      });
    const all = [calls("cancelRoast", without), ...(none ? [calls("setExtra", none)] : [])];
    if (leaves.run({ shop, says: `We ask ${personCount(n)}`, calls: all })) {
      wasSent();
      back();
    }
  };
  return (
    <Sheet
      title="We cannot roast it"
      footer={
        <>
          <Wrong>{wrong ?? leaves.wrong}</Wrong>
          <Button large off={!reason} busy={busy} onPress={send}>
            {n === 0 ? "Take it out of the roast" : `Ask ${personCount(n)}`}
          </Button>
        </>
      }
    >
      <T k="h2">{`Why no ${w.shortCoffee(c.name)}? They will read this.`}</T>
      <T tone="soft">
        {people.length === 0
          ? "Nobody here has ordered it for this roast."
          : `${w.sentence(personCount(n))} ${n === 1 ? "waits" : "wait"} for it: ${w.withDot(names(people))}`}
      </T>
      {cafes.length > 0 ? (
        <Hint icon="cup" shade="amber">
          {`${w.list(cafes)} ${cafes.length === 1 ? "gets" : "get"} some of it, too. Please call them: we ask only the people who ordered bags here.`}
        </Hint>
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
        {`Each one chooses: ${plan.next ? `your roast on ${w.monthDay(plan.next)}` : "your next roast"}, another coffee, or the money. No answer means the money. The rest of this roast stays as it is.`}
      </Hint>
    </Sheet>
  );
}
