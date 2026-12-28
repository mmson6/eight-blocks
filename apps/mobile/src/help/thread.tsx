import { listTalks, type Talk, writeToUs } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew, useAsk } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields, Wrong } from "../kit/field";
import { Loaded, TroubleCard } from "../kit/loaded";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { NeedsAccount } from "../me/needs-account";
import { useMe } from "../me/visitor";
import { Bubbles } from "../orders/bubbles";
import { paths } from "../paths";
import { feel } from "../platform/feel";

/** A question that is about no order, and our answer (App 8.38). New lines appear by themselves. */
export function ThreadScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const page = useAsk(listTalks, {}, { when: Boolean(me), every: 8, fresh: 5 });
  const talk = page.data?.talks.find((t) => t.id === id);
  if (me === null) return <NeedsAccount title="You and us" />;
  return talk ? (
    <Thread talk={talk} look={page.refetch} />
  ) : (
    <Page home={paths.help}>
      <Loaded of={page}>{() => <TroubleCard trouble="gone" again={() => undefined} />}</Loaded>
    </Page>
  );
}

function Thread({ talk: t, look }: { readonly talk: Talk; readonly look: () => Promise<unknown> }) {
  const [text, setText] = useState("");
  const { busy, wrong, run } = usePress();
  const send = () => {
    const body = text.trim();
    if (!body) return feel.no();
    void run(async () => {
      await ask(writeToUs, { body: { body, talkId: t.id } });
      feel.done();
      setText("");
      await renew(listTalks);
    });
  };
  return (
    <Page
      title="You and us"
      home={paths.help}
      onRefresh={look}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={send} busy={busy} off={text.trim() === ""}>
            Send
          </Button>
        </>
      }
    >
      <Bubbles talk={t} />
      <Fields>
        <Field
          name="Your message"
          value={text}
          onChange={setText}
          placeholder="Write back"
          maxLength={4000}
          tall
        />
      </Fields>
      {t.answerBy && t.status === "open" ? (
        <T k="note" tone="soft">
          {`A person answers by ${w.dayAndTime(t.answerBy, t.timeZone, t.today)}. We email you, so you can close this page.`}
        </T>
      ) : null}
    </Page>
  );
}
