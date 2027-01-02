import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { useState } from "react";
import { paths } from "../paths";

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
