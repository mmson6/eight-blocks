import { saveName, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { useLeaveSignIn } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { useState } from "react";
import { paths } from "../paths";

/** "What should the roaster call out?" (App 1.20), for a new account that came with a code. */
export function NameScreen() {
  const go = useLeaveSignIn();
  const [name, setName] = useState("");
  const { busy, wrong, run, clear } = usePress();
  const leave = () => {
    const { next } = goingIn.now();
    goingIn.reset();
    go(next);
  };
  const save = () =>
    void run(async () => {
      if (name.trim()) {
        await ask(saveName, { body: { name: name.trim() } });
        await renew(whoAmI);
      }
      leave();
    });
  return (
    <Page title="What should the roaster call out?" leave="none" home={paths.today}>
      <Fields note="Say this name at the counter. No code needed.">
        <Field
          name="Name"
          maxLength={80}
          value={name}
          onChange={(next) => {
            setName(next);
            clear();
          }}
          autoFocus
          autoComplete="name"
          textContentType="name"
          returnKeyType="done"
          onSubmitEditing={save}
          wrong={wrong ?? undefined}
        />
      </Fields>
      <Button onPress={save} busy={busy}>
        {name.trim() ? "Done" : "Later"}
      </Button>
    </Page>
  );
}
