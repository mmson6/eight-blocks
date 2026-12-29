import { getAccount, whoAmI } from "@eightblocks/contracts";
import { auth } from "@eightblocks/phone/api/auth";
import { renew } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { CodePage } from "@eightblocks/phone/signin/code-page";
import { checked, useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { NeedsAccount } from "../me/needs-account";
import { hasEmail } from "../me/whose";
import { paths } from "../paths";

const askForChange = (newEmail: string): Promise<unknown> =>
  auth("/email-otp/request-email-change", { newEmail });

/** Another address (App 8.4). It counts once its owner has typed the numbers that we sent there. */
export function NewEmailScreen() {
  const go = useGo();
  const me = useMe();
  const [email, setEmail] = useState("");
  const { busy, wrong, send, clear } = useEmailCode(askForChange);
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
        <EmailField
          value={email}
          onChange={(next) => {
            setEmail(next);
            setSame(false);
            clear();
          }}
          autoFocus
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
        hasEmail(email);
        await renew(whoAmI, getAccount);
        router.dismissTo(paths.details);
        say(`From now on we write to ${email}`);
      }}
      onOther={() => router.dismissTo(paths.newEmail)}
    />
  );
}
