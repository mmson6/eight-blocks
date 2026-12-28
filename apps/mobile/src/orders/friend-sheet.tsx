import { sendToFriend } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Share } from "react-native";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { BagPicture } from "../kit/coffee";
import { Field, Fields } from "../kit/field";
import { useBack } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Card } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { isBrowser, isIphone } from "../look/os";
import { feel } from "../platform/feel";
import { isEmail } from "../signin/use-email-code";
import { useOrder } from "./use-order";

/** Somebody else picks it up (App 5.9). They need the name, the address and maybe the code, and nothing about the payment. */
export function FriendSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const back = useBack();
  const page = useOrder(number);
  const [email, setEmail] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run } = usePress();
  const byEmail = () => {
    if (!isEmail(email ?? "")) return setMissing("Type an email, like name@example.com.");
    void run(async () => {
      await ask(sendToFriend, { params: { number }, body: { email: (email ?? "").trim() } });
      feel.done();
      back();
      say("Sent");
    });
  };
  return (
    <Sheet title="Send a friend">
      <Loaded of={page}>
        {(o) => {
          if (!o.pickup) return <T tone="soft">This order comes by mail.</T>;
          const until = o.holdUntil ? `until ${w.day(o.holdUntil, o.today)}` : null;
          const text = [
            `Please pick up my coffee: say the name ${o.pickup.name}.`,
            `${o.shop.name}, ${o.shop.address}${until ? `, ${until}` : ""}.`,
            w.openingHours(o.shop.hours).join("; "),
            `If they ask for a code: ${o.pickup.code}`,
          ]
            .filter(Boolean)
            .join("\n");
          const share = async () => {
            if (isBrowser) await navigator.clipboard?.writeText(text);
            else await Share.share({ message: text }).catch(() => undefined);
          };
          return (
            <Box gap={18}>
              <T tone="soft">They say your name or show this pass. You get a notice when it is picked up.</T>
              <Card>
                <Box row gap={14}>
                  {o.items[0] ? <BagPicture look={o.items[0].look} height={84} /> : null}
                  <Box flex gap={2}>
                    <T k="row" w={700}>{`Pick up for ${o.pickup.name}`}</T>
                    <T k="small" tone="soft">
                      {[w.shortShop(o.shop.name), until].filter(Boolean).join(", ")}
                    </T>
                    <T k="date" style={{ fontSize: 30, lineHeight: 36, letterSpacing: 0 }}>
                      {o.pickup.code}
                    </T>
                  </Box>
                </Box>
              </Card>
              {email === null ? (
                <Box gap={6}>
                  <Button icon={isIphone ? "share" : "shareAndroid"} onPress={() => void share()}>
                    Send the pass
                  </Button>
                  <Button kind="plain" onPress={() => setEmail("")}>
                    Email it to them
                  </Button>
                </Box>
              ) : (
                <Box gap={12}>
                  <Fields>
                    <Field
                      name="Their email"
                      value={email}
                      onChange={(next) => {
                        setEmail(next);
                        setMissing(undefined);
                      }}
                      autoFocus
                      inputMode="email"
                      autoCapitalize="none"
                      autoCorrect={false}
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
        }}
      </Loaded>
    </Sheet>
  );
}
