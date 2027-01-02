import { saveName, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { StillComing } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import { useState } from "react";
import { NeedsAccount } from "../me/needs-account";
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
