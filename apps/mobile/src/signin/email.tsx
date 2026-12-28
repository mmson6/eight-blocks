import { useState } from "react";
import { Button } from "../kit/button";
import { EmailField, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { Page } from "../kit/page";
import { paths } from "../paths";
import { goingIn } from "./go-in";
import { useEmailCode } from "./use-email-code";

/** App 1.16. */
export function EmailScreen() {
  const go = useGo();
  const [email, setEmail] = useState(goingIn.now().email);
  const { busy, wrong, send, clear } = useEmailCode();
  const next = () => void send(email).then((isSent) => isSent && go(paths.signinCode));
  return (
    <Page title="Your email" home={paths.signin()}>
      <Fields note="We send a code. No password to remember.">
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
