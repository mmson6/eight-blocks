import { endFriendLink, makeFriendLink, type Order } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { EmailField, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { isBrowser, isIphone } from "@eightblocks/phone/look/os";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Share } from "react-native";
import { renewOrders, useOrder } from "./use-order";
import { zoneOf } from "./words";

/**
 * Somebody else picks it up (App 5.9). They get a page of their own, with the name, the way, the code and "I am here" (App C.8), and
 * nothing about the payment. From then on this phone does not ring in the shop.
 */
export function FriendSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  return (
    <Sheet title="Send a friend">
      <Loaded of={page}>
        {(o) =>
          o.pickup ? <Friend order={o} pickup={o.pickup} /> : <T tone="soft">This order comes by mail.</T>
        }
      </Loaded>
    </Sheet>
  );
}

function Friend({
  order: o,
  pickup,
}: {
  readonly order: Order;
  readonly pickup: NonNullable<Order["pickup"]>;
}) {
  const back = useBack();
  const { large } = useLook();
  const [email, setEmail] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run, clear } = usePress();
  const params = { number: o.number };
  const until = o.holdUntil ? `until ${w.day(o.holdUntil, o.today)}` : null;
  const end = async () => {
    await ask(endFriendLink, { params });
    await renewOrders();
  };
  const share = () =>
    void run(async () => {
      const { url } = await ask(makeFriendLink, { params, body: {} });
      const text = `Please pick up my coffee at ${w.shortShop(o.shop.name)}: say the name ${o.counterName?.says ?? pickup.name}. ${url}`;
      if (isBrowser) await navigator.clipboard?.writeText(text);
      else {
        const sent = await Share.share({ message: text }).catch(() => null);
        // Only an iPhone says that they changed their mind.
        if (sent?.action === Share.dismissedAction) {
          await end();
          if (o.friend) say("Their page has ended");
          return;
        }
      }
      await renewOrders();
      back();
    });
  /** Somebody has a page already, and one order has only one. */
  const shareAnew = () =>
    askUser({
      title: "Send a new link?",
      text: "The page that they have now ends with it.",
      buttons: [
        { name: "Not now", kind: "cancel" },
        { name: "Send a new link", run: share },
      ],
    });
  const byEmail = () => {
    if (!w.isEmail(email ?? "")) return setMissing("Type an email, like name@example.com.");
    void run(async () => {
      await ask(makeFriendLink, { params, body: { email: (email ?? "").trim() } });
      feel.done();
      await renewOrders();
      back();
      say("Sent");
    });
  };
  return (
    <Box gap={18}>
      <T tone="soft">
        {o.friend
          ? "They have a page with your name, the way and the code. You get a notice when it is picked up."
          : "They get a page with your name, the way and the code, and nothing about the payment. You get a notice when it is picked up."}
      </T>
      <Card>
        <Box row gap={14}>
          {/* A long name in large letters needs the whole line. */}
          {o.items[0] && !large ? <BagPicture look={o.items[0].look} height={84} /> : null}
          <Box flex gap={2}>
            <T k="row" w={700}>{`Pick up for ${pickup.name}`}</T>
            <T k="small" tone="soft">
              {o.friend
                ? `${o.friend.email ?? "Somebody"} has the link since ${w.dayAndTime(o.friend.since, zoneOf(o), o.today)}`
                : [w.shortShop(o.shop.name), until].filter(Boolean).join(", ")}
            </T>
            <T k="date" style={{ fontSize: 30, lineHeight: 36, letterSpacing: 0 }}>
              {pickup.code}
            </T>
          </Box>
        </Box>
      </Card>
      {email === null ? (
        <Box gap={6}>
          {wrong ? <Wrong>{wrong}</Wrong> : null}
          {o.friend ? (
            <Button
              busy={busy}
              onPress={() =>
                void run(async () => {
                  await end();
                  back();
                  say("Their page has ended");
                })
              }
            >
              I pick it up myself
            </Button>
          ) : null}
          <Button
            kind={o.friend ? "soft" : "main"}
            icon={isIphone ? "share" : "shareAndroid"}
            busy={busy}
            onPress={o.friend ? shareAnew : share}
          >
            {o.friend ? "Send a new link" : "Send the pass"}
          </Button>
          <Button kind="plain" onPress={() => setEmail("")}>
            Email it to them
          </Button>
        </Box>
      ) : (
        <Box gap={12}>
          <Fields note={o.friend ? "The page that they have now ends with it." : undefined}>
            <EmailField
              name="Their email"
              theirs
              value={email}
              onChange={(next) => {
                setEmail(next);
                setMissing(undefined);
                clear();
              }}
              autoFocus
              onSubmitEditing={byEmail}
              wrong={missing ?? wrong ?? undefined}
            />
          </Fields>
          <Button onPress={byEmail} busy={busy}>
            Send
          </Button>
        </Box>
      )}
    </Box>
  );
}
