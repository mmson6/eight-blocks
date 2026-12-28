import { listOrders, listTalks, type OrderBrief, writeAboutOrder, writeToUs } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew, useAsk } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields, Wrong } from "../kit/field";
import { useBack } from "../kit/go";
import { openMenu } from "../kit/menu";
import { Page } from "../kit/page";
import { Card, Row, Rows } from "../kit/rows";
import { T } from "../kit/text";
import { useMe } from "../me/visitor";
import { renewOrders } from "../orders/use-order";
import { coffeesOf } from "../orders/words";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { isEmail } from "../signin/use-email-code";
import { usePromises } from "./use-promises";

const nameOf = (o: OrderBrief): string => `${coffeesOf(o.coffees)}, ${o.number}`;

/** "Write to us" (App 8.26), and "We have it" (8.27). Somebody with an account can say which order it is about. */
export function ContactScreen() {
  const { about } = useLocalSearchParams<{ about?: string }>();
  const me = useMe();
  const back = useBack(paths.help);
  const { promises } = usePromises();
  const orders = useAsk(listOrders, { query: {} }, { keep: true, when: Boolean(me) }).data;
  const some = [...(orders?.now ?? []), ...(orders?.earlier ?? [])].slice(0, 6);
  const [number, setNumber] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [isTried, setTried] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const { busy, wrong, run } = usePress();
  const order = some.find((o) => o.number === number);
  const within = promises ? w.workingHours(promises.answerHours) : "a day";
  const lacksEmail = me === null && !isEmail(email);

  const send = () => {
    setTried(true);
    const body = text.trim();
    if (!body || lacksEmail) return feel.no();
    void run(async () => {
      if (order) {
        await ask(writeAboutOrder, { params: { number: order.number }, body: { body } });
        await renewOrders();
      } else
        await ask(writeToUs, {
          body: {
            body,
            ...(me ? {} : { email: email.trim() }),
            ...(about ? { about: about.slice(0, 80) } : {}),
          },
        });
      await renew(listTalks);
      feel.done();
      setSent(body);
    });
  };
  if (sent !== null)
    return (
      <Page title="We have it" home={paths.help}>
        <T k="body" tone="soft">
          {`A person answers by email${me ? " and here" : ""}, usually within ${within}. Monday to Friday, 9 to 5.`}
        </T>
        <Card>
          <T k="body">{sent}</T>
        </Card>
        <Button onPress={back}>Done</Button>
      </Page>
    );
  return (
    <Page title="Write to us" sub={about} home={paths.help}>
      {some.length > 0 ? (
        <Rows>
          <Row
            title="About"
            end={order ? nameOf(order) : "No order"}
            onPress={() =>
              openMenu({
                items: [
                  ...some.map((o) => ({
                    name: nameOf(o),
                    on: o.number === number,
                    run: () => setNumber(o.number),
                  })),
                  { name: "No order", on: number === null, run: () => setNumber(null) },
                ],
              })
            }
          />
        </Rows>
      ) : null}
      {me === null ? (
        <Fields>
          <Field
            name="Email"
            value={email}
            onChange={setEmail}
            inputMode="email"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            wrong={isTried && lacksEmail ? "Type your email, so we can answer." : undefined}
          />
        </Fields>
      ) : null}
      <Fields>
        <Field
          name="Your message"
          value={text}
          onChange={setText}
          placeholder="Your message"
          autoFocus={me !== null}
          maxLength={4000}
          tall
        />
      </Fields>
      <Wrong>{wrong}</Wrong>
      <Button onPress={send} busy={busy} off={text.trim() === ""}>
        Send
      </Button>
    </Page>
  );
}
