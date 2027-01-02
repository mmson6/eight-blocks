import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { useState } from "react";
import { paths } from "../paths";

/** "Find your order" (App 7.5): what a guest bought is theirs as soon as they show that the email is. */
export function FindOrderScreen() {
  const go = useGo();
  const [email, setEmail] = useState(goingIn.now().email);
  const { busy, wrong, send, clear } = useEmailCode();
  const next = () =>
    void send(email).then((isSent) => {
      if (!isSent) return;
      goingIn.set({ next: paths.orders });
      go(paths.signinCode);
    });
  return (
    <Page title="Find your order" home={paths.orders}>
      <T k="body" tone="soft">
        Type the email you ordered with. We send a code, and your order opens here.
      </T>
      <Fields>
        <EmailField
          value={email}
          onChange={(next) => {
            setEmail(next);
            clear();
          }}
          autoFocus
          returnKeyType="next"
          onSubmitEditing={next}
          wrong={wrong ?? undefined}
        />
      </Fields>
      <Button onPress={next} busy={busy}>
        Email me a code
      </Button>
    </Page>
  );
}
