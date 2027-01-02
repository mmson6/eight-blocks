import { type CoffeePage, joinWaitlist } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { T, useField } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { useState } from "react";
import { paths } from "../paths";

/** "Tell me when it is back" (App 3.22, 3.23): once, when there is something to buy again. */
export function TellMe({ coffee: c }: { readonly coffee: CoffeePage }) {
  const me = useMe();
  const go = useGo();
  const field = useField();
  const [told, setTold] = useState(false);
  const { busy, wrong, run } = usePress();
  const tell = () => {
    if (!me) return go(paths.signin());
    void run(async () => {
      await ask(joinWaitlist, { body: { about: "product_back", productId: c.id } });
      setTold(true);
      say({ text: "We will tell you", look: c.look });
    });
  };
  if (told)
    return (
      // A button that is off lets half of what lies below it through, and this one floats over the facts.
      <Box {...(field ? { bg: field.field } : {})} round={byOs(25, 28)} style={{ alignSelf: "stretch" }}>
        <Button kind="dark" icon="check" off onPress={() => undefined}>
          You are on the list
        </Button>
      </Box>
    );
  return (
    <Box gap={8} style={{ alignSelf: "stretch" }}>
      {wrong ? (
        <T k="small" center>
          {wrong}
        </T>
      ) : null}
      <Button kind="dark" icon="bell" onPress={tell} busy={busy}>
        Tell me when it is back
      </Button>
    </Box>
  );
}
