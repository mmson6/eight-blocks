import { CodePage } from "@eightblocks/phone/signin/code-page";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { checkCode, useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { useRouter } from "expo-router";
import { paths } from "../paths";
import { useGoIn } from "./go-in";

/** Signing in (App 1.17, 1.18, 1.22). */
export function CodeScreen() {
  const router = useRouter();
  const goIn = useGoIn();
  const { email } = goingIn.useNow();
  return (
    <CodePage
      email={email}
      home={paths.signinEmail}
      sender={useEmailCode()}
      check={(digits) => checkCode(email, digits)}
      onIn={() => {
        goingIn.set({ byCode: true });
        return goIn();
      }}
      onOther={() => router.dismissTo(paths.signinEmail)}
    />
  );
}
