import { askForCopy } from "@eightblocks/contracts";
import { COPY_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useState } from "react";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";

/** App 8.23. */
export function DataCopyScreen() {
  const me = useMe();
  const back = useBack(paths.privacy);
  const [isAsked, setAsked] = useState(false);
  const { busy, wrong, run } = usePress();
  if (me === null) return <NeedsAccount title="A copy of my data" />;
  const send = () =>
    void run(async () => {
      await ask(askForCopy, {});
      feel.done();
      setAsked(true);
    });
  return (
    <Page title="A copy of my data" home={paths.privacy}>
      <T k="body" tone="soft">
        {isAsked
          ? `On its way to ${me?.email ?? "you"}. The link in the email works for ${COPY_DAYS} days.`
          : `Orders, addresses, notes and settings in one file. We email a link to it to ${me?.email ?? "you"}.`}
      </T>
      <Wrong>{wrong}</Wrong>
      {isAsked ? (
        <Button kind="soft" onPress={back}>
          Done
        </Button>
      ) : (
        <Button onPress={send} busy={busy}>
          Send it
        </Button>
      )}
    </Page>
  );
}
