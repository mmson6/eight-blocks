import { getReport, wasItAllRight } from "@eightblocks/contracts";
import { mayAskIfRight } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { renewOrders, useOrder } from "./use-order";

/** "Did we get it right?", one week after a problem was solved (Web 5.67). Opening it answers nothing. */
export function RightScreen() {
  const { number = "", id = "" } = useLocalSearchParams<{ number: string; id: string }>();
  const router = useRouter();
  const o = useOrder(number).data;
  const page = useAsk(getReport, { params: { number, id } }, { when: id !== "" });
  const [isRight, setIsRight] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const { busy, wrong, run, say } = usePress();
  const r = page.data;
  if (r && !mayAskIfRight(r.state)) return <Redirect href={paths.order(number)} />;
  const send = () => {
    if (isRight === null) {
      feel.no();
      return say("Yes or not really? One tap is enough.");
    }
    void run(
      async () => {
        await ask(wasItAllRight, {
          params: { number },
          body: { yes: isRight, report: id, note: note.trim() || null },
        });
        feel.done();
        void renewOrders();
        if (!isRight) router.replace(paths.talk(number));
        else if (o?.askAbout) router.replace(paths.again(number, o.askAbout));
        else router.dismissTo(paths.order(number));
      },
      (error) =>
        error.code === "too_late" ? "One of us is on it already. Your order page has the talk." : null,
    );
  };
  const answer = (yes: boolean, name: string) => (
    <Button
      flex
      kind={isRight === yes ? "dark" : "soft"}
      onPress={() => {
        feel.tick();
        setIsRight(yes);
        say(null);
      }}
    >
      {name}
    </Button>
  );
  return (
    <Page
      title="Did we get it right?"
      leave="close"
      home={paths.order(number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={send} busy={busy} off={!r}>
            Send
          </Button>
        </>
      }
    >
      <Loaded of={page}>
        {({ kind }) => (
          <>
            <T k="body" tone="soft">
              {`It is about ${number}: ${w.problemInText(kind)}.`}
            </T>
            <Box row gap={10}>
              {answer(true, "Yes")}
              {answer(false, "Not really")}
            </Box>
            {isRight === false ? (
              <Fields>
                <Field
                  name="What is still not right?"
                  value={note}
                  onChange={setNote}
                  placeholder="What is still not right?"
                  maxLength={2000}
                  tall
                />
              </Fields>
            ) : null}
          </>
        )}
      </Loaded>
      {o ? (
        <T k="note" tone="soft">
          {`A person reads every “not really”, and answers within ${w.workingHours(o.promises.answerHours)}.`}
        </T>
      ) : null}
    </Page>
  );
}
