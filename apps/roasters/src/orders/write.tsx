import { getShopOrder } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Chip } from "@eightblocks/phone/kit/pick";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Bubble } from "../kit/bubble";
import { Pane } from "../kit/pane";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { useTrouble } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { calls, useLeaves, useWordsFor } from "../taps/leaves";

const MOST = 1000;
/** Words between the shop and one customer. We send them, so nobody sees the address of the other (3.15). */
export function WritePage({ number = "" }: { readonly number?: string }) {
  const { shop, work } = useShop();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 5, every: 30 });
  const [text, setText] = useTyped(`write/${number}`, "");
  const { wrong, run } = useLeaves();
  const unsent = useWordsFor(number);
  const hasNoSignal = useTrouble() !== null;
  const o = order.data;
  if (!work.mayWrite)
    return (
      <Pane title="Write to them" home={paths.order(number)} leave="close">
        <Hint icon="lock">An owner decides who of the team writes to customers.</Hint>
      </Pane>
    );
  const first = o ? w.firstName(o.gift ? o.customer.name : o.called) : "";
  const send = () => {
    const words = text.trim();
    const one = calls("writeToCustomer", { params: { shop, number }, body: { body: words } });
    if (run({ shop, says: `This goes to ${first}`, number, calls: [one], back: () => setText(words) }))
      setText("");
  };
  return (
    <Pane
      title={o ? `Write to ${first}` : "Write to them"}
      home={paths.order(number)}
      leave="close"
      long
      footer={
        <Button large off={text.trim().length < 2} onPress={send}>
          Send it
        </Button>
      }
    >
      <Loaded of={order} needs="A message">
        {(x) => (
          <Box gap={12}>
            {x.talk.map((t) => (
              <Bubble
                key={t.at}
                isOurs={t.author === "roastery"}
                sub={`${w.dayAndTime(t.at, work.timeZone, work.today)}${t.author === "us" ? ", by Eight Blocks" : ""}`}
              >
                {w.talkLine(t.body, "you")}
              </Bubble>
            ))}
            {unsent.map((words) => (
              <Bubble
                key={words}
                isOurs
                sub={hasNoSignal ? "Goes out as soon as there is a signal" : "Goes out in a moment"}
              >
                {words}
              </Bubble>
            ))}
          </Box>
        )}
      </Loaded>
      <Fields>
        <Field
          name="Your message"
          value={text}
          onChange={setText}
          placeholder={first ? `Hi ${first}, …` : undefined}
          named
          tall={110}
          maxLength={MOST}
        />
      </Fields>
      {text === "" ? (
        <Box row wrap gap={8}>
          {w.MESSAGE_STARTS.map((s) => (
            <Chip key={s.id} onPress={() => setText(s.text)}>
              {s.name}
            </Chip>
          ))}
        </Box>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Hint icon="lock">
        We send it as an email from us, and pass on the answer. You do not see each other’s address.
      </Hint>
    </Pane>
  );
}
