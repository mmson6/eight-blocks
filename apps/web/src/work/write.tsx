"use client";

import { type ShopOrder, writeToCustomer } from "@eightblocks/contracts";
import { Button, ButtonLink, Chips, Row, Stack, TextArea } from "@eightblocks/ui";
import { MESSAGE_STARTS } from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

export function WriteToCustomer({ shop, order: o }: { readonly shop: string; readonly order: ShopOrder }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const back = paths.shop(shop, `orders/${o.number}`);
  const send = () => {
    if (text.trim().length < 2) return setWrong("Write a line first.");
    void run(async () => {
      await askApi(writeToCustomer, { params: { shop, number: o.number }, body: { body: text.trim() } });
      router.push(back);
    });
  };
  return (
    <Stack gap={24}>
      <TextArea
        label="Message"
        rows={5}
        maxLength={1000}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setWrong("");
        }}
      />
      <Chips
        label="Start with"
        wrap
        options={MESSAGE_STARTS.map((s) => ({ value: s.id, label: s.name }))}
        chosen={[]}
        onPress={(value) => setText(MESSAGE_STARTS.find((s) => s.id === value)?.text ?? "")}
      />
      <Wrong>{wrong}</Wrong>
      <Row gap={12}>
        <Button busy={busy} onClick={send}>
          Send
        </Button>
        <ButtonLink look="second" to={back}>
          Cancel
        </ButtonLink>
      </Row>
    </Stack>
  );
}
