import { saveName, whoAmI } from "@eightblocks/contracts";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { Page } from "../kit/page";
import { paths } from "../paths";
import { goingIn } from "./go-in";

/** "What should the roaster call out?" (App 1.20), for a new account that came with a code. */
export function NameScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const { busy, wrong, run } = usePress();
  const leave = () => {
    const next = goingIn.now().next ?? paths.today;
    goingIn.reset();
    router.dismissTo(next);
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
          value={name}
          onChange={setName}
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
