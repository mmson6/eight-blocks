import { ApiError } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { usePress } from "@eightblocks/phone/api/use-press";
import { AppleButton } from "@eightblocks/phone/kit/apple-button";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { useMe, useStatus } from "@eightblocks/phone/me/me";
import { keptValue } from "@eightblocks/phone/platform/kept-value";
import { knowsPasskeys } from "@eightblocks/phone/platform/passkey";
import { askApple, askGoogle, canAsk } from "@eightblocks/phone/platform/who";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { comeInWithKey, keyTrouble } from "@eightblocks/phone/signin/passkeys";
import { useEmailCode } from "@eightblocks/phone/signin/use-email-code";
import { type Href, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { paths } from "../paths";
import { useGoIn } from "./go-in";

const NAME = { apple: "Apple", google: "Google" } as const;

/** "Sign in or join" (App 1.14), and "Sign in again" (1.24) for somebody who was signed out from somewhere else. */
export function SignInScreen() {
  const said = useLocalSearchParams<{ next?: string; email?: string }>();
  const { dark } = useLook();
  const go = useGo();
  const goIn = useGoIn();
  const me = useMe();
  const ways = useStatus().data?.signInWith ?? [];
  const was = keptValue<{ email: string }>("was_in");
  const [other, setOther] = useState(false);
  const press = usePress();
  const code = useEmailCode();
  useEffect(() => {
    goingIn.set({ next: (said.next as Href | undefined) ?? null, email: said.email ?? was?.email ?? "" });
  }, [said.next, said.email, was?.email]);

  const goWith = (way: "apple" | "google") =>
    press.run(
      async () => {
        const letter = await (way === "apple" ? askApple() : askGoogle());
        if (!letter) return;
        const { name, ...idToken } = letter;
        await auth("/sign-in/social", {
          provider: way,
          idToken: { ...idToken, ...(name ? { user: { name } } : {}) },
        });
        await goIn();
      },
      (error) => {
        if (/LINK/i.test(error.code)) {
          go(paths.signinKnown);
          return " ";
        }
        return error.code === "no_answer" || error.code === "too_often"
          ? null
          : `${NAME[way]} did not sign you in. Try it once more, or use a code by email.`;
      },
    );
  /** The phone shows its own window (App 1.15). If they close it, nothing has happened. */
  const withKey = () =>
    void press.run(async () => {
      if (await comeInWithKey()) await goIn();
    }, keyTrouble);
  const key = knowsPasskeys() ? (
    <Button kind="plain" icon="key" onPress={withKey} busy={press.busy}>
      Use a passkey
    </Button>
  ) : null;
  const order = byOs(["apple", "google"] as const, ["google", "apple"] as const).filter(
    (way) => ways.includes(way) && canAsk(way),
  );
  const isAgain = me === null && was !== undefined && !other;

  if (isAgain)
    return (
      <Page leave="close" home={paths.today} title="Sign in again" sub={was.email}>
        <T k="body" tone="soft">
          Your orders, points and shelf are safe. Coffee on its way still arrives.
        </T>
        <Box gap={12}>
          <Button
            onPress={() => void code.send(was.email).then((isSent) => isSent && go(paths.signinCode))}
            busy={code.busy}
          >
            Email me a code
          </Button>
          {key}
          <Button kind="soft" onPress={() => setOther(true)}>
            Other ways
          </Button>
        </Box>
        <Wrong>{code.wrong ?? press.wrong?.trim()}</Wrong>
        <Rows>
          <Row
            icon="help"
            sign="red"
            title="I did not sign out"
            sub="Write to us, and we look at the account"
            to={paths.contact()}
          />
        </Rows>
      </Page>
    );
  return (
    <Page leave="close" home={paths.today}>
      <Box gap={8} pt={byOs(20, 4)}>
        <T k="h1" style={{ fontSize: byOs(36, 34), lineHeight: byOs(40, 40) }}>
          Sign in or join
        </T>
        <T k="body" tone="soft">
          One account for every roaster. No password.
        </T>
      </Box>
      <Box gap={12}>
        {order.map((way) =>
          way === "apple" ? (
            <AppleButton
              key={way}
              white={dark}
              height={50}
              onPress={() => void goWith(way)}
              busy={press.busy}
            />
          ) : (
            <Button
              key={way}
              kind={isIphone ? "soft" : "dark"}
              onPress={() => void goWith(way)}
              busy={press.busy}
            >
              {`Continue with ${NAME[way]}`}
            </Button>
          ),
        )}
        <Button kind={order.length > 0 ? "soft" : "main"} to={paths.signinEmail}>
          Continue with email
        </Button>
        {key}
      </Box>
      <Wrong>{press.wrong?.trim()}</Wrong>
      <Box at="center">
        <T k="note" tone="soft" center>
          By continuing you agree to our
        </T>
        <Press to={paths.legal} style={{ minHeight: 44, justifyContent: "center" }}>
          <T k="note" tone="link" w={byOs(400, 500)}>
            Terms and privacy policy
          </T>
        </Press>
      </Box>
    </Page>
  );
}

export { ApiError };
