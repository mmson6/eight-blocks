import { askFriendAgain } from "@eightblocks/contracts";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useBack } from "../kit/go";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { feel } from "../platform/feel";
import { isEmail } from "../signin/use-email-code";
import { renewOrders, useOrder } from "./use-order";
import { friendOf } from "./words";

/** The letter to the friend once more, maybe to another address (docs/FLOWS.md, situation 38). */
export function AskFriendSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const back = useBack();
  const o = useOrder(number).data;
  const [typed, setTyped] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run } = usePress();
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
        <Field
          name="Their email"
          value={email}
          onChange={(next) => {
            setTyped(next);
            setMissing(undefined);
          }}
          inputMode="email"
          autoCapitalize="none"
          autoCorrect={false}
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
