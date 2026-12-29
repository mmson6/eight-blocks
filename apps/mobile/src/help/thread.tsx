import { listTalks, type Talk, writeToUs } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { NeedsAccount } from "../me/needs-account";
import { Bubbles } from "../orders/bubbles";
import { paths } from "../paths";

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
