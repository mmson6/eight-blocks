import { getCheckout, receiptAgain } from "@eightblocks/contracts";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useBack } from "../kit/go";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { feel } from "../platform/feel";
import { isEmail } from "../signin/use-email-code";

/** A guest typed the wrong address: the receipt goes to the right one, and the link in the first email stops (Web 2.7). */
export function CorrectEmailSheet() {
  const { checkout = "" } = useLocalSearchParams<{ checkout: string }>();
  const back = useBack();
  const [email, setEmail] = useState("");
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run } = usePress();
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
        <Field
          name="Email"
          value={email}
          onChange={(next) => {
            setEmail(next);
            setMissing(undefined);
          }}
          autoFocus
          inputMode="email"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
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
