"use client";

import { type RegularLook, writeToRegular } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Muted, Row, Stack, Text, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** One message, sent once (Web 15.8). */
export function WriteToRegular({
  shop,
  r,
  today,
}: {
  readonly shop: string;
  readonly r: RegularLook;
  readonly today: string;
}) {
  const first = w.firstName(r.name);
  const bags = r.quantity === 1 ? "your bag" : `your ${w.numberWord(r.quantity)} bags`;
  const [body, setBody] = useState(
    r.coffee && r.nextRoast
      ? `Hi ${first}, we roast ${r.coffee} again on ${w.nearDay(r.nextRoast, today)}. Want us to put ${bags} aside? ${r.me}`
      : `Hi ${first}, we have not seen you for a while. Is there a coffee you miss? ${r.me}`,
  );
  const [withUsual, setWithUsual] = useState(r.canOrder);
  const [sent, setSent] = useState(false);
  const { busy, wrong, run } = useCall();
  const key = useRef("");
  const back = paths.shop(shop, "review/customers");
  const send = () =>
    run(
      async (fresh) => {
        key.current ||= fresh;
        await askApi(
          writeToRegular,
          { params: { shop, person: r.person }, body: { body: body.trim(), withUsual } },
          { key: key.current },
        );
        setSent(true);
      },
      (error) => {
        key.current = "";
        return error.code === "helper_silent"
          ? "The mail service does not answer, so nothing was sent. Please try again in a minute."
          : error.code === "too_often"
            ? `You wrote to ${first} in the last 90 days. That is enough for now.`
            : error.code === "not_yours"
              ? `${first} does not want messages, so nothing was sent.`
              : null;
      },
    );
  if (sent) {
    return (
      <Stack gap={16}>
        <Text role="status" size={18}>
          Sent to {first}. If there is no answer, we do not suggest another one for 90 days.
        </Text>
        <span>
          <ButtonLink look="second" to={back}>
            Back to your customers
          </ButtonLink>
        </span>
      </Stack>
    );
  }
  return (
    <Stack gap={18} style={{ maxWidth: 600 }}>
      <TextArea
        label="Your message"
        rows={5}
        maxLength={1000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {r.canOrder ? (
        <Check checked={withUsual} onChange={(e) => setWithUsual(e.target.checked)}>
          Add a button that puts the usual order in the bag
        </Check>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button busy={busy} disabled={body.trim() === ""} onClick={() => void send()}>
          Send
        </Button>
        <ButtonLink look="second" to={back}>
          Not now
        </ButtonLink>
      </Row>
      <Muted size={14}>
        One message, sent once. If {first} does not answer, we do not suggest another one for 90 days.
      </Muted>
    </Stack>
  );
}
