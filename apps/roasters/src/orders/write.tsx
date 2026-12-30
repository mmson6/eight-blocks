import { getShopOrder, writeToCustomer } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { useShop } from "../shop/shop";

const MOST = 1000;
/** Words between the shop and one customer. We send them, so nobody sees the address of the other (3.15). */
export function WritePage({ number = "" }: { readonly number?: string }) {
  const { shop, work } = useShop();
  const { c } = useLook();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 5, every: 30 });
  const [text, setText] = useState("");
  const { busy, wrong, run } = usePersonPress();
  const o = order.data;
  const first = o ? w.firstName(o.gift ? o.customer.name : o.called) : "";
  const send = () =>
    run(async () => {
      await ask(writeToCustomer, { params: { shop, number }, body: { body: text.trim() } });
      setText("");
      await renew(getShopOrder);
    });
  return (
    <Pane
      title={o ? `Write to ${first}` : "Write to them"}
      home={paths.order(number)}
      leave="close"
      long
      footer={
        <Button large off={text.trim().length < 2} busy={busy} onPress={send}>
          Send it
        </Button>
      }
    >
      <Loaded of={order} needs="A message">
        {(x) => (
          <Box gap={12}>
            {x.talk.map((t) => {
              const isOurs = t.author === "roastery";
              return (
                <Box
                  key={t.at}
                  gap={5}
                  style={{ alignSelf: isOurs ? "flex-end" : "flex-start", maxWidth: "84%" }}
                >
                  <Box
                    px={15}
                    py={11}
                    bg={isOurs ? c.paleBlue : c.card}
                    style={{
                      borderRadius: 22,
                      ...(isOurs ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }),
                    }}
                  >
                    <T k="body" color={isOurs ? c.onPaleBlue : c.ink}>
                      {w.talkLine(t.body, "you")}
                    </T>
                  </Box>
                  <T k="tiny" tone="soft" right={isOurs}>
                    {`${w.dayAndTime(t.at, work.timeZone, work.today)}${t.author === "us" ? ", by Eight Blocks" : ""}`}
                  </T>
                </Box>
              );
            })}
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
      <Wrong>{wrong}</Wrong>
      <Hint icon="lock">
        We send it as an email from us, and pass on the answer. You do not see each other’s address.
      </Hint>
    </Pane>
  );
}
