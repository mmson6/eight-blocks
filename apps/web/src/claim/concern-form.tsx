"use client";

import { type InputOf, reportConcern } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Inline,
  P,
  Panel,
  Stack,
  Text,
  TextArea,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { isEmail } from "../account/use-email-code";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Kind = InputOf<typeof reportConcern>["body"]["kind"];

/** "Report a concern" (Web 11.8), and what somebody reads afterwards (11.12). */
export function ConcernForm({
  roasteryId,
  name,
  back,
  phone,
  signedIn,
}: {
  readonly roasteryId: string;
  readonly name: string;
  readonly back: string;
  readonly phone: string;
  readonly signedIn: boolean;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [body, setBody] = useState("");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  if (done) {
    return (
      <Stack gap={[28, 36]}>
        <Stack gap={8}>
          <ToolTitle>Thank you. We have it.</ToolTitle>
          <P size={17}>
            Food safety is read the same day, and we can pause the roastery at once. Everything else within
            one working day. We do not tell them who wrote it.
          </P>
        </Stack>
        <div>
          <ButtonLink look="second" full="phone" to={back}>
            Back to {w.shortShop(name)}
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (kind === null) return setWrong("Choose what it is about.");
    if (body.trim().length < 3) return setWrong("Tell us what you saw.");
    if (email.trim() !== "" && !isEmail(email)) return setWrong("Type your email, like name@example.com.");
    void run(async () => {
      await askApi(reportConcern, {
        body: { roasteryId, kind, body: body.trim(), email: email.trim() || null },
      });
      setDone(true);
      window.scrollTo({ top: 0 });
    });
  };
  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[24, 36]}>
        <Stack gap={10}>
          <ToolTitle>Report a concern</ToolTitle>
          <P size={17}>
            About {name}. We read food safety the same day, everything else within one working day. We do not
            tell them who wrote it.
          </P>
        </Stack>
        <Choices
          name="kind"
          legend="What is it about?"
          hideLegend
          value={kind}
          onChange={(to) => {
            setKind(to);
            setWrong("");
          }}
          options={[
            { value: "food_safety", title: "Food safety" },
            { value: "false_date", title: "The roast date is not true" },
            { value: "identity", title: "They are not who they say" },
            { value: "other", title: "Something else" },
          ]}
        />
        <TextArea
          label="What did you see?"
          rows={4}
          maxLength={4000}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setWrong("");
          }}
        />
        {signedIn ? null : (
          <Field
            label="Email, if you want an answer"
            type="email"
            inputMode="email"
            autoComplete="email"
            optional
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setWrong("");
            }}
          />
        )}
        <Wrong>{wrong}</Wrong>
        <div>
          <Button type="submit" full="phone" busy={busy}>
            Send
          </Button>
        </div>
        <Panel>
          <Stack gap={2}>
            <Text strong>Rather say it?</Text>
            <Text as="p">
              Call <Inline to={`tel:${phone}`}>{w.phoneNumber(phone)}</Inline>, day and night. If nobody picks
              up, tell the machine.
            </Text>
          </Stack>
        </Panel>
      </Stack>
    </form>
  );
}
