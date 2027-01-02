import {
  getTalk,
  listTalks,
  type Order,
  type Talk,
  wasItAllRight,
  writeAboutOrder,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { CoffeeLine } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded, Waiting } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { paths } from "../paths";
import { Bubbles } from "./bubbles";
import { renewOrders, useOrder } from "./use-order";
import { coffeesOf } from "./words";

/** "Ask about this order" (App 5.27), and what was said about it since (8.4). New lines appear by themselves while the page is open. */
export function TalkScreen() {
  const { number = "", with: said } = useLocalSearchParams<{ number: string; with?: string }>();
  const who = said === "shop" ? "shop" : "us";
  const order = useOrder(number);
  const o = order.data;
  const isThere = o?.talks.includes(who) ?? false;
  const talk = useAsk(
    getTalk,
    { params: { number }, query: { with: who } },
    { when: isThere, every: 8, fresh: 5 },
  );
  if (!o)
    return (
      <Page title="Write to us" home={paths.order(number)}>
        <Loaded of={order}>{() => null}</Loaded>
      </Page>
    );
  // The first line makes the conversation, so before that there is none to ask for.
  return isThere && !talk.data ? (
    <Page title={`About ${number}`} home={paths.order(number)}>
      {talk.isError ? <Loaded of={talk}>{() => null}</Loaded> : <Waiting />}
    </Page>
  ) : (
    <Write order={o} who={who} talk={isThere ? (talk.data ?? null) : null} look={() => talk.refetch()} />
  );
}

function Write({
  order: o,
  who,
  talk: t,
  look,
}: {
  readonly order: Order;
  readonly who: Talk["with"];
  readonly talk: Talk | null;
  readonly look: () => Promise<unknown>;
}) {
  const [text, setText] = useState("");
  const { busy, wrong, run } = usePress();
  const scroll = useRef<ScrollViewInstance>(null);
  const lines = t?.lines.length ?? 0;
  // The newest line stands at the end.
  useEffect(() => {
    if (lines > 3) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 60);
  }, [lines]);
  const send = () => {
    const body = text.trim();
    if (!body) return feel.no();
    void run(async () => {
      await ask(writeAboutOrder, { params: { number: o.number }, body: { body, with: who } });
      feel.done();
      setText("");
      await renewOrders();
      await Promise.all([look(), renew(listTalks)]);
    });
  };
  const right = (yes: boolean) =>
    void run(async () => {
      await ask(wasItAllRight, { params: { number: o.number }, body: { yes, with: who } });
      await look();
    });
  const shop = w.shortShop(o.shop.name);
  const first = o.items[0];
  return (
    <Page
      title={
        !t
          ? "Ask about this order"
          : t.about === "not_found"
            ? "They could not find your bag"
            : who === "shop"
              ? w.lineFrom(o.shop.name)
              : `About ${o.number}`
      }
      sub={t ? `${coffeesOf(o.items)}, ${shop}` : undefined}
      home={paths.order(o.number)}
      onRefresh={look}
      scroll={scroll}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={send} busy={busy} off={text.trim() === ""}>
            Send
          </Button>
        </>
      }
    >
      {t ? (
        <Bubbles talk={t} />
      ) : (
        first && <CoffeeLine look={first.look} title={coffeesOf(o.items)} sub={o.number} size={48} />
      )}
      {t?.state.is === "answered" ? (
        <Box row gap={8}>
          <Button small narrow kind="soft" onPress={() => right(true)} busy={busy}>
            That helped
          </Button>
          <Button small narrow kind="soft" onPress={() => right(false)} busy={busy}>
            Not yet
          </Button>
        </Box>
      ) : null}
      {t?.state.is === "solved" ? (
        <Card gap={12}>
          <T k="row" w={600}>
            {w.underTalk(t)}
          </T>
          <Box row gap={8}>
            <Button flex small kind="soft" onPress={() => right(true)} busy={busy}>
              Yes
            </Button>
            <Button flex small kind="soft" onPress={() => right(false)} busy={busy}>
              Not really
            </Button>
          </Box>
        </Card>
      ) : null}
      {t?.state.is === "all_right" ? <T tone="soft">{w.underTalk(t)}</T> : null}
      <Fields>
        <Field
          name="Your message"
          value={text}
          onChange={setText}
          placeholder="Your message"
          autoFocus={!t}
          maxLength={4000}
          tall
        />
      </Fields>
      <T k="note" tone="soft">
        {t?.state.is === "open"
          ? w.underTalk(t)
          : w.whoReads({ with: who, shop: o.shop.name, ...o.promises })}
      </T>
    </Page>
  );
}
