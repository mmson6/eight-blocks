import { getCheckout, receiptAgain } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { feel } from "@eightblocks/phone/platform/feel";
import { isEmail } from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

/** A guest typed the wrong address: the receipt goes to the right one, and the link in the first email stops (Web 2.7). */
export function CorrectEmailSheet() {
  const { checkout = "" } = useLocalSearchParams<{ checkout: string }>();
  const back = useBack();
  const [email, setEmail] = useState("");
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run, clear } = usePress();
  const send = () => {
    if (!isEmail(email)) return setMissing("Type your email, like name@example.com.");
    void run(async () => {
      await ask(receiptAgain, { params: { id: checkout }, body: { email: email.trim() } });
      await renew(getCheckout);
      feel.done();
      back();
      say("Receipt sent");
    });
  };
  return (
    <Sheet title="Where should the receipt go?">
      <Fields>
        <EmailField
          value={email}
          onChange={(next) => {
            setEmail(next);
            setMissing(undefined);
            clear();
          }}
          autoFocus
          onSubmitEditing={send}
          wrong={missing ?? wrong ?? undefined}
        />
      </Fields>
      <Button onPress={send} busy={busy}>
        Send it there
      </Button>
    </Sheet>
  );
}
