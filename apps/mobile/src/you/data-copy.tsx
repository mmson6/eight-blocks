import { askForCopy } from "@eightblocks/contracts";
import { useState } from "react";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { useBack } from "../kit/go";
import { Page } from "../kit/page";
import { T } from "../kit/text";
import { NeedsAccount } from "../me/needs-account";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";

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
          ? `On its way to ${me?.email ?? "you"}. The link in the email works for 7 days.`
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
