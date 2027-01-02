import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useState } from "react";
import { paths } from "../paths";
import { BagFacts, todayHere, usePutOnShelf } from "./bag-facts";
import { draftNow, EMPTY_DRAFT, keepDraft } from "./draft";

/** A bag that nobody has a picture of. */
const PLAIN = { color: "straw", bag: null } as const;

/** "Is this it?" (App 6.7) */
export function ScannedSheet() {
  const goInstead = useGoInstead();
  const [draft, setDraft] = useState(() => draftNow() ?? EMPTY_DRAFT);
  const { busy, wrong, put, clear } = usePutOnShelf();
  const look = draft.look ?? PLAIN;
  const other = () => {
    // The date and the weight stand on the bag, whatever it is.
    keepDraft({ ...draft, coffeeId: null, look: null, name: "", roaster: "" });
    goInstead(paths.addBag);
  };
  return (
    <Sheet
      title="Is this it?"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void put(draft)} busy={busy}>
            Put it on my shelf
          </Button>
          <Button kind="plain" onPress={other}>
            Not this one
          </Button>
        </>
      }
    >
      <Box row gap={16}>
        <Box w={92} h={108} round={22} at="center" spread="center" bg={fieldOf(look.color).field}>
          <BagPicture look={look} height={98} />
        </Box>
        <Box flex gap={2}>
          <T k="h3">{draft.name}</T>
          <T k="small" tone="soft">
            {draft.roaster}
          </T>
        </Box>
      </Box>
      <BagFacts
        draft={draft}
        today={todayHere()}
        onChange={(change) => {
          clear();
          setDraft((d) => ({ ...d, ...change }));
        }}
      />
    </Sheet>
  );
}
