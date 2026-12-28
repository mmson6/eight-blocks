import { saveName, whoAmI } from "@eightblocks/contracts";
import { useState } from "react";
import { ask } from "../api/ask";
import { renew } from "../api/query";
import { usePress } from "../api/use-press";
import { Button } from "../kit/button";
import { Field, Fields } from "../kit/field";
import { useBack } from "../kit/go";
import { StillComing } from "../kit/loaded";
import { Page } from "../kit/page";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { NeedsAccount } from "../me/needs-account";
import { useMe } from "../me/visitor";
import { paths } from "../paths";

/** Name and email (App 8.3). */
export function DetailsScreen() {
  const me = useMe();
  if (me === null) return <NeedsAccount title="Name and email" />;
  return me ? (
    <Details name={me.name} email={me.email} />
  ) : (
    <Page title="Name and email">
      <StillComing of={[]} />
    </Page>
  );
}

function Details({ name: first, email }: { readonly name: string; readonly email: string }) {
  const back = useBack(paths.you);
  const [name, setName] = useState(first);
  const { busy, wrong, run, clear } = usePress();
  const isNew = name.trim() !== first && name.trim() !== "";
  const save = () => {
    if (!isNew) return;
    void run(async () => {
      await ask(saveName, { body: { name: name.trim() } });
      await renew(whoAmI);
      say("Saved");
      back();
    });
  };
  return (
    <Page title="Name and email" home={paths.you}>
      <Fields note="Roasters call out this name.">
        <Field
          name="Name"
          maxLength={80}
          value={name}
          onChange={(next) => {
            setName(next);
            clear();
          }}
          autoComplete="name"
          textContentType="name"
          returnKeyType="done"
          onSubmitEditing={save}
          wrong={wrong ?? (name.trim() ? undefined : "Type the name you give at the counter.")}
        />
      </Fields>
      <Rows note="That is all we ask. An address is needed only when something ships to you.">
        <Row title="Email" end={email} to={paths.newEmail} />
      </Rows>
      {isNew ? (
        <Button onPress={save} busy={busy}>
          Save
        </Button>
      ) : null}
    </Page>
  );
}
