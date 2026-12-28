import { getAccount, whoAmI } from "@eightblocks/contracts";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { auth } from "../api/auth";
import { renew } from "../api/query";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { Page } from "../kit/page";
import { say } from "../kit/say";
import { NeedsAccount } from "../me/needs-account";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { keep } from "../platform/kept-value";
import { CodePage } from "../signin/code";
import { checked, useEmailCode } from "../signin/use-email-code";

const askForChange = (newEmail: string): Promise<unknown> =>
  auth("/email-otp/request-email-change", { newEmail });

/** Another address (App 8.4). It counts once its owner has typed the numbers that we sent there. */
export function NewEmailScreen() {
  const go = useGo();
  const me = useMe();
  const [email, setEmail] = useState("");
  const { busy, wrong, send } = useEmailCode(askForChange);
  const [same, setSame] = useState(false);
  if (me === null) return <NeedsAccount title="New email" />;
  const to = email.trim().toLowerCase();
  const next = () => {
    setSame(to === me?.email);
    if (to !== me?.email) void send(to).then((isSent) => isSent && go(paths.newEmailCode(to)));
  };
  return (
    <Page title="New email" home={paths.details}>
      <Fields note="We send a code to the new address, and a notice to the old one.">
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
          wrong={same ? "That is your email already." : (wrong ?? undefined)}
        />
      </Fields>
      <Button onPress={next} busy={busy}>
        Send the code
      </Button>
    </Page>
  );
}

export function NewEmailCodeScreen() {
  const { email = "" } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  return (
    <CodePage
      email={email}
      home={paths.newEmail}
      sender={useEmailCode(askForChange)}
      check={(otp) => checked(() => auth("/email-otp/change-email", { newEmail: email, otp }))}
      onIn={async () => {
        feel.done();
        keep("was_in", { email });
        await renew(whoAmI, getAccount);
        router.dismissTo(paths.details);
        say(`From now on we write to ${email}`);
      }}
      onOther={() => router.dismissTo(paths.newEmail)}
    />
  );
}
