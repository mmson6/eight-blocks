import { nameForCounter } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { renewOrders, useOrder } from "./use-order";

/** Somebody wrote their name in Korean, or in other letters. At a counter, and for the mail, it has to be readable (App C.13). */
export function CounterNameSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const back = useBack();
  const o = useOrder(number).data;
  const [typed, setTyped] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | undefined>();
  const { busy, wrong, run, clear } = usePress();
  const name = typed ?? o?.counterName?.says ?? "";
  const save = () => {
    if (!name.trim()) return setMissing("Type your name in letters from A to Z.");
    void run(
      async () => {
        await ask(nameForCounter, { params: { number }, body: { name: name.trim() } });
        feel.done();
        await renewOrders();
        back();
        say("It is on your bag now");
      },
      (error) => (error.code === "invalid_request" ? "Please use letters from A to Z." : null),
    );
  };
  return (
    <Sheet title="How may they call you out?">
      <T tone="soft">
        Not everybody at the counter can read your name. This one stands on your bag, and on your next ones.
      </T>
      <Fields>
        <Field
          name="Name"
          value={name}
          onChange={(next) => {
            setTyped(next);
            setMissing(undefined);
            clear();
          }}
          placeholder="Jihoon Park"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={60}
          returnKeyType="done"
          onSubmitEditing={save}
          wrong={missing ?? wrong ?? undefined}
        />
      </Fields>
      <Button onPress={save} busy={busy}>
        Save
      </Button>
    </Sheet>
  );
}
