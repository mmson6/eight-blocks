import { CODE_MINUTES, CODE_TRIES } from "@eightblocks/core/live";
import type { Href } from "expo-router";
import { type ComponentType, type ReactNode, useRef, useState } from "react";
import { Pressable, TextInput, type TextInputInstance, View } from "react-native";
import { wentWrong } from "../api/ask";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { Page } from "../kit/page";
import { Press } from "../kit/press";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { T } from "../kit/text";
import { useLook } from "../look/look";
import { byOs, isBrowser } from "../look/os";
import { useStatus } from "../me/me";
import { feel } from "../platform/feel";
import { type Checked, TRIES, type useEmailCode } from "./use-email-code";

export const LENGTH = 6;

export interface CodeFrame {
  readonly title: string;
  readonly sub?: string;
  readonly home: Href;
  readonly children: ReactNode;
}

/** Six numbers from an email. Nobody has to press a button after the last one. `Frame`: the page around it, where an app has one of its own. */
export function CodePage({
  Frame = Page,
  email,
  home,
  sender,
  check,
  onIn,
  onOther,
}: {
  readonly Frame?: ComponentType<CodeFrame>;
  readonly email: string;
  readonly home: Href;
  /** Sends the next code. */
  readonly sender: Pick<ReturnType<typeof useEmailCode>, "busy" | "wrong" | "send">;
  readonly check: (digits: string) => Promise<Checked>;
  readonly onIn: () => Promise<void>;
  /** Back to where the email is typed. */
  readonly onOther: () => void;
}) {
  const from = useStatus().data?.company.email;
  const [code, setCode] = useState("");
  const [tries, setTries] = useState(TRIES);
  const [ended, setEnded] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The code was right, and what comes after it did not work. A code counts once, so nobody has to type it again. */
  const [isIn, setIsIn] = useState(false);
  const box = useRef<TextInputInstance>(null);

  const again = async () => {
    if (!(await sender.send(email))) return;
    setCode("");
    setTries(TRIES);
    setWrong(null);
    setEnded(false);
    say("A new code is on its way");
    box.current?.focus();
  };
  const goOn = async () => {
    setBusy(true);
    setWrong(null);
    try {
      await onIn();
    } catch (error) {
      feel.no();
      setWrong(wentWrong(error));
      setIsIn(true);
      setBusy(false);
    }
  };
  const type = async (text: string) => {
    if (busy || isIn) return;
    const digits = text.replace(/\D/g, "").slice(0, LENGTH);
    setCode(digits);
    if (wrong) setWrong(null);
    if (digits.length < LENGTH) return;
    setBusy(true);
    const is = await check(digits);
    if (is === "in") return goOn();
    setBusy(false);
    feel.no();
    const left = tries - 1;
    if (is === "ended" || (is === "wrong" && left <= 0)) return setEnded(true);
    if (is === "wrong") {
      setTries(left);
      setWrong(`That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.`);
    } else setWrong(is.says);
    box.current?.focus();
  };

  if (ended)
    return (
      <Frame title="That code no longer works" home={home}>
        <T k="body" tone="soft">
          A code works for {CODE_MINUTES} minutes and {CODE_TRIES} tries. Ask for a new one and use the newest
          email.
        </T>
        <Button onPress={() => void again()} busy={sender.busy}>
          Send a new code
        </Button>
        <Wrong>{sender.wrong}</Wrong>
        <Rows>
          <Row
            icon="mail"
            sign="gray"
            title="Nothing arrived?"
            sub={`Look in spam for ${from ?? "our email"}`}
          />
          <Row icon="pen" sign="gray" title="Use another email" onPress={onOther} />
        </Rows>
      </Frame>
    );
  return (
    <Frame title="Enter the code" sub={`Sent to ${email}`} home={home}>
      <Box gap={14}>
        <Digits
          code={code}
          isWrong={wrong !== null}
          box={box}
          onType={(text) => void type(text)}
          busy={busy}
        />
        <Wrong>{wrong}</Wrong>
      </Box>
      {isIn ? (
        <Button busy={busy} onPress={() => void goOn()}>
          Go on
        </Button>
      ) : (
        <Press
          onPress={() => void again()}
          busy={sender.busy}
          style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}
        >
          <T k="row" tone="link">
            Send it again
          </T>
        </Press>
      )}
      <Wrong>{sender.wrong}</Wrong>
    </Frame>
  );
}

/** Six boxes to look at, and one field below them that the phone can fill in from the email. */
export function Digits({
  code,
  isWrong,
  busy,
  box,
  onType,
}: {
  readonly code: string;
  readonly isWrong: boolean;
  readonly busy: boolean;
  readonly box: React.RefObject<TextInputInstance | null>;
  readonly onType: (text: string) => void;
}) {
  const { c } = useLook();
  return (
    <Pressable onPress={() => box.current?.focus()} accessible={false}>
      <Box row gap={8} aria-hidden style={{ opacity: busy ? 0.5 : 1 }}>
        {Array.from({ length: LENGTH }, (_, i) => i).map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 64,
              borderRadius: byOs(18, 16),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.card,
              borderWidth: 2,
              borderColor: isWrong ? c.danger : i === code.length ? c.blue : "transparent",
            }}
          >
            <T k="digit">{code[i] ?? ""}</T>
          </View>
        ))}
      </Box>
      <TextInput
        ref={box}
        value={code}
        onChangeText={onType}
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={LENGTH + 1}
        accessibilityLabel="Code from the email, 6 numbers"
        caretHidden
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.02,
          color: "transparent",
          ...(isBrowser ? ({ outlineStyle: "none" } as object) : {}),
        }}
      />
    </Pressable>
  );
}
