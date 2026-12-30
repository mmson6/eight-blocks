import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { T } from "@eightblocks/phone/kit/text";
import { type CodeFrame, CodePage } from "@eightblocks/phone/signin/code-page";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { checkCode, useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { StartFrame } from "./frame";
import { useGoIn } from "./go-in";

const WORDS = "Your roastery, on the counter.";

/** Their email, and then six numbers from it (1.2). No password. */
export function EmailPage() {
  const { email: said = "" } = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(said);
  const code = useEmailCode();
  const go = useGo();
  const send = async () => {
    if (await code.send(email)) go(paths.startCode);
  };
  return (
    <StartFrame
      words={WORDS}
      title="Your email"
      sub="The one that the roastery knows. We send six numbers to it, and no password is needed."
      back={paths.start}
      footer={
        <Button large busy={code.busy} onPress={() => void send()}>
          Email me a code
        </Button>
      }
    >
      <Fields>
        <EmailField
          value={email}
          onChange={(text) => {
            setEmail(text);
            code.clear();
          }}
          autoFocus
          returnKeyType="go"
          onSubmitEditing={() => void send()}
          placeholder="ana@example.com"
        />
      </Fields>
      <Wrong>{code.wrong}</Wrong>
      <T k="small" tone="soft">
        The first time you sign in, you agree to our terms and our privacy policy. They stand on
        eightblocks.market.
      </T>
    </StartFrame>
  );
}

/** On a tablet it stands beside the picture, like every page before it. */
const Framed = ({ title, sub, home, children }: CodeFrame) => (
  <StartFrame words={WORDS} title={title} {...(sub ? { sub } : {})} back={home}>
    {children}
  </StartFrame>
);

export function CodeFromEmailPage() {
  const { email } = goingIn.useNow();
  const router = useRouter();
  const goIn = useGoIn();
  const code = useEmailCode();
  return (
    <CodePage
      Frame={Framed}
      email={email}
      home={paths.startEmail(email)}
      sender={code}
      check={(digits) => checkCode(email, digits)}
      onIn={goIn}
      onOther={() => router.replace(paths.startEmail(""))}
    />
  );
}
