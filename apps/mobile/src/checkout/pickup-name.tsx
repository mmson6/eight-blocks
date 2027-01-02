import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { useMe } from "@eightblocks/phone/me/me";
import { useRouter } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { checkout } from "./state";

/** Another name for this order: the one that is said at the counter. */
export function PickupNameScreen() {
  const router = useRouter();
  const me = useMe();
  const state = checkout.useNow();
  const [name, setName] = useState(state.name ?? me?.name ?? "");
  const save = () => {
    if (!name.trim()) return;
    checkout.set({ name: name.trim() });
    router.back();
  };
  return (
    <Page
      title="What should the roaster call out?"
      home={paths.checkout}
      footer={
        <Button onPress={save} off={!name.trim()}>
          Save
        </Button>
      }
    >
      <Fields note="Say this name at the counter. No code needed.">
        <Field
          name="Name"
          maxLength={100}
          value={name}
          onChange={setName}
          autoFocus
          autoComplete="name"
          textContentType="name"
          onSubmitEditing={save}
        />
      </Fields>
    </Page>
  );
}
