import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { useState } from "react";
import { paths } from "../paths";
import { BagFacts, todayHere, usePutOnShelf } from "./bag-facts";
import { type Draft, draftNow, EMPTY_DRAFT } from "./draft";

/** A bag from somewhere else, typed in (App 6.8), or what the camera could read of it. */
export function AddBagScreen() {
  const [draft, setDraft] = useState(() => draftNow() ?? EMPTY_DRAFT);
  const { busy, wrong, put, clear } = usePutOnShelf();
  const change = (next: Partial<Draft>) => {
    clear();
    setDraft((d) => ({ ...d, ...next }));
  };
  return (
    <Page
      title="Add a bag"
      leave="close"
      home={paths.shelf}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void put(draft)} busy={busy}>
            Put it on my shelf
          </Button>
        </>
      }
    >
      <Fields>
        <Field
          name="Coffee"
          value={draft.name}
          // Another name is another coffee than the one that we found.
          onChange={(name) => change({ name, coffeeId: null, look: null })}
          autoFocus={draft.name === ""}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
          returnKeyType="next"
        />
        <Field
          name="Roaster"
          value={draft.roaster}
          onChange={(roaster) => change({ roaster, coffeeId: null, look: null })}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
          returnKeyType="done"
        />
      </Fields>
      <BagFacts draft={draft} today={todayHere()} onChange={change} />
      <T k="tiny" tone="soft" style={{ paddingHorizontal: 16, marginTop: -14 }}>
        Any roaster works, also ones that are not on Eight Blocks.
      </T>
    </Page>
  );
}
