import { askFriendAgain } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { isEmail } from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { renewOrders, useOrder } from "./use-order";
import { friendOf } from "./words";

/** The letter to the friend once more, maybe to another address (docs/FLOWS.md, situation 38). */
export function AskFriendSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const back = useBack();
  const o = useOrder(number).data;
  const [typed, setTyped] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run, clear } = usePress();
  const them = o?.gift ? friendOf(o.gift) : "your friend";
  const email = typed ?? o?.gift?.asked?.email ?? "";
  const send = () => {
    if (!isEmail(email)) return setMissing("Type an email, like name@example.com.");
    void run(
      async () => {
        await ask(askFriendAgain, { params: { number }, body: { email: email.trim() } });
        feel.done();
        await renewOrders();
        back();
        say(`We wrote to ${them}`);
      },
      (error) =>
        error.code === "too_often"
          ? "It went out several times already. Do you know the address? Then tell us yourself."
          : error.code === "too_late"
            ? `${them} has said where it goes in the meantime.`
            : null,
    );
  };
  return (
    <Sheet title={`Write to ${them} again`}>
      <T tone="soft">They get a new link. The one in the email before stops working.</T>
      <Fields>
        <EmailField
          name="Their email"
          theirs
          value={email}
          onChange={(next) => {
            setTyped(next);
            setMissing(undefined);
            clear();
          }}
          onSubmitEditing={send}
          wrong={missing ?? wrong ?? undefined}
        />
      </Fields>
      <Button onPress={send} busy={busy}>
        Send
      </Button>
    </Sheet>
  );
}
