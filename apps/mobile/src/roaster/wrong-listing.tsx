import { reportListing } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { isEmail } from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";

const KINDS = [
  ["facts", "The hours, address, or phone"],
  ["closed_for_good", "It is closed for good"],
  ["does_not_roast", "They do not roast there"],
  ["old_price", "A price is old"],
  ["remove_my_page", "This is my roastery, and I want the page removed"],
] as const;

/** Something on the page of a roaster is wrong that is not here yet (Web 6.23). */
export function WrongListingScreen() {
  const { shop = "", name = "" } = useLocalSearchParams<{ shop: string; name: string }>();
  const back = useBack(paths.roaster(shop));
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("facts");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const { busy, wrong, run } = usePress();
  const isRemoval = kind === "remove_my_page";
  const send = () => {
    if (kind === "facts" && !text.trim())
      return setMissing("Tell us what is right, so that we can check it.");
    if (isRemoval && !email.trim()) return setMissing("We need your email, to check that the page is yours.");
    if (email.trim() && !isEmail(email)) return setMissing("Type your email, like name@example.com.");
    setMissing(null);
    void run(async () => {
      await ask(reportListing, {
        params: { listing: shop },
        body: { kind, body: text.trim() || null, email: email.trim() || null },
      });
      feel.done();
      back();
      say("Thank you");
    });
  };
  return (
    <Page
      title="What is wrong?"
      sub={name}
      home={paths.roaster(shop)}
      footer={
        <Button onPress={send} busy={busy}>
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
              setMissing(null);
            }}
          />
        ))}
      </Rows>
      <Fields>
        <Field
          name={isRemoval ? "Anything we should know?" : "What is right?"}
          maxLength={2000}
          value={text}
          onChange={(next) => {
            setText(next);
            setMissing(null);
          }}
          placeholder={isRemoval ? "Anything we should know?" : "What is right?"}
          tall
        />
        <EmailField
          value={email}
          onChange={(next) => {
            setEmail(next);
            setMissing(null);
          }}
          placeholder={isRemoval ? "The one of the roastery" : "If you want to hear back"}
        />
      </Fields>
      <Wrong>{missing ?? wrong}</Wrong>
      <T k="note" tone="soft">
        {isRemoval
          ? "We take the page down today. Then we write to you to check that it is yours."
          : "Anyone can tell us. We check and fix it within two working days."}
      </T>
    </Page>
  );
}
