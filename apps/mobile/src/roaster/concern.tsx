import { reportConcern } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking } from "react-native";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { EmailField, Field, Fields, Wrong } from "../kit/field";
import { useBack } from "../kit/go";
import { Page } from "../kit/page";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { T } from "../kit/text";
import { useMe, useStatus } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { useRoaster } from "./use-roaster";

const KINDS = [
  ["food_safety", "Food safety"],
  ["false_date", "The roast date is not true"],
  ["identity", "They are not who they say"],
  ["other", "Something else"],
] as const;

/** "Report a concern" (App 3.36), as the law asks for it on the page of whoever sells. */
export function ConcernScreen() {
  const { shop = "", name = "" } = useLocalSearchParams<{ shop: string; name: string }>();
  const back = useBack(paths.roaster(shop));
  const me = useMe();
  const status = useStatus().data;
  const roaster = useRoaster(shop).data;
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("food_safety");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [wrong, setWrong] = useState<{ readonly text?: string; readonly email?: string }>({});
  const press = usePress();
  const send = () => {
    if (text.trim().length < 3) return setWrong({ text: "Tell us what you saw." });
    if (email.trim() && !w.isEmail(email))
      return setWrong({ email: "Type your email, like name@example.com." });
    if (!roaster?.id) return;
    const { id } = roaster;
    void press.run(async () => {
      await ask(reportConcern, {
        body: { roasteryId: id, kind, body: text.trim(), ...(me ? {} : { email: email.trim() || null }) },
      });
      feel.done();
      back();
      say("Thank you. We have it.");
    });
  };
  const phone = status?.company.phone;
  return (
    <Page
      title="Report a concern"
      sub={`About ${name}`}
      home={paths.roaster(shop)}
      footer={
        <Button onPress={send} busy={press.busy}>
          Send
        </Button>
      }
    >
      <Rows>
        {KINDS.map(([key, title]) => (
          <Row
            key={key}
            title={title}
            on={kind === key}
            onPress={() => {
              feel.tick();
              setKind(key);
            }}
          />
        ))}
      </Rows>
      <Fields>
        <Field
          name="You saw"
          maxLength={4000}
          value={text}
          onChange={(next) => {
            setText(next);
            setWrong({});
          }}
          placeholder="What did you see?"
          tall
          wrong={wrong.text}
        />
        {me ? null : (
          <EmailField
            value={email}
            onChange={(next) => {
              setEmail(next);
              setWrong({});
            }}
            wrong={wrong.email}
            placeholder="If you want an answer"
          />
        )}
      </Fields>
      <Wrong>{press.wrong}</Wrong>
      {phone ? (
        <Rows>
          <Row
            icon="phone"
            title="Rather say it? Call us"
            sub={`${w.phoneNumber(phone)}, day and night. If nobody picks up, tell the machine`}
            onPress={() => void Linking.openURL(`tel:${phone}`)}
          />
        </Rows>
      ) : null}
      <T k="note" tone="soft">
        Food safety is read the same day, everything else within one working day. We do not tell them who
        wrote it.
      </T>
    </Page>
  );
}
