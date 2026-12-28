import { useState } from "react";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { paths } from "../paths";
import { goingIn } from "../signin/go-in";
import { useEmailCode } from "../signin/use-email-code";

/** "Find your order" (App 7.5): what a guest bought is theirs as soon as they show that the email is. */
export function FindOrderScreen() {
  const go = useGo();
  const [email, setEmail] = useState(goingIn.now().email);
  const { busy, wrong, send } = useEmailCode();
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
        <Field
          name="Email"
          value={email}
          onChange={setEmail}
          autoFocus
          inputMode="email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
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
